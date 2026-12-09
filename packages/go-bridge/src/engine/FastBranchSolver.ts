import {
  addCustomOperation,
  calculation,
  executionStr,
  type AnyNode,
  type Monotonicity,
  type NumTagFree,
  type OP as TaggedOP,
  type Range,
} from '@genshin-optimizer/pando/engine'
import type { OptimizeRawBuild } from './OptimizerAdapter'
import { publishSharedSearchBound, publishTopNSearchBound, readSharedSearchBound } from './SharedSearchBound'

type OP = Exclude<TaggedOP, 'tag' | 'dtag' | 'vtag'>
const { arithmetic, branching } = calculation

export function evalGenshinRes(x: number): number {
  if (x >= 0.75) return 1 / (1 + 4 * x)
  if (x >= 0) return 1 - x
  return 1 - 0.5 * x
}

let resOpEnsured = false
export function ensureGenshinResCustomOp(): void {
  if (resOpEnsured) return
  resOpEnsured = true
  // Self-contained function body required by Pando executionStr/compile
  const resCalc = (args: (number | string)[]): number => {
    const x = args[0] as number
    if (x >= 0.75) return 1 / (1 + 4 * x)
    if (x >= 0) return 1 - x
    return 1 - 0.5 * x
  }
  try {
    addCustomOperation('res', {
      range: ([r]) => ({ min: resCalc([r!.max]), max: resCalc([r!.min]) }),
      monotonicity: () => [{ inc: false, dec: true }],
      calc: resCalc,
    })
  } catch {
    // Already registered by @genshin-optimizer/gi/formula
  }
}

export interface FastSlotData {
  ids: string[]
  /** `cols[dimIdx][itemIdx]` */
  cols: Float64Array[]
}

export interface FastCompiledKernel {
  keys: string[]
  keyIndex: Map<string, number>
  keyMonotonicities: Array<'inc' | 'dec' | 'incomp'>
  numNodes: number
  evalAll: (vals: Float64Array) => number[]
  evalPoint: (vals: Float64Array, minimum: readonly number[]) => number
  evalBoxUpperBound: (
    lo: Float64Array,
    hi: Float64Array,
    minimum: readonly number[]
  ) => number
  checkBoxBound: (
    lo: Float64Array,
    hi: Float64Array,
    minimum: readonly number[],
    threshold: number
  ) => boolean
  leafLoop: (
    n: number,
    cols: Float64Array[],
    prefix: Float64Array,
    minimum: readonly number[],
    threshold: number,
    tieEps: number,
    outIdx: Int32Array,
    outVal: Float64Array,
    outFailed: Int32Array
  ) => number
}

export interface FastSolveOptions {
  skipPareto?: boolean
  initialThreshold?: number
  initialBuilds?: readonly OptimizeRawBuild[]
  sharedBound?: SharedArrayBuffer
  sharedTopNBound?: SharedArrayBuffer
  shouldCancel?: () => boolean
  onDelta?: (delta: { computed: number; failed: number; skipped: number; remaining: number }) => void
  onBest?: (build: OptimizeRawBuild) => void
  onBuilds?: (builds: OptimizeRawBuild[]) => void
  leafFilter?: (ids: string[]) => boolean
  /** Optional shard on the first ordered slot (for parallelizing a single large Cartesian unit). */
  firstSlotShard?: { index: number; count: number }
}

export interface FastSolveResult {
  builds: OptimizeRawBuild[]
  computed: number
  failed: number
  skipped: number
  remaining: number
  cancelled: boolean
}

export function compareRawBuilds(a: OptimizeRawBuild, b: OptimizeRawBuild): number {
  if (b.value !== a.value) return b.value - a.value
  const len = Math.min(a.ids.length, b.ids.length)
  for (let i = 0; i < len; i++) {
    if (a.ids[i]! < b.ids[i]!) return -1
    if (a.ids[i]! > b.ids[i]!) return 1
  }
  return a.ids.length - b.ids.length
}

/**
 * Keep `sorted` ordered by `compareRawBuilds` while replacing `prev` (if any) with `next`. The
 * order is total (build ids are unique), so the list equals a full re-sort; but each insert costs
 * one binary search instead of re-sorting every retained tie, which went quadratic when thousands
 * of builds tie at the boundary.
 */
export function replaceSortedBuild(sorted: OptimizeRawBuild[], prev: OptimizeRawBuild | undefined, next: OptimizeRawBuild): void {
  if (prev) {
    const at = sortedIndexOf(sorted, prev)
    if (at >= 0) sorted.splice(at, 1)
  }
  let lo = 0
  let hi = sorted.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (compareRawBuilds(sorted[mid]!, next) <= 0) lo = mid + 1
    else hi = mid
  }
  sorted.splice(lo, 0, next)
}

function sortedIndexOf(sorted: readonly OptimizeRawBuild[], build: OptimizeRawBuild): number {
  let lo = 0
  let hi = sorted.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (compareRawBuilds(sorted[mid]!, build) < 0) lo = mid + 1
    else hi = mid
  }
  return sorted[lo] === build ? lo : sorted.indexOf(build)
}

function collectNodeOrder(roots: readonly AnyNode<OP>[]): AnyNode<OP>[] {
  const seen = new Set<AnyNode<OP>>()
  const order: AnyNode<OP>[] = []
  const visit = (n: AnyNode<OP>) => {
    if (seen.has(n)) return
    seen.add(n)
    for (const c of n.x) visit(c)
    for (const c of n.br) visit(c)
    order.push(n)
  }
  for (const r of roots) visit(r)
  return order
}

export function analyzeSingleNodeMonotonicity(
  root: NumTagFree,
  keys: readonly string[],
  conservativeRanges: Map<string, Range>
): { monotone: boolean; dirs: Map<string, Monotonicity>; hasUnsafeOp: boolean; rootRange: Range } {
  const order = collectNodeOrder([root])
  const nodeRanges = new Map<AnyNode<OP>, Range>()
  let hasUnsafeOp = false

  for (const n of order) {
    const ranges = n.x.map((c) => nodeRanges.get(c)!)
    const mins = ranges.map((r) => r.min)
    const maxs = ranges.map((r) => r.max)
    let r: Range
    switch (n.op) {
      case 'const':
        r = typeof n.ex === 'number' ? { min: n.ex, max: n.ex } : { min: Number.NaN, max: Number.NaN }
        break
      case 'sum':
        r = { min: mins.reduce((a, b) => a + b, 0), max: maxs.reduce((a, b) => a + b, 0) }
        break
      case 'prod': {
        r = { min: 1, max: 1 }
        const calc = arithmetic.prod
        for (const xr of ranges) {
          const vals = [
            calc([r.min, xr.min]),
            calc([r.min, xr.max]),
            calc([r.max, xr.min]),
            calc([r.max, xr.max]),
          ]
          r = { min: Math.min(...vals), max: Math.max(...vals) }
        }
        break
      }
      case 'min':
      case 'max':
        r = { min: Math[n.op](...mins), max: Math[n.op](...maxs) }
        break
      case 'match':
      case 'thres':
        r = { min: Math.min(...mins), max: Math.max(...maxs) }
        break
      case 'sumfrac':
        if (mins[0]! + mins[1]! > 0 || maxs[0]! + maxs[1]! < 0) {
          const calc = arithmetic.sumfrac
          const vals = [
            calc([mins[0]!, mins[1]!]),
            calc([mins[0]!, maxs[1]!]),
            calc([maxs[0]!, mins[1]!]),
            calc([maxs[0]!, maxs[1]!]),
          ]
          r = { min: Math.min(...vals), max: Math.max(...vals) }
        } else {
          hasUnsafeOp = true
          r = { min: Number.NEGATIVE_INFINITY, max: Number.POSITIVE_INFINITY }
        }
        break
      case 'read':
        r = conservativeRanges.get(n.tag.q!) ?? { min: -1e9, max: 1e9 }
        break
      case 'subscript':
        hasUnsafeOp = true
        if (typeof n.ex[0] !== 'number') r = { min: Number.NaN, max: Number.NaN }
        else {
          let lo = Number.POSITIVE_INFINITY
          let hi = Number.NEGATIVE_INFINITY
          const brR = nodeRanges.get(n.br[0]!)!
          const start = Math.max(0, Math.ceil(brR.min))
          const last = Math.min(brR.max, n.ex.length - 1)
          for (let i = start; i <= last; i++) {
            const v = n.ex[i] as number
            if (lo > v) lo = v
            if (hi < v) hi = v
          }
          r = lo <= hi ? { min: lo, max: hi } : { min: Number.NaN, max: Number.NaN }
        }
        break
      case 'lookup':
        if (Number.isNaN(mins[0]) && Number.isNaN(maxs[0])) {
          mins.splice(0, 1)
          maxs.splice(0, 1)
        }
        r = { min: Math.min(...mins), max: Math.max(...maxs) }
        break
      case 'custom':
        if (n.ex === 'res' && ranges.length === 1) {
          r = { min: evalGenshinRes(ranges[0]!.max), max: evalGenshinRes(ranges[0]!.min) }
        } else {
          hasUnsafeOp = true
          r = { min: Number.NEGATIVE_INFINITY, max: Number.POSITIVE_INFINITY }
        }
        break
      default:
        r = { min: Number.NEGATIVE_INFINITY, max: Number.POSITIVE_INFINITY }
    }
    nodeRanges.set(n, r)
  }

  const mon = new Map<AnyNode<OP>, Monotonicity>()
  const toVisit: { node: AnyNode<OP>; inc: boolean }[] = []
  const dirs = new Map<string, Monotonicity>()

  const visit = (node: AnyNode<OP>, inc: boolean) => {
    let m = mon.get(node)
    if (!m) {
      m = { inc: true, dec: true }
      mon.set(node, m)
    }
    if (inc && m.dec) m.dec = false
    else if (!inc && m.inc) m.inc = false
    else return
    toVisit.push({ node, inc })
  }

  visit(root, true)
  while (toVisit.length > 0) {
    const { node, inc } = toVisit.pop()!
    const nr = nodeRanges.get(node)
    if (nr && nr.min === nr.max) continue
    switch (node.op) {
      case 'read':
        dirs.set(node.tag.q!, mon.get(node)!)
        break
      case 'const':
        break
      case 'sum':
      case 'min':
      case 'max':
        for (const c of node.x) visit(c, inc)
        break
      case 'thres': {
        for (const c of node.x) visit(c, inc)
        const ge = nodeRanges.get(node.x[0]!)!
        const lt = nodeRanges.get(node.x[1]!)!
        if (ge.max > lt.min) {
          visit(node.br[0]!, inc)
          visit(node.br[1]!, !inc)
        }
        if (ge.min < lt.max) {
          visit(node.br[0]!, !inc)
          visit(node.br[1]!, inc)
        }
        break
      }
      case 'sumfrac': {
        const [x, c] = node.x.map((n) => nodeRanges.get(n)!)
        if (c!.min < 0) visit(node.x[0]!, !inc)
        if (c!.max > 0) visit(node.x[0]!, inc)
        if (x!.min < 0) visit(node.x[1]!, inc)
        if (x!.max > 0) visit(node.x[1]!, !inc)
        break
      }
      case 'prod': {
        const r = nodeRanges.get(node)!
        if (r.min < 0 && r.max > 0) {
          for (const c of node.x) {
            visit(c, true)
            visit(c, false)
          }
        } else {
          const absInc = inc === (r.max > 0)
          for (const c of node.x) visit(c, absInc === (nodeRanges.get(c)!.max > 0))
        }
        break
      }
      case 'match':
      case 'lookup':
        for (const c of node.x) visit(c, inc)
        for (const c of node.br) {
          visit(c, true)
          visit(c, false)
        }
        break
      case 'subscript':
        visit(node.br[0]!, true)
        visit(node.br[0]!, false)
        break
      case 'custom':
        if (node.ex === 'res' && node.x.length === 1) {
          visit(node.x[0]!, !inc)
        } else {
          for (const c of node.x) {
            visit(c, true)
            visit(c, false)
          }
        }
        break
    }
  }

  let monotone = !hasUnsafeOp
  if (monotone) {
    for (const k of keys) {
      const m = dirs.get(k)
      if (m && !m.inc && !m.dec) {
        monotone = false
        break
      }
    }
  }
  return { monotone, dirs, hasUnsafeOp, rootRange: nodeRanges.get(root)! }
}

function buildIntervalCheckBody(
  nodes: readonly NumTagFree[],
  keyIndex: ReadonlyMap<string, number>,
  nodeAnalyses: ReturnType<typeof analyzeSingleNodeMonotonicity>[]
): string {
  const lines: string[] = []
  const order = collectNodeOrder(nodes)
  const loName = new Map<AnyNode<OP>, string>()
  const hiName = new Map<AnyNode<OP>, string>()
  let tmpId = 0

  // Emit scalar evaluation for strictly monotone nodes, and full interval arithmetic for others
  const needsInterval = new Set<AnyNode<OP>>()
  for (let idx = 0; idx < nodes.length; idx++) {
    if (!nodeAnalyses[idx]!.monotone) {
      for (const n of collectNodeOrder([nodes[idx]!])) needsInterval.add(n)
    }
  }

  for (const n of order) {
    if (!needsInterval.has(n)) continue
    const id = tmpId++
    const l = `l${id}`
    const h = `h${id}`
    loName.set(n, l)
    hiName.set(n, h)

    switch (n.op) {
      case 'const': {
        const v = typeof n.ex === 'number' ? String(n.ex) : 'NaN'
        lines.push(`const ${l}=${v},${h}=${v};`)
        break
      }
      case 'read': {
        const d = keyIndex.get(n.tag.q!)
        if (d === undefined) lines.push(`const ${l}=0,${h}=0;`)
        else lines.push(`const ${l}=lo[${d}],${h}=hi[${d}];`)
        break
      }
      case 'sum': {
        const ls = n.x.map((c) => loName.get(c)!).join('+') || '0'
        const hs = n.x.map((c) => hiName.get(c)!).join('+') || '0'
        lines.push(`const ${l}=${ls},${h}=${hs};`)
        break
      }
      case 'prod': {
        if (n.x.length === 0) {
          lines.push(`const ${l}=1,${h}=1;`)
        } else {
          lines.push(`let ${l}=${loName.get(n.x[0]!)!},${h}=${hiName.get(n.x[0]!)!};`)
          for (let i = 1; i < n.x.length; i++) {
            const cl = loName.get(n.x[i]!)!
            const ch = hiName.get(n.x[i]!)!
            lines.push(
              `{const a=${l}*${cl},b=${l}*${ch},c=${h}*${cl},d=${h}*${ch};${l}=Math.min(a,b,c,d);${h}=Math.max(a,b,c,d);}`
            )
          }
        }
        break
      }
      case 'min':
      case 'max': {
        const ls = n.x.map((c) => loName.get(c)!).join(',')
        const hs = n.x.map((c) => hiName.get(c)!).join(',')
        lines.push(`const ${l}=Math.${n.op}(${ls}),${h}=Math.${n.op}(${hs});`)
        break
      }
      case 'lookup': {
        const start = n.x.length > 1 && n.x[0]!.op === 'const' && typeof n.x[0]!.ex === 'number' && Number.isNaN(n.x[0]!.ex) ? 1 : 0
        const ls = n.x.slice(start).map((c) => loName.get(c)!).join(',')
        const hs = n.x.slice(start).map((c) => hiName.get(c)!).join(',')
        lines.push(`const ${l}=Math.min(${ls}),${h}=Math.max(${hs});`)
        break
      }
      case 'match': {
        const ls = n.x.map((c) => loName.get(c)!).join(',')
        const hs = n.x.map((c) => hiName.get(c)!).join(',')
        lines.push(`const ${l}=Math.min(${ls}),${h}=Math.max(${hs});`)
        break
      }
      case 'thres': {
        const bl0 = loName.get(n.br[0]!)!
        const bh0 = hiName.get(n.br[0]!)!
        const bl1 = loName.get(n.br[1]!)!
        const bh1 = hiName.get(n.br[1]!)!
        const xl0 = loName.get(n.x[0]!)!
        const xh0 = hiName.get(n.x[0]!)!
        const xl1 = loName.get(n.x[1]!)!
        const xh1 = hiName.get(n.x[1]!)!
        lines.push(
          `let ${l},${h};if(${bl0}>=${bh1}){${l}=${xl0};${h}=${xh0};}else if(${bh0}<${bl1}){${l}=${xl1};${h}=${xh1};}else{${l}=Math.min(${xl0},${xl1});${h}=Math.max(${xh0},${xh1});}`
        )
        break
      }
      case 'sumfrac': {
        const al = loName.get(n.x[0]!)!
        const ah = hiName.get(n.x[0]!)!
        const bl = loName.get(n.x[1]!)!
        const bh = hiName.get(n.x[1]!)!
        lines.push(
          `let ${l}=-Infinity,${h}=Infinity;if(${al}+${bl}>0||${ah}+${bh}<0){const a=${al}/(${al}+${bl}),b=${al}/(${al}+${bh}),c=${ah}/(${ah}+${bl}),d=${ah}/(${ah}+${bh});${l}=Math.min(a,b,c,d);${h}=Math.max(a,b,c,d);}`
        )
        break
      }
      case 'subscript': {
        if (typeof n.ex[0] !== 'number') {
          lines.push(`const ${l}=NaN,${h}=NaN;`)
        } else {
          const brl = loName.get(n.br[0]!)!
          const brh = hiName.get(n.br[0]!)!
          const arrJson = JSON.stringify(n.ex)
          lines.push(
            `let ${l}=Infinity,${h}=-Infinity;{const arr=${arrJson};const s=Math.max(0,Math.ceil(${brl})),e=Math.min(${brh},arr.length-1);for(let k=s;k<=e;k++){const v=arr[k];if(${l}>v)${l}=v;if(${h}<v)${h}=v;}if(${l}>${h}){${l}=-Infinity;${h}=Infinity;}}`
          )
        }
        break
      }
      case 'custom': {
        if (n.ex === 'res' && n.x.length === 1) {
          const xl = loName.get(n.x[0]!)!
          const xh = hiName.get(n.x[0]!)!
          lines.push(
            `const ${l}=${xh}>=0.75?1/(1+4*${xh}):${xh}>=0?1-${xh}:1-0.5*${xh},${h}=${xl}>=0.75?1/(1+4*${xl}):${xl}>=0?1-${xl}:1-0.5*${xl};`
          )
        } else {
          lines.push(`const ${l}=-Infinity,${h}=Infinity;`)
        }
        break
      }
    }
  }

  const checkLines: string[] = []
  // Emit constraints 1..M-1 FIRST!
  for (let idx = 1; idx < nodes.length; idx++) {
    if (nodeAnalyses[idx]!.monotone) {
      const dirs = nodeAnalyses[idx]!.dirs
      const { str, names } = executionStr([nodes[idx]!], `m${idx}_`, ({ tag }) => {
        const d = keyIndex.get(tag.q!)
        if (d === undefined) return '0'
        const m = dirs.get(tag.q!)
        return !m || m.inc ? `hi[${d}]` : `lo[${d}]`
      })
      checkLines.push(`{const ${str};const ub=${names.get(nodes[idx]!)!};if(Number.isFinite(ub)&&ub+Math.max(1e-7,Math.abs(ub)*1e-11)<minimum[${idx}])return -Infinity;}`)
    } else {
      checkLines.push(`{const ub=${hiName.get(nodes[idx]!)!};if(Number.isFinite(ub)&&ub+Math.max(1e-7,Math.abs(ub)*1e-11)<minimum[${idx}])return -Infinity;}`)
    }
  }
  // Then return objective 0 upper bound
  if (nodes.length > 0) {
    if (nodeAnalyses[0]!.monotone) {
      const dirs = nodeAnalyses[0]!.dirs
      const { str, names } = executionStr([nodes[0]!], 'm0_', ({ tag }) => {
        const d = keyIndex.get(tag.q!)
        if (d === undefined) return '0'
        const m = dirs.get(tag.q!)
        return !m || m.inc ? `hi[${d}]` : `lo[${d}]`
      })
      checkLines.push(`const ${str};const ub0=${names.get(nodes[0]!)!};return Number.isFinite(ub0)?ub0+Math.max(1e-7,Math.abs(ub0)*1e-11):Infinity;`)
    } else {
      checkLines.push(`const ub0=${hiName.get(nodes[0]!)!};return Number.isFinite(ub0)?ub0+Math.max(1e-7,Math.abs(ub0)*1e-11):Infinity;`)
    }
  } else {
    checkLines.push(`return Infinity;`)
  }

  return `'use strict';\n${lines.join('\n')}\n${checkLines.join('\n')}`
}

export function compileFastKernel(
  nodes: readonly NumTagFree[],
  keys: readonly string[],
  conservativeRanges?: Map<string, Range>
): FastCompiledKernel {
  const keyList = [...keys]
  const keyIndex = new Map<string, number>()
  keyList.forEach((k, i) => keyIndex.set(k, i))

  if (collectNodeOrder(nodes).some((n) => n.op === 'custom' && n.ex === 'res')) {
    ensureGenshinResCustomOp()
  }

  const ranges = conservativeRanges ?? new Map<string, Range>()
  if (!conservativeRanges) {
    for (const k of keyList) ranges.set(k, { min: 0, max: 1e6 })
  }

  const nodeAnalyses = nodes.map((n) => analyzeSingleNodeMonotonicity(n, keyList, ranges))

  // Overall monotonicity across [objective, constraints...] for Pareto pruning
  const keyMonotonicities = keyList.map((k): 'inc' | 'dec' | 'incomp' => {
    let anyInc = false
    let anyDec = false
    for (const a of nodeAnalyses) {
      if (a.hasUnsafeOp) return 'incomp'
      const m = a.dirs.get(k)
      if (!m) continue
      if (m.inc) anyInc = true
      if (m.dec) anyDec = true
      if (!m.inc && !m.dec) return 'incomp'
    }
    if (anyInc && anyDec) return 'incomp'
    if (anyDec) return 'dec'
    return 'inc'
  })

  // evalAll(vals)
  const { str: allStr, names: allNames } = executionStr([...nodes], 'e', ({ tag }) => {
    const d = keyIndex.get(tag.q!)
    return d === undefined ? '0' : `vals[${d}]`
  })
  const evalAll = new Function(
    'vals',
    `'use strict';const ${allStr};return [${nodes.map((n) => allNames.get(n)!).join(',')}];`
  ) as (vals: Float64Array) => number[]

  // evalPoint(vals, minimum)
  const { str: ptStr, names: ptNames } = executionStr([...nodes], 'p', ({ tag }) => {
    const d = keyIndex.get(tag.q!)
    return d === undefined ? '0' : `vals[${d}]`
  })
  const ptChecks = nodes
    .slice(1)
    .map((n, i) => `if(!(${ptNames.get(n)!}>=minimum[${i + 1}]))return -Infinity;`)
    .join('')
  const evalPoint = new Function(
    'vals',
    'minimum',
    `'use strict';const ${ptStr};${ptChecks}return ${ptNames.get(nodes[0]!)!};`
  ) as (vals: Float64Array, minimum: readonly number[]) => number

  // evalBoxUpperBound(lo, hi, minimum) & checkBoxBound(lo, hi, minimum, threshold)
  const boundBody = buildIntervalCheckBody(nodes, keyIndex, nodeAnalyses)
  const evalBoxUpperBound = new Function('lo', 'hi', 'minimum', boundBody) as (
    lo: Float64Array,
    hi: Float64Array,
    minimum: readonly number[]
  ) => number
  const checkBoxBound: FastCompiledKernel['checkBoxBound'] = (lo, hi, minimum, threshold) => {
    const ub = evalBoxUpperBound(lo, hi, minimum)
    return ub !== -Infinity && (threshold <= -Infinity || ub >= threshold)
  }

  // leafLoop(n, cols, prefix, minimum, threshold, tieEps, outIdx, outVal)
  const colDecls = keyList.map((_, d) => `c${d}=cols[${d}],p${d}=prefix[${d}]`).join(',')
  const { str: leafStr, names: leafNames } = executionStr([...nodes], 'x', ({ tag }) => {
    const d = keyIndex.get(tag.q!)
    return d === undefined ? '0' : `(p${d}+c${d}[i])`
  })
  const constraintChecks =
    nodes.length > 1
      ? `if(${nodes
          .slice(1)
          .map((n, i) => `!(${leafNames.get(n)!}>=m${i + 1})`)
          .join('||')}){failed++;continue;}`
      : ''
  const minDecls = nodes
    .slice(1)
    .map((_, i) => `m${i + 1}=minimum[${i + 1}]`)
    .join(',')
  const objVar = leafNames.get(nodes[0]!)!

  const leafBody = `'use strict';
const ${colDecls ? colDecls + ',' : ''}${minDecls ? minDecls + ',' : ''}t0=threshold;
let count=0,failed=0;
for(let i=0;i<n;i++){
  const ${leafStr};
  ${constraintChecks}
  if(!(${objVar}>=t0))continue;
  outIdx[count]=i;
  outVal[count]=${objVar};
  count++;
}
outFailed[0]=failed;
return count;`

  const leafLoop = new Function(
    'n',
    'cols',
    'prefix',
    'minimum',
    'threshold',
    'tieEps',
    'outIdx',
    'outVal',
    'outFailed',
    leafBody
  ) as FastCompiledKernel['leafLoop']

  return {
    keys: keyList,
    keyIndex,
    keyMonotonicities,
    numNodes: nodes.length,
    evalAll,
    evalPoint,
    evalBoxUpperBound,
    checkBoxBound,
    leafLoop,
  }
}

export function paretoPruneIndices(
  cols: readonly Float64Array[],
  monotonicities: ReadonlyArray<'inc' | 'dec' | 'incomp'>,
  topN: number,
  ids?: readonly string[]
): number[] {
  const n = cols[0]?.length ?? 0
  if (n <= topN) {
    const out = new Array<number>(n)
    for (let i = 0; i < n; i++) out[i] = i
    return out
  }

  const incDims: number[] = []
  const decDims: number[] = []
  const incompDims: number[] = []
  for (let d = 0; d < monotonicities.length; d++) {
    const m = monotonicities[d]!
    if (m === 'inc') incDims.push(d)
    else if (m === 'dec') decDims.push(d)
    else incompDims.push(d)
  }

  if (incDims.length === 0 && decDims.length === 0) {
    const out = new Array<number>(n)
    for (let i = 0; i < n; i++) out[i] = i
    return out
  }

  const groups = new Map<string, number[]>()
  if (incompDims.length === 0) {
    const all = new Array<number>(n)
    for (let i = 0; i < n; i++) all[i] = i
    groups.set('', all)
  } else {
    for (let i = 0; i < n; i++) {
      let key = ''
      for (let k = 0; k < incompDims.length; k++) {
        if (k > 0) key += '|'
        key += String(cols[incompDims[k]!]![i]!)
      }
      let g = groups.get(key)
      if (!g) {
        g = []
        groups.set(key, g)
      }
      g.push(i)
    }
  }

  // Build ordered monotone list (reversed for tie-break speed, matching Pando pruneBottom)
  const monoDims = [...incDims, ...decDims]
  const monoSigns = [...incDims.map(() => 1), ...decDims.map(() => -1)]
  const revOrder = monoDims.map((_, i) => monoDims.length - 1 - i)

  const kept: number[] = []
  for (const grp of groups.values()) {
    if (grp.length <= topN) {
      for (const idx of grp) kept.push(idx)
      continue
    }
    grp.sort((ia, ib) => {
      for (const r of revOrder) {
        const d = monoDims[r]!
        const s = monoSigns[r]!
        const diff = (cols[d]![ib]! - cols[d]![ia]!) * s
        if (diff !== 0) return diff
      }
      if (ids) {
        if (ids[ia]! < ids[ib]!) return -1
        if (ids[ia]! > ids[ib]!) return 1
      }
      return ia - ib
    })

    const grpKept: number[] = []
    for (let p = 0; p < grp.length; p++) {
      const idx = grp[p]!
      let dom = 0
      // Check against already-kept items in this group (Pareto transitivity: only non-dominated items matter!)
      for (let q = 0; q < grpKept.length; q++) {
        const jdx = grpKept[q]!
        let ge = true
        for (let r = 0; r < monoDims.length; r++) {
          const d = monoDims[r]!
          const s = monoSigns[r]!
          if ((cols[d]![jdx]! - cols[d]![idx]!) * s < 0) {
            ge = false
            break
          }
        }
        if (ge && ++dom >= topN) break
      }
      if (dom < topN) grpKept.push(idx)
    }
    for (const idx of grpKept) kept.push(idx)
  }

  return kept
}

export function warmStartCoordinateAscent(
  kernel: FastCompiledKernel,
  slots: readonly FastSlotData[],
  minimum: readonly number[],
  topN: number,
  budgetMs = 3,
  shouldCancel?: () => boolean,
  leafFilter?: (ids: string[]) => boolean
): OptimizeRawBuild[] {
  const S = slots.length
  const D = kernel.keys.length
  if (S === 0 || slots.some((s) => s.ids.length === 0)) return []

  const end = Date.now() + budgetMs
  const found = new Map<string, OptimizeRawBuild>()
  const vals = new Float64Array(D)

  const recordIfValid = (picks: number[]): { violation: number; value: number } => {
    vals.fill(0)
    for (let s = 0; s < S; s++) {
      const cols = slots[s]!.cols
      const idx = picks[s]!
      for (let d = 0; d < D; d++) vals[d] += cols[d]![idx]!
    }
    const res = kernel.evalAll(vals)
    const obj = res[0]!
    if (!Number.isFinite(obj)) return { violation: Infinity, value: -Infinity }
    let violation = 0
    for (let m = 1; m < res.length; m++) {
      const v = res[m]!
      if (!Number.isFinite(v)) return { violation: Infinity, value: -Infinity }
      if (v < minimum[m]!) {
        violation += (minimum[m]! - v) / Math.max(1, Math.abs(minimum[m]!))
      }
    }
    if (violation === 0 && obj >= (minimum[0] ?? -Infinity)) {
      const ids = picks.map((idx, s) => slots[s]!.ids[idx]!)
      if (!leafFilter || leafFilter(ids)) {
        const key = ids.join('|')
        if (!found.has(key)) found.set(key, { ids, value: obj })
      }
    }
    return { violation, value: obj }
  }

  // Deterministic starting seeds: index 0, plus max of each monotone dimension
  const starts: number[][] = [new Array(S).fill(0)]
  for (let d = 0; d < D; d++) {
    const dir = kernel.keyMonotonicities[d]
    if (dir === 'incomp') continue
    const sign = dir === 'dec' ? -1 : 1
    starts.push(
      slots.map((slot) => {
        const col = slot.cols[d]!
        let bestI = 0
        let bestV = col[0]! * sign
        for (let i = 1; i < col.length; i++) {
          const v = col[i]! * sign
          if (v > bestV) {
            bestV = v
            bestI = i
          }
        }
        return bestI
      })
    )
  }

  for (const picks of starts) {
    if (shouldCancel?.() || Date.now() >= end) break
    let cur = recordIfValid(picks)
    for (let sweep = 0; sweep < 3; sweep++) {
      let changed = false
      for (let s = 0; s < S; s++) {
        if (Date.now() >= end) break
        const base = new Float64Array(D)
        for (let o = 0; o < S; o++) {
          if (o === s) continue
          const cols = slots[o]!.cols
          const idx = picks[o]!
          for (let d = 0; d < D; d++) base[d] += cols[d]![idx]!
        }
        const slot = slots[s]!
        const n = slot.ids.length
        let bestIdx = picks[s]!
        for (let i = 0; i < n; i++) {
          for (let d = 0; d < D; d++) vals[d] = base[d]! + slot.cols[d]![i]!
          const res = kernel.evalAll(vals)
          const obj = res[0]!
          if (!Number.isFinite(obj)) continue
          let violation = 0
          for (let m = 1; m < res.length; m++) {
            const v = res[m]!
            if (!Number.isFinite(v)) {
              violation = Infinity
              break
            }
            if (v < minimum[m]!) {
              violation += (minimum[m]! - v) / Math.max(1, Math.abs(minimum[m]!))
            }
          }
          if (violation === 0 && obj >= (minimum[0] ?? -Infinity)) {
            const ids = picks.map((idx, k) => (k === s ? slot.ids[i]! : slots[k]!.ids[idx]!))
            if (!leafFilter || leafFilter(ids)) {
              const key = ids.join('|')
              if (!found.has(key)) found.set(key, { ids, value: obj })
            }
          }
          if (violation < cur.violation || (violation === cur.violation && obj > cur.value)) {
            cur = { violation, value: obj }
            bestIdx = i
          }
        }
        if (bestIdx !== picks[s]) {
          picks[s] = bestIdx
          changed = true
        }
      }
      if (!changed) break
    }
    if (found.size >= topN && cur.violation === 0) break
  }

  return [...found.values()].sort(compareRawBuilds)
}

export function solveCartesianFast(
  kernel: FastCompiledKernel,
  rawSlots: readonly FastSlotData[],
  minimum: readonly number[],
  topN: number,
  options: FastSolveOptions = {}
): FastSolveResult {
  const S = rawSlots.length
  const D = kernel.keys.length
  const totalCount = rawSlots.reduce((acc, s) => acc * s.ids.length, 1)

  if (options.shouldCancel?.()) {
    return { builds: [], computed: 0, failed: 0, skipped: 0, remaining: totalCount, cancelled: true }
  }
  if (S === 0 || totalCount === 0) {
    return { builds: [], computed: 0, failed: 0, skipped: 0, remaining: 0, cancelled: false }
  }

  let skipped = 0
  let slots: FastSlotData[]
  if (options.skipPareto) {
    slots = [...rawSlots]
  } else {
    slots = rawSlots.map((slot) => {
      const keep = paretoPruneIndices(slot.cols, kernel.keyMonotonicities, topN, slot.ids)
      if (keep.length === slot.ids.length) return slot
      return {
        ids: keep.map((i) => slot.ids[i]!),
        cols: slot.cols.map((col) => {
          const arr = new Float64Array(keep.length)
          for (let j = 0; j < keep.length; j++) arr[j] = col[keep[j]!]!
          return arr
        }),
      }
    })
    const afterPareto = slots.reduce((acc, s) => acc * s.ids.length, 1)
    skipped += totalCount - afterPareto
    if (afterPareto === 0) {
      return { builds: [], computed: 0, failed: 0, skipped, remaining: 0, cancelled: false }
    }
  }

  // Compute mean build for finite-difference marginal gradient sorting
  const meanStats = new Float64Array(D)
  const slotMeans = slots.map((slot) => {
    const m = new Float64Array(D)
    const n = slot.ids.length
    for (let d = 0; d < D; d++) {
      let sum = 0
      const col = slot.cols[d]!
      for (let i = 0; i < n; i++) sum += col[i]!
      m[d] = sum / n
      meanStats[d] += m[d]!
    }
    return m
  })
  const grad = new Float64Array(D)
  const baseMeanObj = kernel.evalAll(meanStats)[0]!
  const probe = new Float64Array(meanStats)
  for (let d = 0; d < D; d++) {
    const eps = Math.max(1e-4, Math.abs(meanStats[d]!) * 1e-4)
    probe[d] = meanStats[d]! + eps
    const nextObj = kernel.evalAll(probe)[0]!
    probe[d] = meanStats[d]!
    grad[d] = Number.isFinite(nextObj) && Number.isFinite(baseMeanObj) ? (nextObj - baseMeanObj) / eps : 0
  }

  // Sort items within each slot by marginal score descending, and compute slot stat spread
  const orderedWithSpread = slots.map((slot, origSlot) => {
    const n = slot.ids.length
    const scores = new Float64Array(n)
    let minS = Infinity
    let maxS = -Infinity
    for (let i = 0; i < n; i++) {
      let sc = 0
      for (let d = 0; d < D; d++) sc += slot.cols[d]![i]! * grad[d]!
      scores[i] = sc
      if (sc < minS) minS = sc
      if (sc > maxS) maxS = sc
    }
    const order = new Array<number>(n)
    for (let i = 0; i < n; i++) order[i] = i
    order.sort((a, b) => scores[b]! - scores[a]!)

    const ids = order.map((i) => slot.ids[i]!)
    const cols = slot.cols.map((col) => {
      const arr = new Float64Array(n)
      for (let j = 0; j < n; j++) arr[j] = col[order[j]!]!
      return arr
    })
    return { origSlot, ids, cols, n, spread: maxS - minS }
  })

  // Place largest slot at leaf (S - 1), and order upper slots by spread descending for early pruning
  const slotPerm = orderedWithSpread.map((_, i) => i)
  if (S > 1) {
    let leafPos = 0
    for (let i = 1; i < S; i++) {
      if (orderedWithSpread[i]!.n > orderedWithSpread[leafPos]!.n) leafPos = i
    }
    const nonLeaf = slotPerm.filter((i) => i !== leafPos)
    nonLeaf.sort((a, b) => orderedWithSpread[b]!.spread - orderedWithSpread[a]!.spread)
    slotPerm.splice(0, S, ...nonLeaf, leafPos)
  }

  const dSlots = slotPerm.map((orig) => orderedWithSpread[orig]!)

  // Apply optional shard on dSlots[0] when parallelizing a single large work unit
  if (options.firstSlotShard && options.firstSlotShard.count > 1) {
    const { index, count } = options.firstSlotShard
    const first = dSlots[0]!
    const kept: number[] = []
    for (let i = index; i < first.n; i += count) kept.push(i)
    if (kept.length === 0) {
      return { builds: [], computed: 0, failed: 0, skipped, remaining: 0, cancelled: false }
    }
    dSlots[0] = {
      ...first,
      n: kept.length,
      ids: kept.map((i) => first.ids[i]!),
      cols: first.cols.map((col) => {
        const arr = new Float64Array(kept.length)
        for (let j = 0; j < kept.length; j++) arr[j] = col[kept[j]!]!
        return arr
      }),
    }
  }

  // Precompute suffix min/max per depth and remaining-depths min/max
  const sufMin = dSlots.map((s) =>
    s.cols.map((col) => {
      const m = new Float64Array(s.n + 1)
      m[s.n] = Infinity
      for (let i = s.n - 1; i >= 0; i--) m[i] = Math.min(m[i + 1]!, col[i]!)
      return m
    })
  )
  const sufMax = dSlots.map((s) =>
    s.cols.map((col) => {
      const m = new Float64Array(s.n + 1)
      m[s.n] = -Infinity
      for (let i = s.n - 1; i >= 0; i--) m[i] = Math.max(m[i + 1]!, col[i]!)
      return m
    })
  )
  const remMin = Array.from({ length: S + 1 }, () => new Float64Array(D))
  const remMax = Array.from({ length: S + 1 }, () => new Float64Array(D))
  for (let depth = S - 1; depth >= 0; depth--) {
    for (let d = 0; d < D; d++) {
      remMin[depth]![d] = remMin[depth + 1]![d]! + sufMin[depth]![d]![0]!
      remMax[depth]![d] = remMax[depth + 1]![d]! + sufMax[depth]![d]![0]!
    }
  }

  // Subtree size per depth
  const subtreeCount = new Array<number>(S + 1).fill(1)
  for (let depth = S - 1; depth >= 0; depth--) {
    subtreeCount[depth] = subtreeCount[depth + 1]! * dSlots[depth]!.n
  }

  // Top-N management (retains exact boundary ties cleanly)
  const sharedBound = options.sharedTopNBound ?? (topN === 1 ? options.sharedBound : undefined)
  let threshold = Math.max(minimum[0] ?? -Infinity, options.initialThreshold ?? -Infinity)
  if (sharedBound) {
    const sb = readSharedSearchBound(sharedBound)
    if (sb > threshold) threshold = sb
  }

  const bestMap = new Map<string, OptimizeRawBuild>()
  let sortedBest: OptimizeRawBuild[] = []
  let nthValue = -Infinity
  const tieMargin = (v: number) => Math.max(1e-7, Math.abs(v) * 1e-11)

  const insertBuild = (ids: string[], value: number) => {
    if (!Number.isFinite(value)) return
    const key = ids.join('|')
    const prev = bestMap.get(key)
    if (prev && prev.value >= value) return
    const next = { ids, value }
    bestMap.set(key, next)
    replaceSortedBuild(sortedBest, prev, next)
    if (sortedBest.length >= topN) {
      nthValue = sortedBest[topN - 1]!.value
      const keepFloor = nthValue - tieMargin(nthValue)
      let trimIdx = sortedBest.length
      while (trimIdx > topN && sortedBest[trimIdx - 1]!.value < keepFloor) trimIdx--
      if (trimIdx < sortedBest.length) {
        for (let k = trimIdx; k < sortedBest.length; k++) {
          bestMap.delete(sortedBest[k]!.ids.join('|'))
        }
        sortedBest.length = trimIdx
      }
      if (keepFloor > threshold) threshold = keepFloor
    }
  }

  if (options.initialBuilds) {
    for (const b of options.initialBuilds) {
      if (Number.isFinite(b.value) && b.value >= threshold) {
        insertBuild(b.ids, b.value)
      }
    }
  }

  const leafMaxLen = dSlots[S - 1]!.n
  const outIdx = new Int32Array(leafMaxLen)
  const outVal = new Float64Array(leafMaxLen)
  const outFailed = new Int32Array(1)
  const boxLo = new Float64Array(D)
  const boxHi = new Float64Array(D)
  const chosenDepthIdx = new Int32Array(S)

  const reconstructIds = (leafIdx: number): string[] => {
    const ids = new Array<string>(S)
    for (let depth = 0; depth < S - 1; depth++) {
      ids[dSlots[depth]!.origSlot] = dSlots[depth]!.ids[chosenDepthIdx[depth]!]!
    }
    ids[dSlots[S - 1]!.origSlot] = dSlots[S - 1]!.ids[leafIdx]!
    return ids
  }

  let computed = 0
  let failed = 0
  let remaining = subtreeCount[0]!
  let cancelled = false
  let nodesVisited = 0
  let lastReport = Date.now()
  let lastReportedComputed = 0
  let lastReportedFailed = 0
  let lastReportedSkipped = skipped

  const maybeSyncAndReport = (force: boolean) => {
    if (options.shouldCancel?.()) {
      cancelled = true
      return
    }
    if (sharedBound) {
      if (options.sharedTopNBound) publishTopNSearchBound(sharedBound, sortedBest, topN)
      else if (sortedBest[0]) publishSharedSearchBound(sharedBound, sortedBest[0].value)
      const sb = readSharedSearchBound(sharedBound)
      if (sb > threshold) threshold = sb
    }
    const now = Date.now()
    if (!force && now - lastReport < 50) return
    lastReport = now
    if (options.onDelta) {
      options.onDelta({
        computed: computed - lastReportedComputed,
        failed: failed - lastReportedFailed,
        skipped: skipped - lastReportedSkipped,
        remaining,
      })
      lastReportedComputed = computed
      lastReportedFailed = failed
      lastReportedSkipped = skipped
    }
    if (options.onBuilds && sortedBest.length > 0) options.onBuilds(sortedBest.slice(0, topN))
    if (options.onBest && sortedBest[0]) options.onBest(sortedBest[0])
  }

  const leafFilter = options.leafFilter
  const leafSlot = dSlots[S - 1]!
  const leafCols = leafSlot.cols
  const leafN = leafSlot.n

  // For large Cartesian spaces, seed threshold with a fast 2ms coordinate ascent before branching
  if (subtreeCount[0]! > 50_000 && sortedBest.length < topN) {
    const seedSlots: FastSlotData[] = dSlots.map((s) => ({ ids: s.ids, cols: s.cols }))
    const seeds = warmStartCoordinateAscent(
      kernel,
      seedSlots,
      minimum,
      topN,
      2,
      options.shouldCancel,
      leafFilter
        ? (dIds) => {
            const origIds = new Array<string>(S)
            for (let depth = 0; depth < S; depth++) origIds[dSlots[depth]!.origSlot] = dIds[depth]!
            return leafFilter(origIds)
          }
        : undefined
    )
    for (const b of seeds) {
      const origIds = new Array<string>(S)
      for (let depth = 0; depth < S; depth++) origIds[dSlots[depth]!.origSlot] = b.ids[depth]!
      insertBuild(origIds, b.value)
    }
    if (sharedBound && sortedBest.length > 0) {
      if (options.sharedTopNBound) publishTopNSearchBound(sharedBound, sortedBest, topN)
      else publishSharedSearchBound(sharedBound, sortedBest[0]!.value)
    }
  }

  const dfs = (depth: number, acc: Float64Array): void => {
    if (cancelled) return
    if ((++nodesVisited & 4095) === 0) {
      maybeSyncAndReport(false)
      if (cancelled) return
    }

    if (depth === S - 1) {
      const tieEps = sortedBest.length >= topN ? tieMargin(nthValue) : 0
      const hitCount = kernel.leafLoop(
        leafN,
        leafCols,
        acc,
        minimum,
        threshold,
        tieEps,
        outIdx,
        outVal,
        outFailed
      )
      computed += leafN
      failed += outFailed[0]!
      remaining -= leafN
      for (let k = 0; k < hitCount; k++) {
        const val = outVal[k]!
        if (val < threshold) continue
        const ids = reconstructIds(outIdx[k]!)
        if (leafFilter && !leafFilter(ids)) continue
        insertBuild(ids, val)
      }
      return
    }

    const slot = dSlots[depth]!
    const n = slot.n
    const cols = slot.cols
    const sMin = sufMin[depth]!
    const sMax = sufMax[depth]!
    const rMin = remMin[depth + 1]!
    const rMax = remMax[depth + 1]!
    const subCount = subtreeCount[depth + 1]!
    const nextAcc = new Float64Array(D)

    for (let i = 0; i < n; i++) {
      // Suffix box check: if even the best combination across [i..n-1] cannot beat threshold/constraints, break!
      for (let d = 0; d < D; d++) {
        boxLo[d] = acc[d]! + sMin[d]![i]! + rMin[d]!
        boxHi[d] = acc[d]! + sMax[d]![i]! + rMax[d]!
      }
      if (!kernel.checkBoxBound(boxLo, boxHi, minimum, threshold)) {
        const drop = (n - i) * subCount
        skipped += drop
        remaining -= drop
        break
      }

      // Single-item box check
      for (let d = 0; d < D; d++) {
        const nv = acc[d]! + cols[d]![i]!
        nextAcc[d] = nv
        boxLo[d] = nv + rMin[d]!
        boxHi[d] = nv + rMax[d]!
      }
      if (!kernel.checkBoxBound(boxLo, boxHi, minimum, threshold)) {
        skipped += subCount
        remaining -= subCount
        continue
      }

      chosenDepthIdx[depth] = i
      dfs(depth + 1, nextAcc)
      if (cancelled) return
    }
  }

  // Always run zero-allocation compiled DFS (keeps max-size leafLoop intact at 200M-350M builds/sec)
  dfs(0, new Float64Array(D))
  maybeSyncAndReport(true)

  return {
    builds: sortedBest.slice(0, topN),
    computed,
    failed,
    skipped,
    remaining: Math.max(0, remaining),
    cancelled,
  }
}
