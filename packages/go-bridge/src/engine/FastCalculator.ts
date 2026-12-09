import { Calculator as GiCalculator, type Tag } from '@genshin-optimizer/gi/formula'
import {
  calculation,
  compileTagMapValues,
  DedupTags,
  TagMapKeys,
  TagMapSubsetValues,
  type AnyNode,
  type CalcResult,
  type RawTagMapKeys,
  type RawTagMapValues,
  type ReRead,
  type TagId,
  type TagMapEntries,
} from '@genshin-optimizer/pando/engine'
import { evalGenshinRes } from './FastBranchSolver'

const { arithmetic } = calculation

type NumPreRead = {
  pre: (number | string)[]
  sum?: number
  prod?: number
  min?: number
  max?: number
  unique?: number | string
  [ex: string]: unknown
}

interface PoolNode {
  slot: number
  id: TagId
  tag: Tag
  staticSub: (AnyNode | ReRead)[]
  withByRef: WeakMap<object, PoolNode>
  withByKey: Map<string, PoolNode>
}

interface StaticFormulaCore {
  staticKeys: TagMapKeys
  staticNodes: TagMapSubsetValues<AnyNode | ReRead>
  rawKeys: RawTagMapKeys
  poolById: Map<string, PoolNode>
  rootPoolNode: PoolNode
  nextSlot: number
}

const MAX_POOLED_SLOTS = 32768

function idKey(id: TagId): string {
  let k = String(id[0])
  for (let i = 1; i < id.length; i++) k += ',' + id[i]
  return k
}

function getOrCreatePoolNode(core: StaticFormulaCore, id: TagId, tag: Tag): PoolNode {
  const k = idKey(id)
  let node = core.poolById.get(k)
  if (node) return node
  const cleanTag: Tag = {}
  for (const [tk, tv] of Object.entries(tag)) {
    if (tv !== null && tv !== undefined) (cleanTag as Record<string, unknown>)[tk] = tv
  }
  const slot = core.nextSlot < MAX_POOLED_SLOTS ? core.nextSlot++ : -1
  node = {
    slot,
    id,
    tag: cleanTag,
    staticSub: core.staticNodes.subset(id),
    withByRef: new WeakMap(),
    withByKey: new Map(),
  }
  if (slot >= 0) core.poolById.set(k, node)
  return node
}

function poolWithRef(core: StaticFormulaCore, cur: PoolNode, deltaTag: Tag): PoolNode {
  let next = cur.withByRef.get(deltaTag)
  if (next) return next
  const { id } = core.staticKeys.combine(cur.id, deltaTag)
  next = getOrCreatePoolNode(core, id, { ...cur.tag, ...deltaTag })
  if (cur.slot >= 0 && next.slot >= 0) cur.withByRef.set(deltaTag, next)
  return next
}

function poolWithDyn(core: StaticFormulaCore, cur: PoolNode, deltaTag: Tag): PoolNode {
  let k = ''
  for (const tk in deltaTag) {
    k += tk + '=' + String((deltaTag as Record<string, unknown>)[tk]) + ';'
  }
  let next = cur.withByKey.get(k)
  if (next) return next
  const { id } = core.staticKeys.combine(cur.id, deltaTag)
  next = getOrCreatePoolNode(core, id, { ...cur.tag, ...deltaTag })
  if (cur.slot >= 0 && next.slot >= 0) cur.withByKey.set(k, next)
  return next
}

/**
 * Fast pure-numeric GI calculator that shares the immutable static formula graph
 * and tag-transition pool across instances without touching vendor/ files.
 * Results are bit-for-bit identical to `new GiCalculator(rawKeys, staticValues, compiledExtras)`.
 */
export class PooledFastGiCalculator extends GiCalculator {
  private core!: StaticFormulaCore
  private extraNodes!: TagMapSubsetValues<AnyNode | ReRead>
  private slotCache!: Array<NumPreRead | undefined>
  private overflowCache!: Map<string, NumPreRead> | null
  private curPool!: PoolNode

  constructor(core?: StaticFormulaCore, extraEntries?: TagMapEntries<AnyNode | ReRead>) {
    if (!core || !Array.isArray(extraEntries)) {
      super(core?.rawKeys ?? { tagLen: 0, data: {} })
      return
    }
    super(core.rawKeys)
    const extraNodes = new TagMapSubsetValues(
      core.staticKeys.tagLen,
      compileTagMapValues(core.rawKeys, extraEntries)
    )
    this.core = core
    this.extraNodes = extraNodes
    this.slotCache = new Array(core.nextSlot)
    this.overflowCache = null
    this.curPool = core.rootPoolNode
    this.nodes = {
      entries(id: TagId) {
        const a = core.staticNodes.entries(id)
        const b = extraNodes.entries(id)
        return b.length === 0 ? a : a.length === 0 ? b : a.concat(b)
      },
      subset(id: TagId) {
        const p = core.poolById.get(idKey(id))
        const a = p ? p.staticSub : core.staticNodes.subset(id)
        const b = extraNodes.subset(id)
        return b.length === 0 ? a : a.length === 0 ? b : a.concat(b)
      },
    } as unknown as typeof this.nodes
  }

  override withTag(tag: Tag): this {
    const child = Object.create(PooledFastGiCalculator.prototype) as this
    child.core = this.core
    child.extraNodes = this.extraNodes
    child.nodes = this.nodes
    child.slotCache = this.slotCache
    child.overflowCache = this.overflowCache
    child.curPool = poolWithDyn(this.core, this.curPool, tag)
    child.cache = this.cache
    child.calc = this.calc
    return child
  }

  override compute<V extends number | string = number | string>(n: AnyNode): CalcResult<V, never> {
    return { val: this.evalVal(n, this.curPool) as V, meta: undefined as never }
  }

  private gatherVals(p: PoolNode): NumPreRead {
    if (p.slot >= 0) {
      const cached = this.slotCache[p.slot]
      if (cached !== undefined) return cached
    } else if (this.overflowCache) {
      const cached = this.overflowCache.get(idKey(p.id))
      if (cached !== undefined) return cached
    }

    const a = p.staticSub
    const b = this.extraNodes.subset(p.id)
    const pre: (number | string)[] = []
    for (let i = 0; i < a.length; i++) {
      const n = a[i]!
      if (n.op === 'reread') {
        const sub = this.gatherVals(poolWithRef(this.core, p, n.tag)).pre
        for (let j = 0; j < sub.length; j++) pre.push(sub[j]!)
      } else {
        pre.push(this.evalVal(n, p))
      }
    }
    for (let i = 0; i < b.length; i++) {
      const n = b[i]!
      if (n.op === 'reread') {
        const sub = this.gatherVals(poolWithRef(this.core, p, n.tag)).pre
        for (let j = 0; j < sub.length; j++) pre.push(sub[j]!)
      } else {
        pre.push(this.evalVal(n, p))
      }
    }
    const res: NumPreRead = { pre }
    if (p.slot >= 0) {
      this.slotCache[p.slot] = res
    } else {
      if (!this.overflowCache) this.overflowCache = new Map()
      this.overflowCache.set(idKey(p.id), res)
    }
    return res
  }

  private evalVal(n: AnyNode, p: PoolNode): number | string {
    switch (n.op) {
      case 'const':
        return n.ex
      case 'sum': {
        let s = 0
        for (let i = 0; i < n.x.length; i++) s += this.evalVal(n.x[i]!, p) as number
        return s
      }
      case 'prod': {
        let pr = 1
        for (let i = 0; i < n.x.length; i++) pr *= this.evalVal(n.x[i]!, p) as number
        return pr
      }
      case 'min': {
        let m = Infinity
        for (let i = 0; i < n.x.length; i++) {
          const v = this.evalVal(n.x[i]!, p) as number
          if (v < m || Number.isNaN(v)) m = v
        }
        return m
      }
      case 'max': {
        let m = -Infinity
        for (let i = 0; i < n.x.length; i++) {
          const v = this.evalVal(n.x[i]!, p) as number
          if (v > m || Number.isNaN(v)) m = v
        }
        return m
      }
      case 'sumfrac': {
        const a = this.evalVal(n.x[0]!, p) as number
        const b = this.evalVal(n.x[1]!, p) as number
        return a / (a + b)
      }
      case 'thres': {
        const a = this.evalVal(n.br[0]!, p) as number
        const b = this.evalVal(n.br[1]!, p) as number
        return this.evalVal(a >= b ? n.x[0]! : n.x[1]!, p)
      }
      case 'match': {
        const a = this.evalVal(n.br[0]!, p)
        const b = this.evalVal(n.br[1]!, p)
        return this.evalVal(a === b ? n.x[0]! : n.x[1]!, p)
      }
      case 'lookup': {
        const k = String(this.evalVal(n.br[0]!, p))
        const idx = n.ex[k] ?? 0
        return this.evalVal(n.x[idx]!, p)
      }
      case 'subscript': {
        const idx = this.evalVal(n.br[0]!, p) as number
        return n.ex[idx]!
      }
      case 'vtag':
        return (p.tag as Record<string, string | undefined>)[n.ex] ?? ''
      case 'tag':
        return this.evalVal(n.x[0]!, poolWithRef(this.core, p, n.tag))
      case 'dtag': {
        const obj: Record<string, string | number> = {}
        for (let i = 0; i < n.br.length; i++) obj[n.ex[i]!] = this.evalVal(n.br[i]!, p)
        return this.evalVal(n.x[0]!, poolWithDyn(this.core, p, obj as Tag))
      }
      case 'read': {
        const np = poolWithRef(this.core, p, n.tag)
        const comp = this.gatherVals(np)
        const ex = n.ex ?? this.defaultAccu(np.tag) ?? 'unique'
        const cached = comp[ex]
        if (cached !== undefined) return cached as number | string
        const pre = comp.pre
        let val: number | string
        if (ex === 'sum') {
          let s = 0
          for (let i = 0; i < pre.length; i++) s += pre[i] as number
          val = s
        } else if (ex === 'prod') {
          let pr = 1
          for (let i = 0; i < pre.length; i++) pr *= pre[i] as number
          val = pr
        } else if (ex === 'unique') {
          val = pre[0]!
        } else {
          val = arithmetic[ex](pre as number[])
        }
        ;(comp as Record<string, unknown>)[ex] = val
        return val
      }
      case 'custom': {
        if (n.ex === 'res') {
          return evalGenshinRes(this.evalVal(n.x[0]!, p) as number)
        }
        return super._compute(n, this.cache.with(p.tag)).val
      }
    }
  }
}

export function createFastCalculatorFactory(
  rawKeys: RawTagMapKeys,
  staticValues: RawTagMapValues<AnyNode | ReRead>
): (extras: TagMapEntries<AnyNode | ReRead>) => GiCalculator {
  let core: StaticFormulaCore | null = null
  return (extras: TagMapEntries<AnyNode | ReRead>) => {
    if (!core) {
      const staticKeys = new TagMapKeys(rawKeys)
      const staticNodes = new TagMapSubsetValues(staticKeys.tagLen, staticValues)
      const poolById = new Map<string, PoolNode>()
      core = {
        staticKeys,
        staticNodes,
        rawKeys,
        poolById,
        rootPoolNode: undefined!,
        nextSlot: 0,
      }
      core.rootPoolNode = getOrCreatePoolNode(core, staticKeys.get({}), {})
    }
    return new PooledFastGiCalculator(core, extras)
  }
}
