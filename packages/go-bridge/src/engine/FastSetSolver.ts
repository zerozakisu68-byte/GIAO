import {
  constant,
  mapBottomUp,
  prod,
  read,
  simplify,
  sum,
  traverse,
  type AnyNode,
  type NumTagFree,
  type OP as TaggedOP,
  type Range,
} from '@genshin-optimizer/pando/engine'
import type { ResolvedSetPrefs } from './PureHelpers'
import type { OptimizeRawBuild } from './OptimizerAdapter'
import {
  analyzeSingleNodeMonotonicity,
  replaceSortedBuild,
  compileFastKernel,
  evalGenshinRes,
  paretoPruneIndices,
  solveCartesianFast,
  warmStartCoordinateAscent,
  type FastCompiledKernel,
  type FastSlotData,
} from './FastBranchSolver'
import { publishSharedSearchBound, publishTopNSearchBound, readSharedSearchBound } from './SharedSearchBound'

type OP = Exclude<TaggedOP, 'tag' | 'dtag' | 'vtag'>

export interface FastProjectionTerm {
  key: string
  terms: Array<[rawStat: string, weight: number]>
}

export interface FastSignatureSpec {
  id: number
  nodes: NumTagFree[]
  minimum: number[]
  keys: string[]
  projection: FastProjectionTerm[]
}

export interface FastSetMeta {
  key: string
  rel2ClassId: number
  rel4SigId: number | null
  allowed2: boolean
  allowed4: boolean
}

export interface FastArtifactItem {
  id: string
  setIdx: number
  stats: Record<string, number>
}

export interface FastSetSearchPlan {
  weaponId: string
  topN: number
  prefs: ResolvedSetPrefs
  sets: FastSetMeta[]
  zeroSigId: number
  rel2ClassSigIds: number[]
  classPairSigIds: Record<string, number>
  signatures: FastSignatureSpec[]
  slotArts: FastArtifactItem[][]
  totalDisplaySpace: number
  baselineSeed?: OptimizeRawBuild
  /**
   * Positive factor removed from the objective by scalar normalization: a build's true objective
   * is `objectiveScale * searchValue`. Not part of the search's identity — plans that share a
   * search may differ in it.
   */
  objectiveScale: number
}

const OFFSET_KEY = '__offset__'

function isPureRead(n: AnyNode<OP>): string | undefined {
  if (n.op === 'read' && typeof n.tag.q === 'string' && Object.keys(n.tag).length === 1) {
    return n.tag.q
  }
  return undefined
}

export function isEligibleForFastSetSolver(
  baseNodes: readonly NumTagFree[],
  artSetKeySet: ReadonlySet<string>,
  candidates: ReadonlyArray<ReadonlyArray<Record<string, unknown>>>
): boolean {
  if (candidates.length !== 6 || candidates[0]!.length !== 1) return false
  let eligible = true
  const seen = new Set<AnyNode<OP>>()
  const visit = (n: AnyNode<OP>, parentIsSetThres: boolean) => {
    if (!eligible || seen.has(n)) return
    seen.add(n)
    if (n.op === 'read' && typeof n.tag.q === 'string' && artSetKeySet.has(n.tag.q)) {
      if (!parentIsSetThres) {
        eligible = false
        return
      }
    }
    if (n.op === 'thres') {
      const br0 = n.br[0]!
      const br1 = n.br[1]!
      const q0 = isPureRead(br0)
      if (
        q0 &&
        artSetKeySet.has(q0) &&
        br1.op === 'const' &&
        (br1.ex === 2 || br1.ex === 4)
      ) {
        visit(n.x[0]!, false)
        visit(n.x[1]!, false)
        visit(br0, true)
        visit(br1, false)
        return
      }
    }
    for (const c of n.x) visit(c, false)
    for (const c of n.br) visit(c, false)
  }
  for (const r of baseNodes) visit(r, false)
  return eligible
}

function isAlwaysFiniteNode(n: AnyNode<OP>, memo = new Map<AnyNode<OP>, boolean>()): boolean {
  const cached = memo.get(n)
  if (cached !== undefined) return cached
  let ok = false
  switch (n.op) {
    case 'const':
      ok = typeof n.ex === 'number' && Number.isFinite(n.ex)
      break
    case 'read':
      ok = true
      break
    case 'sum':
    case 'prod':
    case 'min':
    case 'max':
      ok = n.x.every((c) => isAlwaysFiniteNode(c, memo))
      break
    case 'thres':
      ok = n.x.every((c) => isAlwaysFiniteNode(c, memo))
      break
    case 'custom':
      ok = n.ex === 'res' && n.x.length === 1 && isAlwaysFiniteNode(n.x[0]!, memo)
      break
    default:
      ok = false
  }
  memo.set(n, ok)
  return ok
}

function substituteConstantsAndFold(
  nodes: readonly NumTagFree[],
  constMap: ReadonlyMap<string, number>
): NumTagFree[] {
  let current = simplify([...nodes] as NumTagFree[])
  for (let pass = 0; pass < 6; pass++) {
    const finiteMemo = new Map<AnyNode<OP>, boolean>()
    const mapped = mapBottomUp(current, (n) => {
      if (n.op === 'read' && typeof n.tag.q === 'string') {
        const val = constMap.get(n.tag.q)
        if (val !== undefined) return constant(val)
      }
      if (n.op === 'custom' && n.ex === 'res' && n.x.length === 1 && n.x[0]!.op === 'const' && typeof n.x[0]!.ex === 'number') {
        return constant(evalGenshinRes(n.x[0]!.ex)) as NumTagFree
      }
      if (n.op === 'prod') {
        if (n.x.some((c) => c.op === 'const' && c.ex === 0) && n.x.every((c) => isAlwaysFiniteNode(c, finiteMemo))) {
          return constant(0) as NumTagFree
        }
        if (n.x.every((c) => c.op === 'const' && typeof c.ex === 'number')) {
          let p = 1
          for (const c of n.x) p *= c.ex as number
          return constant(p) as NumTagFree
        }
        if (n.x.some((c) => c.op === 'const' && c.ex === 1)) {
          const rest = n.x.filter((c) => !(c.op === 'const' && c.ex === 1))
          if (rest.length === 0) return constant(1) as NumTagFree
          if (rest.length === 1) return rest[0]! as NumTagFree
          return { ...n, x: rest } as NumTagFree
        }
      }
      if (n.op === 'sum') {
        if (n.x.every((c) => c.op === 'const' && typeof c.ex === 'number')) {
          let s = 0
          for (const c of n.x) s += c.ex as number
          return constant(s) as NumTagFree
        }
        if (n.x.some((c) => c.op === 'const' && c.ex === 0)) {
          const rest = n.x.filter((c) => !(c.op === 'const' && c.ex === 0))
          if (rest.length === 0) return constant(0) as NumTagFree
          if (rest.length === 1) return rest[0]! as NumTagFree
          return { ...n, x: rest } as NumTagFree
        }
      }
      if ((n.op === 'min' || n.op === 'max') && n.x.length > 0 && n.x.every((c) => c.op === 'const' && typeof c.ex === 'number')) {
        const vals = n.x.map((c) => c.ex as number)
        return constant(n.op === 'min' ? Math.min(...vals) : Math.max(...vals)) as NumTagFree
      }
      if (n.op === 'sumfrac' && n.x[0]!.op === 'const' && n.x[1]!.op === 'const') {
        const a = Number(n.x[0]!.ex)
        const b = Number(n.x[1]!.ex)
        if (Number.isFinite(a) && Number.isFinite(b) && a + b !== 0) {
          return constant(a / (a + b)) as NumTagFree
        }
      }
      if (n.op === 'thres' && n.br[0]!.op === 'const' && n.br[1]!.op === 'const') {
        const a = Number(n.br[0]!.ex)
        const b = Number(n.br[1]!.ex)
        if (Number.isFinite(a) && Number.isFinite(b)) {
          return (a >= b ? n.x[0]! : n.x[1]!) as NumTagFree
        }
      }
      if ((n.op === 'match' || n.op === 'lookup') && n.br.every((b) => b.op === 'const')) {
        const br = n.br.map((b) => b.ex)
        if (n.op === 'match') {
          return (br[0] === br[1] ? n.x[0]! : n.x[1]!) as NumTagFree
        }
        const idx = n.ex[String(br[0])] ?? 0
        return n.x[idx]! as NumTagFree
      }
      if (n.op === 'subscript' && n.br[0]!.op === 'const') {
        return constant(n.ex[Number(n.br[0]!.ex)]!) as NumTagFree
      }
      return n
    })
    const next = simplify(mapped as NumTagFree[])
    if (JSON.stringify(next) === JSON.stringify(current)) return next
    current = next
  }
  return current
}

function extractLinearProjection(
  nodes: readonly NumTagFree[],
  minimum: readonly number[]
): {
  nodes: NumTagFree[]
  minimum: number[]
  keys: string[]
  projection: FastProjectionTerm[]
} {
  type Weight = Record<string, number>
  const weights = new Map<AnyNode<OP>, Weight>()

  traverse([...nodes], (n, visit) => {
    for (const c of n.x) visit(c)
    for (const c of n.br) visit(c)
    if (n.br.length > 0) return

    const cw = n.x.map((c) => weights.get(c))
    if (cw.some((w) => !w)) return

    let w: Weight
    switch (n.op) {
      case 'sum': {
        w = { [OFFSET_KEY]: cw.reduce((acc, x) => acc + (x![OFFSET_KEY] ?? 0), 0) }
        for (const x of cw) {
          for (const [k, v] of Object.entries(x!)) {
            if (k === OFFSET_KEY) continue
            w[k] = (w[k] ?? 0) + v
          }
        }
        break
      }
      case 'prod': {
        const nonConstIdx = n.x.findIndex((c) => c.op !== 'const')
        if (n.x.some((c, i) => c.op !== 'const' && i !== nonConstIdx)) return
        w = nonConstIdx !== -1 ? { ...cw[nonConstIdx]! } : { [OFFSET_KEY]: 1 }
        const factor = cw.reduce((f, x, i) => (i === nonConstIdx ? f : f * (x![OFFSET_KEY] ?? 0)), 1)
        if (factor !== 1) {
          for (const k of Object.keys(w)) w[k] = w[k]! * factor
        }
        break
      }
      case 'read': {
        const q = n.tag.q!
        w = { [q]: 1, [OFFSET_KEY]: 0 }
        break
      }
      case 'const': {
        if (typeof n.ex !== 'number') return
        w = { [OFFSET_KEY]: n.ex }
        break
      }
      default:
        return
    }
    weights.set(n, w)
  })

  const topWeights = new Map<AnyNode<OP>, Weight>()
  traverse([...nodes], (n, visit) => {
    const w = weights.get(n)
    if (w && Object.keys(w).some((k) => k !== OFFSET_KEY && w[k] !== 0)) {
      topWeights.set(n, w)
    } else {
      for (const c of n.x) visit(c)
      for (const c of n.br) visit(c)
    }
  })

  const canonicalSigMap = new Map<string, { key: string; terms: Array<[string, number]> }>()
  const normRatioMap = new Map<string, { key: string; c0: number }>()
  const weightToKey = new Map<Weight, { key: string; scale: number; offset: number }>()
  let serial = 0

  const entriesList: Array<{ w: Weight; terms: Array<[string, number]>; sig: string }> = []
  for (const w of topWeights.values()) {
    const terms: Array<[string, number]> = []
    for (const k of Object.keys(w).sort()) {
      if (k === OFFSET_KEY) continue
      const v = w[k]!
      if (v !== 0) terms.push([k, v])
    }
    const sig = terms.map(([k, v]) => `${k}:${v}`).join('|')
    entriesList.push({ w, terms, sig })
  }
  // Prefer unit-coefficient entries (c0 === 1) when registering canonical collinear directions.
  entriesList.sort((a, b) => {
    const aUnit = a.terms.length > 0 && a.terms[0]![1] === 1 ? 0 : 1
    const bUnit = b.terms.length > 0 && b.terms[0]![1] === 1 ? 0 : 1
    return aUnit - bUnit || a.sig.localeCompare(b.sig)
  })

  for (const { w, terms, sig } of entriesList) {
    if (terms.length === 0) continue
    const c0 = terms[0]![1]
    if (terms.length === 1) {
      const k0 = terms[0]![0]
      let entry = canonicalSigMap.get(k0)
      if (!entry) {
        entry = { key: k0, terms: [[k0, 1]] }
        canonicalSigMap.set(k0, entry)
      }
      weightToKey.set(w, { key: k0, scale: c0, offset: w[OFFSET_KEY] ?? 0 })
      continue
    }

    const normSig = terms.map(([k, v]) => `${k}:${(v / c0).toPrecision(12)}`).join('|')
    const existingNorm = normRatioMap.get(normSig)
    if (existingNorm) {
      weightToKey.set(w, {
        key: existingNorm.key,
        scale: c0 / existingNorm.c0,
        offset: w[OFFSET_KEY] ?? 0,
      })
      continue
    }

    let entry = canonicalSigMap.get(sig)
    if (!entry) {
      const key = `__proj_${serial++}`
      entry = { key, terms }
      canonicalSigMap.set(sig, entry)
      normRatioMap.set(normSig, { key, c0 })
    }
    weightToKey.set(w, { key: entry.key, scale: 1, offset: w[OFFSET_KEY] ?? 0 })
  }

  const projectedNodes = simplify(
    mapBottomUp([...nodes], (n, o) => {
      const w = topWeights.get(o)
      if (!w) return n
      const info = weightToKey.get(w)
      if (!info) return n
      const rNode = read({ q: info.key }) as unknown as NumTagFree
      const scaledNode = info.scale !== 1 ? (prod(info.scale, rNode as never) as unknown as NumTagFree) : rNode
      return (info.offset !== 0 ? sum(info.offset, scaledNode as never) : scaledNode) as NumTagFree
    }) as NumTagFree[]
  )

  const usedKeys = new Set<string>()
  const collectKeys = new Set<AnyNode<OP>>()
  const visitUsed = (n: AnyNode<OP>) => {
    if (collectKeys.has(n)) return
    collectKeys.add(n)
    if (n.op === 'read' && typeof n.tag.q === 'string') usedKeys.add(n.tag.q)
    for (const c of n.x) visitUsed(c)
    for (const c of n.br) visitUsed(c)
  }
  for (const r of projectedNodes) visitUsed(r)

  const projection: FastProjectionTerm[] = []
  const keys: string[] = []
  for (const entry of canonicalSigMap.values()) {
    if (usedKeys.has(entry.key)) {
      keys.push(entry.key)
      projection.push(entry)
    }
  }

  return { nodes: projectedNodes, minimum: [...minimum], keys, projection }
}

export function buildFastSetSearchPlan(params: {
  baseDetachedNodes: readonly NumTagFree[]
  baseMinimum: readonly number[]
  candidates: ReadonlyArray<ReadonlyArray<Record<string, unknown>>>
  artSetKeySet: ReadonlySet<string>
  weaponKeySet?: ReadonlySet<string>
  setsBySlotAndId: {
    slotArtSets: Array<Array<{ id: string; setKey: string }>>
  }
  prefs: ResolvedSetPrefs
  topN: number
  totalDisplaySpace: number
  currentEquippedIds?: readonly string[]
  normalizePositiveScalar?: boolean
}): FastSetSearchPlan | undefined {
  const {
    baseDetachedNodes,
    baseMinimum,
    candidates,
    artSetKeySet,
    weaponKeySet,
    setsBySlotAndId,
    prefs,
    topN,
    totalDisplaySpace,
    currentEquippedIds,
    normalizePositiveScalar,
  } = params

  if (candidates.length !== 6 || candidates[0]!.length !== 1) return undefined

  // Extract weapon constants from candidates[0][0], defaulting all weapon keys to 0,
  // and zero out any artifact stat keys that are absent/zero on every candidate artifact.
  const presentArtifactStats = new Set<string>()
  for (let s = 1; s < candidates.length; s++) {
    for (const cand of candidates[s]!) {
      for (const [k, v] of Object.entries(cand)) {
        if (k !== 'id' && !artSetKeySet.has(k) && typeof v === 'number' && v !== 0) {
          presentArtifactStats.add(k)
        }
      }
    }
  }
  const weaponCand = candidates[0]![0]!
  const weaponConstMap = new Map<string, number>()
  if (weaponKeySet) {
    for (const wk of weaponKeySet) weaponConstMap.set(wk, 0)
  }
  weaponConstMap.set('lvl', 0)
  weaponConstMap.set('ascension', 0)
  weaponConstMap.set('refinement', 0)
  for (const [k, v] of Object.entries(weaponCand)) {
    if (k !== 'id' && typeof v === 'number') weaponConstMap.set(k, v)
  }
  let weaponFoldedNodes = substituteConstantsAndFold(baseDetachedNodes, weaponConstMap)

  if (!isEligibleForFastSetSolver(weaponFoldedNodes, artSetKeySet, candidates)) {
    return undefined
  }

  // Zero out absent raw artifact stat reads (e.g., undefined_dmg_ -> 0) before set specialization.
  const absentStatMap = new Map<string, number>()
  const seenStatRead = new Set<AnyNode<OP>>()
  const collectAbsent = (n: AnyNode<OP>) => {
    if (seenStatRead.has(n)) return
    seenStatRead.add(n)
    if (
      n.op === 'read' &&
      typeof n.tag.q === 'string' &&
      !artSetKeySet.has(n.tag.q) &&
      !presentArtifactStats.has(n.tag.q)
    ) {
      absentStatMap.set(n.tag.q, 0)
    }
    for (const c of n.x) collectAbsent(c)
    for (const c of n.br) collectAbsent(c)
  }
  for (const r of weaponFoldedNodes) collectAbsent(r)
  if (absentStatMap.size > 0) {
    weaponFoldedNodes = substituteConstantsAndFold(weaponFoldedNodes, absentStatMap)
  }

  // Exact argmax-preserving positive scalar normalization when topN === 1 and no objective floor.
  let objectiveScale = 1
  if (normalizePositiveScalar && topN === 1 && baseMinimum[0] === -Infinity && weaponFoldedNodes.length > 0) {
    const stripPosScalar = (node: NumTagFree): NumTagFree => {
      if (node.op === 'prod') {
        const rest: NumTagFree[] = []
        for (const c of node.x) {
          if (c.op === 'const' && typeof c.ex === 'number' && Number.isFinite(c.ex) && c.ex > 0) {
            objectiveScale *= c.ex
            continue
          }
          rest.push(stripPosScalar(c))
        }
        if (rest.length === 0) return constant(1) as NumTagFree
        if (rest.length === 1) return rest[0]!
        return { ...node, x: rest } as NumTagFree
      }
      return node
    }
    weaponFoldedNodes = [stripPosScalar(weaponFoldedNodes[0]!), ...weaponFoldedNodes.slice(1)]
  }

  // Collect relevant sets referenced in weaponFoldedNodes
  const relevantSetKeys = new Set<string>()
  const seen = new Set<AnyNode<OP>>()
  const visitRel = (n: AnyNode<OP>) => {
    if (seen.has(n)) return
    seen.add(n)
    if (n.op === 'read' && typeof n.tag.q === 'string' && artSetKeySet.has(n.tag.q)) {
      relevantSetKeys.add(n.tag.q)
    }
    for (const c of n.x) visitRel(c)
    for (const c of n.br) visitRel(c)
  }
  for (const r of weaponFoldedNodes) visitRel(r)

  const signatures: FastSignatureSpec[] = []
  const sigAstMap = new Map<string, number>()

  const getOrCreateSignature = (activeSetCounts: Record<string, number>): number => {
    const constMap = new Map<string, number>()
    for (const s of relevantSetKeys) constMap.set(s, activeSetCounts[s] ?? 0)
    const specialized = substituteConstantsAndFold(weaponFoldedNodes, constMap)
    const astKey = JSON.stringify(specialized)
    const existing = sigAstMap.get(astKey)
    if (existing !== undefined) return existing
    const proj = extractLinearProjection(specialized, baseMinimum)
    const id = signatures.length
    signatures.push({
      id,
      nodes: proj.nodes,
      minimum: proj.minimum,
      keys: proj.keys,
      projection: proj.projection,
    })
    sigAstMap.set(astKey, id)
    return id
  }

  const zeroSigId = getOrCreateSignature({})
  const setPresentList = Array.from(
    new Set(setsBySlotAndId.slotArtSets.flatMap((slot) => slot.map((a) => a.setKey)))
  ).sort()

  const allowed2Set = new Set<string>(prefs.setFilter2)
  const allowed4Set = new Set<string>(prefs.setFilter4)
  // Whether any combination `isComboAllowed` accepts can activate a set's 2pc / 4pc bonus. A bonus
  // no allowed build can activate needs no signature: every family rejects builds that would
  // activate it (allowed flags or `isComboAllowed`), so its pieces behave exactly as bonus-free.
  const singleFilter2 = prefs.setFilter2.length === 1 && prefs.setFilter4.length === 0
  const canActivate4 = (key: string) => prefs.allow4pc && (prefs.setFilter4.length === 0 || allowed4Set.has(key))
  const canActivate2 = (key: string) =>
    prefs.allow2pc && (prefs.setFilter2.length === 0 || allowed2Set.has(key) || singleFilter2)
  const rel2ClassAstToId = new Map<string, number>()
  const rel2ClassSigIds: number[] = [zeroSigId]
  const rel2ClassReps: string[][] = [[]]

  const sets: FastSetMeta[] = setPresentList.map((key) => {
    const allowed2 = prefs.setFilter2.length === 0 || allowed2Set.has(key)
    const allowed4 = prefs.setFilter4.length === 0 || allowed4Set.has(key)
    let rel2ClassId = 0
    let rel4SigId: number | null = null

    if (relevantSetKeys.has(key) && canActivate2(key)) {
      const sig2Id = getOrCreateSignature({ [key]: 2 })
      if (sig2Id !== zeroSigId) {
        const keyStr = String(sig2Id)
        let cid = rel2ClassAstToId.get(keyStr)
        if (cid === undefined) {
          cid = rel2ClassSigIds.length
          rel2ClassAstToId.set(keyStr, cid)
          rel2ClassSigIds.push(sig2Id)
          rel2ClassReps.push([key])
        } else {
          rel2ClassReps[cid]!.push(key)
        }
        rel2ClassId = cid
      }
    }
    if (relevantSetKeys.has(key) && canActivate4(key)) {
      const sig4Id = getOrCreateSignature({ [key]: 4 })
      if (sig4Id !== zeroSigId) {
        rel4SigId = sig4Id
      }
    }

    return { key, rel2ClassId, rel4SigId, allowed2, allowed4 }
  })

  // Compute classPairSigIds for every pair of relevant 2pc classes (1 <= c1 <= c2 <= M)
  const classPairSigIds: Record<string, number> = {}
  const numClasses = rel2ClassSigIds.length - 1
  for (let c1 = 1; c1 <= numClasses; c1++) {
    for (let c2 = c1; c2 <= numClasses; c2++) {
      const rep1 = rel2ClassReps[c1]![0]!
      const rep2 = c1 === c2 ? rel2ClassReps[c1]![1] : rel2ClassReps[c2]![0]
      if (!rep2) continue
      classPairSigIds[`${c1}:${c2}`] = getOrCreateSignature({ [rep1]: 2, [rep2]: 2 })
    }
  }

  // Collect all raw stat keys referenced by any signature
  const rawStatKeys = new Set<string>()
  for (const sig of signatures) {
    for (const p of sig.projection) {
      for (const [rawKey] of p.terms) rawStatKeys.add(rawKey)
    }
  }

  const setKeyToIdx = new Map<string, number>()
  sets.forEach((s, i) => setKeyToIdx.set(s.key, i))

  const slotArts: FastArtifactItem[][] = [0, 1, 2, 3, 4].map((slotIdx) => {
    const slotCands = candidates[slotIdx + 1]!
    const slotMeta = setsBySlotAndId.slotArtSets[slotIdx]!
    const metaById = new Map<string, string>()
    for (const m of slotMeta) metaById.set(m.id, m.setKey)

    return slotCands.map((cand) => {
      const id = String(cand.id)
      const setKey = metaById.get(id)!
      const setIdx = setKeyToIdx.get(setKey)!
      const stats: Record<string, number> = {}
      for (const rk of rawStatKeys) {
        const v = cand[rk]
        if (typeof v === 'number' && v !== 0) stats[rk] = v
      }
      return { id, setIdx, stats }
    })
  })

  // Verify currentEquippedIds as a feasible baselineSeed if all 5 slots are present and allowed
  let baselineSeed: OptimizeRawBuild | undefined
  if (currentEquippedIds && currentEquippedIds.length === 5) {
    const picked: FastArtifactItem[] = []
    for (let s = 0; s < 5; s++) {
      const item = slotArts[s]!.find((a) => a.id === currentEquippedIds[s])
      if (item) picked.push(item)
    }
    if (picked.length === 5) {
      const setCounts = new Map<string, number>()
      for (const item of picked) {
        const sk = sets[item.setIdx]!.key
        setCounts.set(sk, (setCounts.get(sk) ?? 0) + 1)
      }
      const comboOk = isComboAllowed(setCounts, prefs)
      if (comboOk) {
        const activeCounts: Record<string, number> = {}
        for (const [sk, cnt] of setCounts) {
          if (cnt >= 4) activeCounts[sk] = 4
          else if (cnt >= 2) activeCounts[sk] = 2
        }
        const sigId = getOrCreateSignature(activeCounts)
        const sig = signatures[sigId]!
        const kernel = compileFastKernel(sig.nodes, sig.keys)
        const vals = new Float64Array(sig.keys.length)
        for (let d = 0; d < sig.projection.length; d++) {
          let sumVal = 0
          for (const [rk, w] of sig.projection[d]!.terms) {
            for (const item of picked) sumVal += (item.stats[rk] ?? 0) * w
          }
          vals[d] = sumVal
        }
        const score = kernel.evalPoint(vals, sig.minimum)
        if (Number.isFinite(score) && score >= (baseMinimum[0] ?? -Infinity)) {
          baselineSeed = {
            ids: [String(weaponCand.id), ...picked.map((p) => p.id)],
            value: score,
          }
        }
      }
    }
  }

  return {
    weaponId: String(weaponCand.id),
    topN,
    prefs,
    sets,
    zeroSigId,
    rel2ClassSigIds,
    classPairSigIds,
    signatures,
    slotArts,
    totalDisplaySpace,
    baselineSeed,
    objectiveScale,
  }
}

function isComboAllowed(counts: ReadonlyMap<string, number>, prefs: ResolvedSetPrefs): boolean {
  const four: string[] = []
  const two: string[] = []
  for (const [s, c] of counts) {
    if (c >= 4) four.push(s)
    else if (c >= 2) two.push(s)
  }
  if (four.length === 1) {
    if (!prefs.allow4pc) return false
    return prefs.setFilter4.length === 0 || prefs.setFilter4.includes(four[0]! as never)
  }
  if (two.length === 2) {
    if (!prefs.allow2pc) return false
    if (prefs.setFilter2.length === 0) return true
    if (prefs.setFilter2.length === 1 && prefs.setFilter4.length === 0) {
      return two.some((s) => s === prefs.setFilter2[0])
    }
    return two.every((s) => prefs.setFilter2.includes(s as never))
  }
  if (two.length === 1) {
    if (!prefs.allow2pc || !prefs.allowRainbow3) return false
    return prefs.setFilter2.length === 0 || prefs.setFilter2.includes(two[0]! as never)
  }
  return prefs.allowRainbow5
}

interface BoxRange {
  lo: Float64Array
  hi: Float64Array
}

interface SigRuntime {
  spec: FastSignatureSpec
  kernel: FastCompiledKernel
  /** `slotAllCols[slot][dim][itemIdx]` */
  slotAllCols: Float64Array[][]
  /** `setPareto[slot][setIdx]` */
  setPareto: Array<Array<FastSlotData | null>>
  /** `setBoxes[slot][setIdx]` */
  setBoxes: Array<Array<BoxRange | null>>
  globalPareto: FastSlotData[]
  globalBoxes: BoxRange[]
  offPieceCache: Map<string, { data: FastSlotData; box: BoxRange }>
}

function unionBox(boxes: ReadonlyArray<BoxRange | null>, D: number): BoxRange | null {
  let lo: Float64Array | null = null
  let hi: Float64Array | null = null
  for (const b of boxes) {
    if (!b) continue
    if (!lo) {
      lo = new Float64Array(b.lo)
      hi = new Float64Array(b.hi)
    } else {
      for (let d = 0; d < D; d++) {
        if (b.lo[d]! < lo[d]!) lo[d] = b.lo[d]!
        if (b.hi[d]! > hi![d]!) hi![d] = b.hi[d]!
      }
    }
  }
  return lo && hi ? { lo, hi } : null
}

function computeSlotDataBox(data: FastSlotData, D: number): BoxRange | null {
  const n = data.ids.length
  if (n === 0) return null
  const lo = new Float64Array(D).fill(Infinity)
  const hi = new Float64Array(D).fill(-Infinity)
  for (let d = 0; d < D; d++) {
    const col = data.cols[d]!
    for (let i = 0; i < n; i++) {
      const v = col[i]!
      if (v < lo[d]!) lo[d] = v
      if (v > hi[d]!) hi[d] = v
    }
  }
  return { lo, hi }
}

function sumBoxes(boxes: readonly (BoxRange | null)[], D: number): BoxRange | null {
  const lo = new Float64Array(D)
  const hi = new Float64Array(D)
  for (const b of boxes) {
    if (!b) return null
    for (let d = 0; d < D; d++) {
      lo[d] += b.lo[d]!
      hi[d] += b.hi[d]!
    }
  }
  return { lo, hi }
}

export function runFastSetPlan(
  plan: FastSetSearchPlan,
  options: {
    shouldCancel?: () => boolean
    onDelta?: (delta: { computed: number; failed: number; skipped: number; remaining: number }) => void
    onBuilds?: (builds: OptimizeRawBuild[]) => void
    onBest?: (build: OptimizeRawBuild) => void
    sharedBound?: SharedArrayBuffer
    sharedTopNBound?: SharedArrayBuffer
    detectTies?: boolean
    shard?: { index: number; count: number }
    initialMin0?: number
  } = {}
): {
  builds: OptimizeRawBuild[]
  computed: number
  failed: number
  skipped: number
  remaining: number
  cancelled: boolean
} {
  if (options.shouldCancel?.()) {
    return {
      builds: [],
      computed: 0,
      failed: 0,
      skipped: 0,
      remaining: plan.totalDisplaySpace,
      cancelled: true,
    }
  }
  if (plan.slotArts.some((s) => s.length === 0)) {
    return { builds: [], computed: 0, failed: 0, skipped: 0, remaining: 0, cancelled: false }
  }

  const effectiveTopN = options.detectTies ? plan.topN + 1 : plan.topN
  const sharedBound = options.sharedTopNBound ?? (effectiveTopN === 1 ? options.sharedBound : undefined)
  const tieMargin = (v: number) => Math.max(1e-7, Math.abs(v) * 1e-11)

  let threshold = options.initialMin0 ?? -Infinity
  if (sharedBound) {
    const sb = readSharedSearchBound(sharedBound)
    if (sb > threshold) threshold = sb
  }

  const bestMap = new Map<string, OptimizeRawBuild>()
  let sortedBest: OptimizeRawBuild[] = []
  const insertBuild = (ids: string[], value: number) => {
    if (!Number.isFinite(value)) return
    const key = ids.join('|')
    const prev = bestMap.get(key)
    if (prev && prev.value >= value) return
    const next = { ids, value }
    bestMap.set(key, next)
    replaceSortedBuild(sortedBest, prev, next)
    if (sortedBest.length >= effectiveTopN) {
      const nth = sortedBest[effectiveTopN - 1]!.value
      const floor = nth - tieMargin(nth)
      let trimIdx = sortedBest.length
      while (trimIdx > effectiveTopN && sortedBest[trimIdx - 1]!.value < floor) trimIdx--
      if (trimIdx < sortedBest.length) {
        for (let k = trimIdx; k < sortedBest.length; k++) {
          bestMap.delete(sortedBest[k]!.ids.join('|'))
        }
        sortedBest.length = trimIdx
      }
      if (floor > threshold) threshold = floor
    }
  }

  if (plan.baselineSeed && plan.baselineSeed.value >= threshold) {
    insertBuild(plan.baselineSeed.ids, plan.baselineSeed.value)
  }

  // Group artifact indices per (slot, setIdx)
  const numSets = plan.sets.length
  const slotSetIndices: number[][][] = [0, 1, 2, 3, 4].map((slot) => {
    const arr: number[][] = Array.from({ length: numSets }, () => [])
    plan.slotArts[slot]!.forEach((a, i) => arr[a.setIdx]!.push(i))
    return arr
  })

  const idToSetIdx = new Map<string, number>()
  for (let s = 0; s < 5; s++) {
    for (const a of plan.slotArts[s]!) idToSetIdx.set(a.id, a.setIdx)
  }

  const sigRuntimeCache = new Map<number, SigRuntime>()
  const getRuntime = (sigId: number): SigRuntime => {
    let rt = sigRuntimeCache.get(sigId)
    if (rt) return rt
    const spec = plan.signatures[sigId]!
    const D = spec.keys.length

    // Project every artifact in each slot
    const slotAllCols = plan.slotArts.map((arts) => {
      const n = arts.length
      const cols = Array.from({ length: D }, () => new Float64Array(n))
      for (let i = 0; i < n; i++) {
        const st = arts[i]!.stats
        for (let d = 0; d < D; d++) {
          let val = 0
          for (const [rk, w] of spec.projection[d]!.terms) {
            val += (st[rk] ?? 0) * w
          }
          cols[d]![i] = val
        }
      }
      return cols
    })

    // Build conservative global ranges for monotonicity & trivial-constraint elimination
    const ranges = new Map<string, Range>()
    for (let d = 0; d < D; d++) {
      let minSum = 0
      let maxSum = 0
      for (let s = 0; s < 5; s++) {
        const col = slotAllCols[s]![d]!
        let lo = Infinity
        let hi = -Infinity
        for (let i = 0; i < col.length; i++) {
          if (col[i]! < lo) lo = col[i]!
          if (col[i]! > hi) hi = col[i]!
        }
        minSum += lo
        maxSum += hi
      }
      ranges.set(spec.keys[d]!, { min: minSum, max: maxSum })
    }

    // Drop constraint nodes guaranteed satisfied by every possible build (mirrors Pando pruneRange)
    const activeNodes: NumTagFree[] = [spec.nodes[0]!]
    const activeMinimum: number[] = [spec.minimum[0]!]
    for (let m = 1; m < spec.nodes.length; m++) {
      const analysis = analyzeSingleNodeMonotonicity(spec.nodes[m]!, spec.keys, ranges)
      if (!analysis.hasUnsafeOp && Number.isFinite(analysis.rootRange.min) && analysis.rootRange.min >= spec.minimum[m]!) {
        continue
      }
      activeNodes.push(spec.nodes[m]!)
      activeMinimum.push(spec.minimum[m]!)
    }

    let effSpec = spec
    let effSlotAllCols = slotAllCols
    let effD = D
    if (activeNodes.length < spec.nodes.length) {
      const usedKeys = new Set<string>()
      const seenNodes = new Set<AnyNode<OP>>()
      const collectUsed = (n: AnyNode<OP>) => {
        if (seenNodes.has(n)) return
        seenNodes.add(n)
        if (n.op === 'read' && typeof n.tag.q === 'string') usedKeys.add(n.tag.q)
        for (const c of n.x) collectUsed(c)
        for (const c of n.br) collectUsed(c)
      }
      for (const r of activeNodes) collectUsed(r)
      const keepDims: number[] = []
      for (let d = 0; d < D; d++) {
        if (usedKeys.has(spec.keys[d]!)) keepDims.push(d)
      }
      effSpec = {
        ...spec,
        nodes: activeNodes,
        minimum: activeMinimum,
        keys: keepDims.map((d) => spec.keys[d]!),
        projection: keepDims.map((d) => spec.projection[d]!),
      }
      effSlotAllCols = slotAllCols.map((cols) => keepDims.map((d) => cols[d]!))
      effD = keepDims.length
    }

    const kernel = compileFastKernel(effSpec.nodes, effSpec.keys, ranges)

    const setPareto: Array<Array<FastSlotData | null>> = []
    const setBoxes: Array<Array<BoxRange | null>> = []
    const globalPareto: FastSlotData[] = []
    const globalBoxes: BoxRange[] = []

    for (let s = 0; s < 5; s++) {
      const arts = plan.slotArts[s]!
      const cols = effSlotAllCols[s]!
      const sPareto: Array<FastSlotData | null> = new Array(numSets).fill(null)
      const sBoxes: Array<BoxRange | null> = new Array(numSets).fill(null)

      for (let setIdx = 0; setIdx < numSets; setIdx++) {
        const idxs = slotSetIndices[s]![setIdx]!
        if (idxs.length === 0) continue
        const subCols = cols.map((c) => {
          const out = new Float64Array(idxs.length)
          for (let j = 0; j < idxs.length; j++) out[j] = c[idxs[j]!]!
          return out
        })
        const subIds = idxs.map((i) => arts[i]!.id)
        const kept = paretoPruneIndices(subCols, kernel.keyMonotonicities, effectiveTopN, subIds)
        const data: FastSlotData = {
          ids: kept.map((k) => subIds[k]!),
          cols: subCols.map((c) => {
            const out = new Float64Array(kept.length)
            for (let j = 0; j < kept.length; j++) out[j] = c[kept[j]!]!
            return out
          }),
        }
        sPareto[setIdx] = data
        sBoxes[setIdx] = computeSlotDataBox(data, effD)
      }
      setPareto.push(sPareto)
      setBoxes.push(sBoxes)

      const allIds = arts.map((a) => a.id)
      const gKept = paretoPruneIndices(cols, kernel.keyMonotonicities, effectiveTopN, allIds)
      const gData: FastSlotData = {
        ids: gKept.map((k) => allIds[k]!),
        cols: cols.map((c) => {
          const out = new Float64Array(gKept.length)
          for (let j = 0; j < gKept.length; j++) out[j] = c[gKept[j]!]!
          return out
        }),
      }
      globalPareto.push(gData)
      globalBoxes.push(computeSlotDataBox(gData, effD)!)
    }

    rt = {
      spec: effSpec,
      kernel,
      slotAllCols: effSlotAllCols,
      setPareto,
      setBoxes,
      globalPareto,
      globalBoxes,
      offPieceCache: new Map(),
    }
    sigRuntimeCache.set(sigId, rt)
    return rt
  }

  const getOffPiece = (
    rt: SigRuntime,
    slot: number,
    exA: number,
    exB = -1,
    allowedSets?: ReadonlySet<number>
  ): { data: FastSlotData; box: BoxRange } | null => {
    const key = allowedSets
      ? `${slot}:${exA}:${exB}:sub`
      : `${slot}:${exA}:${exB}`
    if (!allowedSets) {
      const cached = rt.offPieceCache.get(key)
      if (cached) return cached
    }
    const D = rt.spec.keys.length
    const parts: FastSlotData[] = []
    let totalLen = 0
    for (let setIdx = 0; setIdx < numSets; setIdx++) {
      if (setIdx === exA || setIdx === exB) continue
      if (allowedSets && !allowedSets.has(setIdx)) continue
      const p = rt.setPareto[slot]![setIdx]
      if (p) {
        parts.push(p)
        totalLen += p.ids.length
      }
    }
    if (totalLen === 0) return null
    const mergedIds = new Array<string>(totalLen)
    const mergedCols = Array.from({ length: D }, () => new Float64Array(totalLen))
    let off = 0
    for (const p of parts) {
      const len = p.ids.length
      for (let i = 0; i < len; i++) mergedIds[off + i] = p.ids[i]!
      for (let d = 0; d < D; d++) mergedCols[d]!.set(p.cols[d]!, off)
      off += len
    }
    const kept = paretoPruneIndices(mergedCols, rt.kernel.keyMonotonicities, effectiveTopN, mergedIds)
    const data: FastSlotData = {
      ids: kept.map((k) => mergedIds[k]!),
      cols: mergedCols.map((c) => {
        const out = new Float64Array(kept.length)
        for (let j = 0; j < kept.length; j++) out[j] = c[kept[j]!]!
        return out
      }),
    }
    const res = { data, box: computeSlotDataBox(data, D)! }
    if (!allowedSets) rt.offPieceCache.set(key, res)
    return res
  }

  const getFilteredSlotPool = (
    rt: SigRuntime,
    slot: number,
    keepPerSetIdx: ReadonlySet<number>,
    crossPruneSetIdx: ReadonlySet<number>
  ): FastSlotData | null => {
    const D = rt.spec.keys.length
    const finalIds: string[] = []
    const colChunks: Float64Array[][] = Array.from({ length: D }, () => [])

    for (const setIdx of keepPerSetIdx) {
      const p = rt.setPareto[slot]![setIdx]
      if (!p) continue
      for (const id of p.ids) finalIds.push(id)
      for (let d = 0; d < D; d++) colChunks[d]!.push(p.cols[d]!)
    }

    if (crossPruneSetIdx.size > 0) {
      const irr = getOffPiece(rt, slot, -1, -1, crossPruneSetIdx)
      if (irr) {
        for (const id of irr.data.ids) finalIds.push(id)
        for (let d = 0; d < D; d++) colChunks[d]!.push(irr.data.cols[d]!)
      }
    }

    if (finalIds.length === 0) return null
    const total = finalIds.length
    const cols = colChunks.map((chunks) => {
      const out = new Float64Array(total)
      let o = 0
      for (const c of chunks) {
        out.set(c, o)
        o += c.length
      }
      return out
    })
    return { ids: finalIds, cols }
  }

  // Warm start: run quick coordinate ascent on up to 3 relevant 4pc layouts & 3 relevant 2+2 layouts
  const evalBoxUb = (rt: SigRuntime, boxes: readonly (BoxRange | null)[]): number => {
    const D = rt.spec.keys.length
    const sumB = sumBoxes(boxes, D)
    if (!sumB) return -Infinity
    return rt.kernel.evalBoxUpperBound(sumB.lo, sumB.hi, rt.spec.minimum)
  }

  const checkBoxPasses = (rt: SigRuntime, boxes: readonly (BoxRange | null)[]): boolean => {
    const ub = evalBoxUb(rt, boxes)
    return ub !== -Infinity && (threshold <= -Infinity || ub >= threshold)
  }

  const runWarmStartLayout = (rt: SigRuntime, slots: Array<FastSlotData | null>) => {
    if (slots.some((s) => !s || s.ids.length === 0)) return
    const candidates = warmStartCoordinateAscent(
      rt.kernel,
      slots as FastSlotData[],
      rt.spec.minimum,
      effectiveTopN,
      2,
      options.shouldCancel,
      (ids) => {
        const counts = new Map<string, number>()
        for (const id of ids) {
          const sk = plan.sets[idToSetIdx.get(id)!]!.key
          counts.set(sk, (counts.get(sk) ?? 0) + 1)
        }
        return isComboAllowed(counts, plan.prefs)
      }
    )
    for (const b of candidates) {
      insertBuild([plan.weaponId, ...b.ids], b.value)
    }
  }

  const relevantSets = plan.sets.map((s, idx) => ({ s, idx })).filter(({ s }) => s.rel4SigId !== null || s.rel2ClassId > 0)
  const zero2pcSetIdxs = new Set(
    plan.sets.map((s, idx) => ({ s, idx })).filter(({ s }) => s.rel2ClassId === 0).map(({ idx }) => idx)
  )
  const zero4pcSetIdxs = new Set(
    plan.sets.map((s, idx) => ({ s, idx })).filter(({ s }) => s.rel4SigId === null).map(({ idx }) => idx)
  )
  const pureIrrelevantSetIdxs = new Set(
    plan.sets.map((s, idx) => ({ s, idx })).filter(({ s }) => s.rel4SigId === null && s.rel2ClassId === 0).map(({ idx }) => idx)
  )
  const rel2Or4SetIdxs = new Set(relevantSets.map(({ idx }) => idx))

  if (plan.prefs.allow4pc) {
    let tried = 0
    for (const { s, idx } of relevantSets) {
      if (!s.allowed4 || s.rel4SigId === null) continue
      const rt = getRuntime(s.rel4SigId)
      const sP = [0, 1, 2, 3, 4].map((slot) => rt.setPareto[slot]![idx])
      if (sP.every((p) => p !== null)) {
        runWarmStartLayout(rt, sP)
        tried++
        if (tried >= 2) break
      } else {
        for (let off = 0; off < 5 && tried < 2; off++) {
          if (![0, 1, 2, 3, 4].every((sl) => sl === off || sP[sl] !== null)) continue
          const offP = getOffPiece(rt, off, idx)
          if (!offP) continue
          runWarmStartLayout(rt, [0, 1, 2, 3, 4].map((sl) => (sl === off ? offP.data : sP[sl]!)))
          tried++
          break
        }
      }
    }
  }
  if (plan.prefs.allow2pc) {
    const allowed2 = relevantSets.filter(({ s }) => s.allowed2 && s.rel2ClassId > 0)
    const singleMode = plan.prefs.setFilter2.length === 1 && plan.prefs.setFilter4.length === 0
    let tried = 0
    for (let i = 0; i < allowed2.length && tried < 2; i++) {
      for (let j = i + 1; j < allowed2.length && tried < 2; j++) {
        const a = allowed2[i]!
        const b = allowed2[j]!
        if (plan.prefs.setFilter2.length > 0 && !singleMode) {
          if (!a.s.allowed2 || !b.s.allowed2) continue
        }
        const c1 = Math.min(a.s.rel2ClassId, b.s.rel2ClassId)
        const c2 = Math.max(a.s.rel2ClassId, b.s.rel2ClassId)
        const sigId = plan.classPairSigIds[`${c1}:${c2}`]
        if (sigId === undefined) continue
        const rt = getRuntime(sigId)
        const aP = [0, 1, 2, 3, 4].map((sl) => rt.setPareto[sl]![a.idx])
        const bP = [0, 1, 2, 3, 4].map((sl) => rt.setPareto[sl]![b.idx])
        let launched = false
        for (let off = 0; off < 5 && !launched; off++) {
          const offP = getOffPiece(rt, off, a.idx, b.idx)
          if (!offP) continue
          const rem = [0, 1, 2, 3, 4].filter((sl) => sl !== off)
          for (let x = 0; x < 4 && !launched; x++) {
            for (let y = x + 1; y < 4 && !launched; y++) {
              const a0 = rem[x]!, a1 = rem[y]!
              const layout = [0, 1, 2, 3, 4].map((sl) =>
                sl === off ? offP.data : sl === a0 || sl === a1 ? aP[sl]! : bP[sl]!
              )
              if (layout.every((s) => s !== null)) {
                runWarmStartLayout(rt, layout)
                launched = true
                tried++
              }
            }
          }
        }
        if (!launched) {
          for (let x = 0; x < 5 && !launched; x++) {
            for (let y = x + 1; y < 5 && !launched; y++) {
              const two = new Set([x, y])
              const layout = [0, 1, 2, 3, 4].map((sl) => (two.has(sl) ? bP[sl]! : aP[sl]!))
              if (layout.every((s) => s !== null)) {
                runWarmStartLayout(rt, layout)
                launched = true
                tried++
              }
            }
          }
        }
      }
    }
  }

  if (sharedBound) {
    if (options.sharedTopNBound) publishTopNSearchBound(sharedBound, sortedBest, effectiveTopN)
    else if (sortedBest[0]) publishSharedSearchBound(sharedBound, sortedBest[0].value)
    const sb = readSharedSearchBound(sharedBound)
    if (sb > threshold) threshold = sb
  }

  type WorkUnit = {
    sigId: number
    slots: FastSlotData[]
    estCount: number
    ub: number
    leafFilter?: (ids: string[]) => boolean
  }

  const units: WorkUnit[] = []
  let skipped = 0
  let computed = 0
  let failed = 0

  const addUnitIfPasses = (
    rt: SigRuntime,
    slots: (FastSlotData | null)[],
    boxes: (BoxRange | null)[],
    leafFilter?: (ids: string[]) => boolean
  ) => {
    if (slots.some((s) => !s || s.ids.length === 0)) return
    const validSlots = slots as FastSlotData[]
    const count = validSlots.reduce((acc, s) => acc * s.ids.length, 1)
    const ub = evalBoxUb(rt, boxes)
    if (ub === -Infinity || (threshold > -Infinity && ub < threshold)) {
      skipped += count
      return
    }
    units.push({ sigId: rt.spec.id, slots: validSlots, estCount: count, ub, leafFilter })
  }

  /**
   * Shard owning a work unit. Unit lists differ between threads (each drops units below its own,
   * differently timed threshold, and some families only emit a unit when a probe beats it), so
   * ownership must come from the unit itself, never from its position in a thread's list.
   */
  const unitOwner = (unit: WorkUnit, count: number): number => {
    let h = Math.imul(2166136261 ^ unit.sigId, 16777619)
    const mix = (text: string) => {
      for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
      h = Math.imul(h ^ 0x7c, 16777619)
    }
    for (const slot of unit.slots) {
      mix(String(slot.ids.length))
      mix(slot.ids[0] ?? '')
      mix(slot.ids[slot.ids.length - 1] ?? '')
    }
    if (unit.leafFilter) mix('filtered')
    return (h >>> 0) % count
  }

  const executeUnits = (unitList: WorkUnit[]) => {
    // Sort highest upper-bound first so the true optimum is found immediately and prunes the rest!
    unitList.sort((a, b) => b.ub - a.ub || a.estCount - b.estCount)
    const shard = options.shard
    for (let uIdx = 0; uIdx < unitList.length; uIdx++) {
      if (options.shouldCancel?.()) return true
      const unit = unitList[uIdx]!
      // Large units are split across every shard by first-slot stride; the rest have one owner.
      // Both decisions depend only on the unit, so every shard agrees on them.
      const splitSingle = shard && shard.count > 1 && unit.estCount > 50_000
      if (shard && shard.count > 1 && !splitSingle && unitOwner(unit, shard.count) !== shard.index) {
        continue
      }

      if (sharedBound) {
        const sb = readSharedSearchBound(sharedBound)
        if (sb > threshold) threshold = sb
      }
      if (threshold > -Infinity && unit.ub < threshold) {
        skipped += unit.estCount
        continue
      }

      const rt = getRuntime(unit.sigId)
      const res = solveCartesianFast(rt.kernel, unit.slots, rt.spec.minimum, effectiveTopN, {
        skipPareto: true,
        initialThreshold: threshold,
        sharedBound: options.sharedBound,
        sharedTopNBound: options.sharedTopNBound,
        shouldCancel: options.shouldCancel,
        leafFilter: unit.leafFilter,
        firstSlotShard: splitSingle ? shard : undefined,
        onDelta: (d) => {
          computed += d.computed
          failed += d.failed
          skipped += d.skipped
          options.onDelta?.({
            computed: d.computed,
            failed: d.failed,
            skipped: d.skipped,
            remaining: Math.max(0, plan.totalDisplaySpace - computed - skipped),
          })
        },
        onBest: options.onBest,
        onBuilds: options.onBuilds,
      })

      for (const b of res.builds) {
        insertBuild([plan.weaponId, ...b.ids], b.value)
      }
      if (res.cancelled) return true
    }
    return false
  }

  const cancelOut = () => ({
    builds: sortedBest.slice(0, effectiveTopN),
    computed,
    failed,
    skipped,
    remaining: Math.max(0, plan.totalDisplaySpace - computed - skipped),
    cancelled: true,
  })

  // ==================== FAMILY 1: Relevant 4pc ====================
  if (plan.prefs.allow4pc) {
    for (const { s, idx } of relevantSets) {
      if (!s.allowed4 || s.rel4SigId === null) continue
      const rt = getRuntime(s.rel4SigId)
      const sP = [0, 1, 2, 3, 4].map((slot) => rt.setPareto[slot]![idx])
      const sB = [0, 1, 2, 3, 4].map((slot) => rt.setBoxes[slot]![idx])
      // 5pc
      addUnitIfPasses(rt, sP, sB)
      // 4+1
      for (let off = 0; off < 5; off++) {
        const otherOk = [0, 1, 2, 3, 4].every((sl) => sl === off || sP[sl] !== null)
        if (!otherOk) continue
        const offP = getOffPiece(rt, off, idx)
        if (!offP) continue
        addUnitIfPasses(
          rt,
          [0, 1, 2, 3, 4].map((sl) => (sl === off ? offP.data : sP[sl])),
          [0, 1, 2, 3, 4].map((sl) => (sl === off ? offP.box : sB[sl]))
        )
      }
    }
    if (units.length > 0 && executeUnits(units.splice(0, units.length))) return cancelOut()
  }

  // ==================== FAMILY 2: Relevant 2+2 ====================
  if (plan.prefs.allow2pc) {
    const byClass = new Map<number, number[]>()
    for (const { s, idx } of relevantSets) {
      if (s.rel2ClassId === 0) continue
      let list = byClass.get(s.rel2ClassId)
      if (!list) {
        list = []
        byClass.set(s.rel2ClassId, list)
      }
      list.push(idx)
    }
    const classIds = [...byClass.keys()].sort((a, b) => a - b)

    const emit2x2SetPair = (rt: SigRuntime, idxA: number, idxB: number) => {
      const aP = [0, 1, 2, 3, 4].map((sl) => rt.setPareto[sl]![idxA])
      const aB = [0, 1, 2, 3, 4].map((sl) => rt.setBoxes[sl]![idxA])
      const bP = [0, 1, 2, 3, 4].map((sl) => rt.setPareto[sl]![idxB])
      const bB = [0, 1, 2, 3, 4].map((sl) => rt.setBoxes[sl]![idxB])

      // 2+2+1 (AABBC)
      for (let off = 0; off < 5; off++) {
        const offP = getOffPiece(rt, off, idxA, idxB)
        if (!offP) continue
        const rem = [0, 1, 2, 3, 4].filter((sl) => sl !== off)
        for (let i = 0; i < 4; i++) {
          for (let j = i + 1; j < 4; j++) {
            const a0 = rem[i]!
            const a1 = rem[j]!
            const slots = [0, 1, 2, 3, 4].map((sl) =>
              sl === off ? offP.data : sl === a0 || sl === a1 ? aP[sl]! : bP[sl]!
            )
            const boxes = [0, 1, 2, 3, 4].map((sl) =>
              sl === off ? offP.box : sl === a0 || sl === a1 ? aB[sl]! : bB[sl]!
            )
            addUnitIfPasses(rt, slots, boxes)
          }
        }
      }
      // 3+2 (AAABB / AABBB)
      for (let i = 0; i < 5; i++) {
        for (let j = i + 1; j < 5; j++) {
          const two = new Set([i, j])
          addUnitIfPasses(
            rt,
            [0, 1, 2, 3, 4].map((sl) => (two.has(sl) ? bP[sl]! : aP[sl]!)),
            [0, 1, 2, 3, 4].map((sl) => (two.has(sl) ? bB[sl]! : aB[sl]!))
          )
          addUnitIfPasses(
            rt,
            [0, 1, 2, 3, 4].map((sl) => (two.has(sl) ? aP[sl]! : bP[sl]!)),
            [0, 1, 2, 3, 4].map((sl) => (two.has(sl) ? aB[sl]! : bB[sl]!))
          )
        }
      }
    }

    const singleSetFilterMode =
      plan.prefs.setFilter2.length === 1 && plan.prefs.setFilter4.length === 0

    for (let ci = 0; ci < classIds.length; ci++) {
      for (let cj = ci; cj < classIds.length; cj++) {
        const c1 = classIds[ci]!
        const c2 = classIds[cj]!
        const sigId = plan.classPairSigIds[`${c1}:${c2}`]
        if (sigId === undefined) continue
        const rt = getRuntime(sigId)
        const list1 = byClass.get(c1)!
        const list2 = byClass.get(c2)!

        // Class-pair relaxed upper bound check
        const D = rt.spec.keys.length
        const u1 = [0, 1, 2, 3, 4].map((sl) => unionBox(list1.map((id) => rt.setBoxes[sl]![id]!), D))
        const u2 = [0, 1, 2, 3, 4].map((sl) => unionBox(list2.map((id) => rt.setBoxes[sl]![id]!), D))
        let classPairPossible = false
        for (let off = 0; off < 5 && !classPairPossible; off++) {
          const rem = [0, 1, 2, 3, 4].filter((sl) => sl !== off)
          for (let i = 0; i < 4 && !classPairPossible; i++) {
            for (let j = i + 1; j < 4; j++) {
              const a0 = rem[i]!
              const a1 = rem[j]!
              const boxes = [0, 1, 2, 3, 4].map((sl) =>
                sl === off ? rt.globalBoxes[sl]! : sl === a0 || sl === a1 ? u1[sl]! : u2[sl]!
              )
              if (checkBoxPasses(rt, boxes)) {
                classPairPossible = true
                break
              }
            }
          }
        }
        for (let i = 0; i < 5 && !classPairPossible; i++) {
          for (let j = i + 1; j < 5; j++) {
            const two = new Set([i, j])
            if (
              checkBoxPasses(rt, [0, 1, 2, 3, 4].map((sl) => (two.has(sl) ? u2[sl]! : u1[sl]!))) ||
              checkBoxPasses(rt, [0, 1, 2, 3, 4].map((sl) => (two.has(sl) ? u1[sl]! : u2[sl]!)))
            ) {
              classPairPossible = true
              break
            }
          }
        }
        if (!classPairPossible) continue

        for (let aIdx = 0; aIdx < list1.length; aIdx++) {
          const idxA = list1[aIdx]!
          const bStart = c1 === c2 ? aIdx + 1 : 0
          for (let bIdx = bStart; bIdx < list2.length; bIdx++) {
            const idxB = list2[bIdx]!
            const aOk = plan.sets[idxA]!.allowed2
            const bOk = plan.sets[idxB]!.allowed2
            const pairOk =
              plan.prefs.setFilter2.length === 0
                ? true
                : singleSetFilterMode
                  ? aOk || bOk
                  : aOk && bOk
            if (!pairOk) continue
            emit2x2SetPair(rt, idxA, idxB)
          }
        }
      }
    }
    if (units.length > 0 && executeUnits(units.splice(0, units.length))) return cancelOut()
  }

  // ==================== FAMILY 3: Single Relevant 2pc + Zero-Bonus Remainder ====================
  const singleSetFilterMode =
    plan.prefs.setFilter2.length === 1 && plan.prefs.setFilter4.length === 0
  const family3Active =
    plan.prefs.allow2pc &&
    (plan.prefs.allowRainbow3 || zero2pcSetIdxs.size > 0)

  if (family3Active) {
    for (const { s, idx: idxA } of relevantSets) {
      if (s.rel2ClassId === 0) continue
      if (!s.allowed2 && !(singleSetFilterMode && !plan.prefs.allowRainbow3)) continue
      if (plan.prefs.allowRainbow3 && !s.allowed2 && !singleSetFilterMode) continue
      if (plan.prefs.setFilter2.length > 1 && !s.allowed2) continue

      const sigId = plan.rel2ClassSigIds[s.rel2ClassId]!
      const rt = getRuntime(sigId)

      // Quick relaxed UB for A (2/3 of A + 3/2 of global)
      let aPossible = false
      for (let i = 0; i < 5 && !aPossible; i++) {
        for (let j = i + 1; j < 5; j++) {
          const two = new Set([i, j])
          if (
            checkBoxPasses(rt, [0, 1, 2, 3, 4].map((sl) => (two.has(sl) ? rt.setBoxes[sl]![idxA] : rt.globalBoxes[sl]!))) ||
            checkBoxPasses(rt, [0, 1, 2, 3, 4].map((sl) => (two.has(sl) ? rt.globalBoxes[sl]! : rt.setBoxes[sl]![idxA])))
          ) {
            aPossible = true
            break
          }
        }
      }
      if (!aPossible) continue

      if (plan.prefs.allowRainbow3 && (plan.prefs.setFilter2.length === 0 || s.allowed2)) {
        // 20 layouts: 2 of A + 3 of All\A, and 3 of A + 2 of All\A.
        // Use exact relaxation [A, offPiece(A)] first: if no build in the relaxation reaches
        // `threshold`, mathematically zero valid builds in [A, nonASlots] can reach `threshold`.
        const otherKeepPerSet = new Set([...rel2Or4SetIdxs].filter((x) => x !== idxA))
        const offA = [0, 1, 2, 3, 4].map((sl) => getOffPiece(rt, sl, idxA))
        let nonASlots: Array<FastSlotData | null> | null = null
        let nonABoxes: Array<BoxRange | null> | null = null
        const ensureNonA = () => {
          if (nonASlots) return
          nonASlots = [0, 1, 2, 3, 4].map((sl) =>
            getFilteredSlotPool(rt, sl, otherKeepPerSet, pureIrrelevantSetIdxs)
          )
          nonABoxes = nonASlots.map((p) => (p ? computeSlotDataBox(p, rt.spec.keys.length) : null))
        }
        const f3Filter = (ids: string[]): boolean => {
          const counts = new Map<number, number>()
          const nameCounts = new Map<string, number>()
          for (const id of ids) {
            const sIdx = idToSetIdx.get(id)!
            counts.set(sIdx, (counts.get(sIdx) ?? 0) + 1)
            const sk = plan.sets[sIdx]!.key
            nameCounts.set(sk, (nameCounts.get(sk) ?? 0) + 1)
          }
          if ((counts.get(idxA) ?? 0) >= 4) return false
          for (const rIdx of otherKeepPerSet) {
            const c = counts.get(rIdx) ?? 0
            if (c >= 4 && plan.sets[rIdx]!.rel4SigId !== null) return false
            if (c >= 2 && plan.sets[rIdx]!.rel2ClassId > 0) return false
          }
          return isComboAllowed(nameCounts, plan.prefs)
        }
        const tryF3Layout = (isA: (sl: number) => boolean) => {
          if (sharedBound) {
            const sb = readSharedSearchBound(sharedBound)
            if (sb > threshold) threshold = sb
          }
          const relSlots = [0, 1, 2, 3, 4].map((sl) => (isA(sl) ? rt.setPareto[sl]![idxA] : offA[sl]?.data ?? null))
          const relBoxes = [0, 1, 2, 3, 4].map((sl) => (isA(sl) ? rt.setBoxes[sl]![idxA] : offA[sl]?.box ?? null))
          if (relSlots.some((x) => !x || x.ids.length === 0)) return false
          if (!checkBoxPasses(rt, relBoxes)) return false
          const probe = solveCartesianFast(rt.kernel, relSlots as FastSlotData[], rt.spec.minimum, effectiveTopN, {
            skipPareto: true,
            initialThreshold: threshold,
            shouldCancel: options.shouldCancel,
          })
          if (probe.cancelled) return true
          let anyBeats = false
          for (const b of probe.builds) {
            if (b.value >= threshold) anyBeats = true
            if (f3Filter(b.ids)) insertBuild([plan.weaponId, ...b.ids], b.value)
          }
          if (!anyBeats) return false
          ensureNonA()
          addUnitIfPasses(
            rt,
            [0, 1, 2, 3, 4].map((sl) => (isA(sl) ? rt.setPareto[sl]![idxA] : nonASlots![sl]!)),
            [0, 1, 2, 3, 4].map((sl) => (isA(sl) ? rt.setBoxes[sl]![idxA] : nonABoxes![sl]!)),
            f3Filter
          )
          return false
        }
        for (let i = 0; i < 5; i++) {
          for (let j = i + 1; j < 5; j++) {
            if (tryF3Layout((sl) => sl === i || sl === j)) return cancelOut()
            if (tryF3Layout((sl) => sl !== i && sl !== j)) return cancelOut()
          }
        }
      } else {
        // Strict 2+2 only: check each allowed zero-2pc set B
        for (const idxB of zero2pcSetIdxs) {
          if (idxB === idxA) continue
          const bOk = plan.sets[idxB]!.allowed2
          const pairOk =
            plan.prefs.setFilter2.length === 0
              ? true
              : singleSetFilterMode
                ? s.allowed2 || bOk
                : s.allowed2 && bOk
          if (!pairOk) continue

          const aP = [0, 1, 2, 3, 4].map((sl) => rt.setPareto[sl]![idxA])
          const aB = [0, 1, 2, 3, 4].map((sl) => rt.setBoxes[sl]![idxA])
          const bP = [0, 1, 2, 3, 4].map((sl) => rt.setPareto[sl]![idxB])
          const bB = [0, 1, 2, 3, 4].map((sl) => rt.setBoxes[sl]![idxB])

          for (let off = 0; off < 5; off++) {
            const offP = getOffPiece(rt, off, idxA, idxB)
            if (!offP) continue
            const rem = [0, 1, 2, 3, 4].filter((sl) => sl !== off)
            for (let i = 0; i < 4; i++) {
              for (let j = i + 1; j < 4; j++) {
                const a0 = rem[i]!
                const a1 = rem[j]!
                addUnitIfPasses(
                  rt,
                  [0, 1, 2, 3, 4].map((sl) => (sl === off ? offP.data : sl === a0 || sl === a1 ? aP[sl]! : bP[sl]!)),
                  [0, 1, 2, 3, 4].map((sl) => (sl === off ? offP.box : sl === a0 || sl === a1 ? aB[sl]! : bB[sl]!))
                )
              }
            }
          }
          for (let i = 0; i < 5; i++) {
            for (let j = i + 1; j < 5; j++) {
              const two = new Set([i, j])
              addUnitIfPasses(
                rt,
                [0, 1, 2, 3, 4].map((sl) => (two.has(sl) ? bP[sl]! : aP[sl]!)),
                [0, 1, 2, 3, 4].map((sl) => (two.has(sl) ? bB[sl]! : aB[sl]!))
              )
              addUnitIfPasses(
                rt,
                [0, 1, 2, 3, 4].map((sl) => (two.has(sl) ? aP[sl]! : bP[sl]!)),
                [0, 1, 2, 3, 4].map((sl) => (two.has(sl) ? aB[sl]! : bB[sl]!))
              )
            }
          }
        }
      }
    }
    if (units.length > 0 && executeUnits(units.splice(0, units.length))) return cancelOut()
  }

  // ==================== FAMILY 4: Zero-Bonus Family ====================
  const zeroAllowed4 =
    plan.prefs.allow4pc && [...zero4pcSetIdxs].some((idx) => plan.sets[idx]!.allowed4)
  const zeroAllowed2 =
    plan.prefs.allow2pc &&
    ([...zero2pcSetIdxs].filter((idx) => plan.sets[idx]!.allowed2).length >= 2 ||
      (plan.prefs.setFilter2.length === 1 &&
        plan.prefs.setFilter4.length === 0 &&
        zero2pcSetIdxs.size >= 2 &&
        [...zero2pcSetIdxs].some((idx) => plan.sets[idx]!.allowed2)) ||
      (plan.prefs.allowRainbow3 && [...zero2pcSetIdxs].some((idx) => plan.sets[idx]!.allowed2)))
  const hasZeroFamily = plan.prefs.allowRainbow5 || zeroAllowed4 || zeroAllowed2

  if (hasZeroFamily) {
    if (sharedBound) {
      const sb = readSharedSearchBound(sharedBound)
      if (sb > threshold) threshold = sb
    }
    const zeroRt = getRuntime(plan.zeroSigId)
    if (checkBoxPasses(zeroRt, zeroRt.globalBoxes)) {
      const probe = solveCartesianFast(zeroRt.kernel, zeroRt.globalPareto, zeroRt.spec.minimum, effectiveTopN, {
        skipPareto: true,
        initialThreshold: threshold,
        shouldCancel: options.shouldCancel,
      })
      if (probe.cancelled) return cancelOut()

      const f4ValidCheck = (ids: string[]): boolean => {
        const counts = new Map<number, number>()
        const nameCounts = new Map<string, number>()
        for (const id of ids) {
          const sIdx = idToSetIdx.get(id)!
          counts.set(sIdx, (counts.get(sIdx) ?? 0) + 1)
          const sk = plan.sets[sIdx]!.key
          nameCounts.set(sk, (nameCounts.get(sk) ?? 0) + 1)
        }
        for (const rIdx of rel2Or4SetIdxs) {
          const c = counts.get(rIdx) ?? 0
          if (c >= 4 && plan.sets[rIdx]!.rel4SigId !== null) return false
          if (c >= 2 && plan.sets[rIdx]!.rel2ClassId > 0) return false
        }
        return isComboAllowed(nameCounts, plan.prefs)
      }
      let probeBeats = false
      for (const b of probe.builds) {
        if (b.value >= threshold) probeBeats = true
        if (f4ValidCheck(b.ids)) insertBuild([plan.weaponId, ...b.ids], b.value)
      }
      if (probeBeats) {
        const allOpen =
          plan.prefs.allow4pc &&
          plan.prefs.allow2pc &&
          plan.prefs.allowRainbow3 &&
          plan.prefs.allowRainbow5 &&
          plan.prefs.setFilter4.length === 0 &&
          plan.prefs.setFilter2.length === 0

        if (allOpen) {
          const f4Slots = [0, 1, 2, 3, 4].map((sl) =>
            getFilteredSlotPool(zeroRt, sl, rel2Or4SetIdxs, pureIrrelevantSetIdxs)!
          )
          const f4Boxes = f4Slots.map((p) => computeSlotDataBox(p, zeroRt.spec.keys.length))
          const f4Filter = (ids: string[]): boolean => {
            const counts = new Map<number, number>()
            for (const id of ids) {
              const sIdx = idToSetIdx.get(id)!
              counts.set(sIdx, (counts.get(sIdx) ?? 0) + 1)
            }
            for (const rIdx of rel2Or4SetIdxs) {
              const c = counts.get(rIdx) ?? 0
              if (c >= 4 && plan.sets[rIdx]!.rel4SigId !== null) return false
              if (c >= 2 && plan.sets[rIdx]!.rel2ClassId > 0) return false
            }
            return true
          }
          addUnitIfPasses(zeroRt, f4Slots, f4Boxes, f4Filter)
        } else {
          if (zeroAllowed4) {
            for (const idx of zero4pcSetIdxs) {
              if (!plan.sets[idx]!.allowed4) continue
              const sP = [0, 1, 2, 3, 4].map((sl) => zeroRt.setPareto[sl]![idx])
              const sB = [0, 1, 2, 3, 4].map((sl) => zeroRt.setBoxes[sl]![idx])
              addUnitIfPasses(zeroRt, sP, sB)
              for (let off = 0; off < 5; off++) {
                const offP = getOffPiece(zeroRt, off, idx)
                if (!offP) continue
                addUnitIfPasses(
                  zeroRt,
                  [0, 1, 2, 3, 4].map((sl) => (sl === off ? offP.data : sP[sl])),
                  [0, 1, 2, 3, 4].map((sl) => (sl === off ? offP.box : sB[sl]))
                )
              }
            }
          }
          if (plan.prefs.allow2pc) {
            const z2List = [...zero2pcSetIdxs]
            if (plan.prefs.allowRainbow3) {
              for (const idxA of z2List) {
                if (plan.prefs.setFilter2.length > 0 && !plan.sets[idxA]!.allowed2) continue
                const otherSets = new Set([...Array(numSets).keys()].filter((x) => x !== idxA))
                const nonASlots = [0, 1, 2, 3, 4].map((sl) =>
                  getFilteredSlotPool(zeroRt, sl, otherSets, new Set())
                )
                const nonABoxes = nonASlots.map((p) =>
                  p ? computeSlotDataBox(p, zeroRt.spec.keys.length) : null
                )
                const irr3Filter = (ids: string[]): boolean => {
                  const counts = new Map<number, number>()
                  const nameCounts = new Map<string, number>()
                  for (const id of ids) {
                    const sIdx = idToSetIdx.get(id)!
                    counts.set(sIdx, (counts.get(sIdx) ?? 0) + 1)
                    const sk = plan.sets[sIdx]!.key
                    nameCounts.set(sk, (nameCounts.get(sk) ?? 0) + 1)
                  }
                  for (const rIdx of rel2Or4SetIdxs) {
                    const c = counts.get(rIdx) ?? 0
                    if (c >= 4 && plan.sets[rIdx]!.rel4SigId !== null) return false
                    if (c >= 2 && plan.sets[rIdx]!.rel2ClassId > 0) return false
                  }
                  return isComboAllowed(nameCounts, plan.prefs)
                }
                for (let i = 0; i < 5; i++) {
                  for (let j = i + 1; j < 5; j++) {
                    const two = new Set([i, j])
                    addUnitIfPasses(
                      zeroRt,
                      [0, 1, 2, 3, 4].map((sl) => (two.has(sl) ? zeroRt.setPareto[sl]![idxA] : nonASlots[sl]!)),
                      [0, 1, 2, 3, 4].map((sl) => (two.has(sl) ? zeroRt.setBoxes[sl]![idxA] : nonABoxes[sl]!)),
                      irr3Filter
                    )
                    addUnitIfPasses(
                      zeroRt,
                      [0, 1, 2, 3, 4].map((sl) => (two.has(sl) ? nonASlots[sl]! : zeroRt.setPareto[sl]![idxA])),
                      [0, 1, 2, 3, 4].map((sl) => (two.has(sl) ? nonABoxes[sl]! : zeroRt.setBoxes[sl]![idxA])),
                      irr3Filter
                    )
                  }
                }
              }
            } else {
              for (let i = 0; i < z2List.length; i++) {
                for (let j = i + 1; j < z2List.length; j++) {
                  const idxA = z2List[i]!
                  const idxB = z2List[j]!
                  const aOk = plan.sets[idxA]!.allowed2
                  const bOk = plan.sets[idxB]!.allowed2
                  const pairOk =
                    plan.prefs.setFilter2.length === 0
                      ? true
                      : singleSetFilterMode
                        ? aOk || bOk
                        : aOk && bOk
                  if (!pairOk) continue
                  const aP = [0, 1, 2, 3, 4].map((sl) => zeroRt.setPareto[sl]![idxA])
                  const aB = [0, 1, 2, 3, 4].map((sl) => zeroRt.setBoxes[sl]![idxA])
                  const bP = [0, 1, 2, 3, 4].map((sl) => zeroRt.setPareto[sl]![idxB])
                  const bB = [0, 1, 2, 3, 4].map((sl) => zeroRt.setBoxes[sl]![idxB])
                  for (let off = 0; off < 5; off++) {
                    const offP = getOffPiece(zeroRt, off, idxA, idxB)
                    if (!offP) continue
                    const rem = [0, 1, 2, 3, 4].filter((sl) => sl !== off)
                    for (let x = 0; x < 4; x++) {
                      for (let y = x + 1; y < 4; y++) {
                        const a0 = rem[x]!
                        const a1 = rem[y]!
                        addUnitIfPasses(
                          zeroRt,
                          [0, 1, 2, 3, 4].map((sl) => (sl === off ? offP.data : sl === a0 || sl === a1 ? aP[sl]! : bP[sl]!)),
                          [0, 1, 2, 3, 4].map((sl) => (sl === off ? offP.box : sl === a0 || sl === a1 ? aB[sl]! : bB[sl]!))
                        )
                      }
                    }
                  }
                  for (let x = 0; x < 5; x++) {
                    for (let y = x + 1; y < 5; y++) {
                      const two = new Set([x, y])
                      addUnitIfPasses(
                        zeroRt,
                        [0, 1, 2, 3, 4].map((sl) => (two.has(sl) ? bP[sl]! : aP[sl]!)),
                        [0, 1, 2, 3, 4].map((sl) => (two.has(sl) ? bB[sl]! : aB[sl]!))
                      )
                      addUnitIfPasses(
                        zeroRt,
                        [0, 1, 2, 3, 4].map((sl) => (two.has(sl) ? aP[sl]! : bP[sl]!)),
                        [0, 1, 2, 3, 4].map((sl) => (two.has(sl) ? aB[sl]! : bB[sl]!))
                      )
                    }
                  }
                }
              }
            }
          }
          if (plan.prefs.allowRainbow5) {
            const allSetIdx = new Set([...Array(numSets).keys()])
            const r5Slots = [0, 1, 2, 3, 4].map((sl) =>
              getFilteredSlotPool(zeroRt, sl, allSetIdx, new Set())!
            )
            const r5Boxes = r5Slots.map((p) => computeSlotDataBox(p, zeroRt.spec.keys.length))
            const r5Filter = (ids: string[]): boolean => {
              const seen = new Set<number>()
              for (const id of ids) {
                const sIdx = idToSetIdx.get(id)!
                if (seen.has(sIdx)) return false
                seen.add(sIdx)
              }
              return true
            }
            addUnitIfPasses(zeroRt, r5Slots, r5Boxes, r5Filter)
          }
        }

        if (units.length > 0 && executeUnits(units.splice(0, units.length))) return cancelOut()
      }
    }
  }

  return {
    builds: sortedBest.slice(0, effectiveTopN),
    computed,
    failed,
    skipped: options.shard && options.shard.count > 1 ? skipped : Math.max(skipped, plan.totalDisplaySpace - computed),
    remaining: 0,
    cancelled: false,
  }
}
