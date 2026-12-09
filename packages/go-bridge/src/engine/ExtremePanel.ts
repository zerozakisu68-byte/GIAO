import { coalesceExtremeCandidates } from './ExtremeCoalesce'
import { findExtremeSeed } from './ExtremeSeed'
import { foldExtremeChannels } from './ExtremeChannels'
import { solveExtremeCartesian } from './ExtremeBranchSearch'
import { getMainStatDisplayValue } from '@genshin-optimizer/gi/util'
import { allArtifactSlotKeys, allSubstatKeys, artSlotMainKeys, type ArtifactSetKey, type ArtifactSlotKey, type MainStatKey, type SubstatKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import { createArtifactStatEvaluator, evaluateCharacterBuild, getGameNames, getOptimizationStatDependencies, optimizeArtifactsSync, resolveArtifactSetPrefs, type EvaluatedStats, type LiveTeamSnapshotRequest, type OptimizeArtifactsRequest } from './OptimizerAdapter'
import { publishSharedSearchBound, readSharedSearchBound } from './SharedSearchBound'

export interface ExtremePanelRequest {
  live: LiveTeamSnapshotRequest
  optimization: OptimizeArtifactsRequest
  setScope: 'equipped' | 'filters'
}
export interface ExtremePanelProgress {
  phase: 'prepare' | 'generate' | 'seed' | 'prune' | 'search' | 'verify'
  done: number; total: number; candidates: number
  elapsedMs?: number; slot?: ArtifactSlotKey
  computed?: number; skipped?: number; remaining?: number; searchTotal?: number; bestValue?: number
}
export interface ExtremePanelResponse {
  originalValue: number
  value: number
  stats: EvaluatedStats
  artifacts: ICachedArtifact[]
  candidates: number
  patterns: number
  elapsedMs: number
  computed?: number
  skipped?: number
}

const maximumRolls = Object.fromEntries(allSubstatKeys.map(key => [key, Math.max(...allStats.art.sub[5][key]) * (key.endsWith('_') ? 100 : 1)])) as Record<SubstatKey, number>
export function maximumSubstatRoll(key: SubstatKey): number { return maximumRolls[key] }

/** All nine rolls are accounted for. Irrelevant values are equivalent only after
 * dependencies from the objective AND every constraint have been collected. */
export function generateExtremeArtifacts(slot: ArtifactSlotKey, main: MainStatKey, set: ArtifactSetKey,
  relevant: ReadonlySet<string>, check: () => void = () => {}): ICachedArtifact[] {
  const allowed = allSubstatKeys.filter(k => k !== main)
  const keys = [...allowed.filter(k => relevant.has(k)), ...allowed.filter(k => !relevant.has(k)).slice(0, 4)]
  const out: ICachedArtifact[] = [], seen = new Set<string>()
  let ticks = 0
  for (let a = 0; a < keys.length; a++) for (let b = a + 1; b < keys.length; b++)
    for (let c = b + 1; c < keys.length; c++) for (let d = c + 1; d < keys.length; d++) {
      const selected = [keys[a]!, keys[b]!, keys[c]!, keys[d]!]
      for (let x = 0; x <= 5; x++) for (let y = 0; y <= 5 - x; y++) for (let z = 0; z <= 5 - x - y; z++) {
        if (++ticks % 256 === 0) check()
        const counts = [1 + x, 1 + y, 1 + z, 6 - x - y - z]
        const signature = selected.flatMap((k, i) => relevant.has(k) ? [`${k}:${counts[i]}`] : []).sort().join('|')
        if (seen.has(signature)) continue
        seen.add(signature)
        out.push({ id: `extreme:${slot}:${main}:${out.length}`, setKey: set, slotKey: slot, rarity: 5, level: 20,
          mainStatKey: main, mainStatVal: getMainStatDisplayValue(main, 5, 20), location: '', lock: false, unactivatedSubstats: [],
          substats: selected.map((key, i) => ({ key, value: maximumSubstatRoll(key) * counts[i]!, accurateValue: maximumSubstatRoll(key) * counts[i]!, rolls: Array(counts[i]).fill(maximumSubstatRoll(key)), efficiency: 1 })) })
      }
    }
  return out
}

export function getExtremeSetPatterns(req: ExtremePanelRequest): ArtifactSetKey[][] {
  const catalog = getGameNames().artifactSets
  const sets = Object.keys(catalog).filter(k => (catalog[k]!.maxRarity ?? Math.max(...(catalog[k]!.rarities ?? [5]))) === 5) as ArtifactSetKey[]
  if (req.setScope === 'equipped') {
    const pattern = allArtifactSlotKeys.map(slot => req.live.artifacts.find(a => a.slotKey === slot)?.setKey)
    if (pattern.some(k => !k)) throw new Error('当前套装模式需要五件已装备圣遗物；也可切换为当前筛选套装。')
    if (pattern.some(k => !sets.includes(k!))) throw new Error('极限面板使用五星圣遗物，请选择五星套装。')
    return [pattern as ArtifactSetKey[]]
  }
  const p = resolveArtifactSetPrefs(req.optimization)
  const four = p.setFilter4.length ? p.setFilter4 : sets
  const two = p.setFilter2.length ? p.setFilter2 : sets
  if ([...four, ...two].some(k => !sets.includes(k))) throw new Error('极限面板使用五星圣遗物，请在筛选中选择五星套装。')
  const out: ArtifactSetKey[][] = []
  if (p.allow4pc) for (const k of four) out.push([k, k, k, k, k])
  if (p.allow2pc) for (let i = 0; i < sets.length; i++) for (let j = i + 1; j < sets.length; j++) {
    const a = sets[i]!, b = sets[j]!
    const ok = !p.setFilter2.length || (p.setFilter2.length === 1 && !p.setFilter4.length ? two.includes(a) || two.includes(b) : two.includes(a) && two.includes(b))
    if (ok) out.push([a, a, b, b, b])
  }
  if (p.allow2pc && p.allowRainbow3) for (const a of two) out.push([a, a, ...sets.filter(k => k !== a).slice(0, 3)])
  if (p.allowRainbow5) out.push(sets.slice(0, 5))
  return out
}

export class NoExtremeBuildError extends Error {
  constructor(readonly metrics: Pick<ExtremePanelResponse, 'candidates' | 'patterns' | 'elapsedMs' | 'computed' | 'skipped'>) {
    super('当前主词条或属性限制下没有合法极限配装，请放宽限制。')
  }
}

export function simulateExtremePanel(req: ExtremePanelRequest, callbacks: {
  shouldCancel?: () => boolean
  onProgress?: (p: ExtremePanelProgress) => void
  /** Reference mode for exact-regression and performance comparisons. */
  warmStart?: boolean
  /** Internal complete partition; the coordinator must retain every pattern. */
  patterns?: ArtifactSetKey[][]
  initialLowerBound?: number
  initialBest?: Pick<ExtremePanelResponse, 'value' | 'stats' | 'artifacts'>
  /** Cross-worker best-so-far floor; publish-only, never raises above a feasible score. */
  sharedBound?: SharedArrayBuffer
  onPatternComplete?: (index: number, bestValue: number | undefined) => void
} = {}): ExtremePanelResponse {
  const started = Date.now()
  const check = () => { if (callbacks.shouldCancel?.()) throw new Error('极限面板模拟已取消') }
  check()
  const live = { ...req.live, critMode: req.live.critMode ?? req.optimization.critMode ?? 'avg' as const }
  const patterns = callbacks.patterns ?? getExtremeSetPatterns(req)
  callbacks.onProgress?.({ phase: 'prepare', done: 0, total: patterns.length, candidates: 0, elapsedMs: Date.now() - started })
  const original = evaluateCharacterBuild(live)
  if (!patterns.length) throw new Error('当前套装限制下没有可模拟的五星套装。')
  let best: { value: number; stats: EvaluatedStats; artifacts: ICachedArtifact[] } | undefined = callbacks.initialBest
  let candidates = 0
  let totalComputed = 0
  let totalSkipped = 0
  let cachedCount = 0
  const cache = new Map<string, ICachedArtifact[]>()
  const cacheLimit = 60000
  for (let index = 0; index < patterns.length; index++) {
    check()
    let phase: ExtremePanelProgress['phase'] = 'prepare'
    let counters: Pick<ExtremePanelProgress, 'computed' | 'skipped' | 'remaining' | 'searchTotal'> = {}
    let bestValue = best?.value
    const emit = (next: ExtremePanelProgress['phase'], extra: Partial<ExtremePanelProgress> = {}) => {
      phase = next
      callbacks.onProgress?.({ phase: next, done: index, total: patterns.length, candidates, elapsedMs: Date.now() - started, ...counters, bestValue, ...extra })
    }
    emit('prepare')
    const pattern = patterns[index]!
    const templates = allArtifactSlotKeys.map((slot, i) => ({ id: `template:${slot}`, setKey: pattern[i]!, slotKey: slot, rarity: 5, level: 20,
      mainStatKey: artSlotMainKeys[slot][0]!, mainStatVal: 0, location: '', lock: false, substats: [], unactivatedSubstats: [] }) as ICachedArtifact)
    const opt = { ...req.optimization, ...live, weapon: { ...live.weapon, id: 'extreme:weapon' }, allArtifacts: [] as ICachedArtifact[],
      topN: 1, maxPerSlot: 0, minLevel: 20, minRarity: 5, excludeArtifactIds: [], excludeCharKeys: [], excludeLocked: false,
      excludeEquippedByOthers: false, excludeTeammateArtifacts: false,
      setFilter2: [], setFilter4: [], allow2pc: true, allow4pc: true, allowRainbow3: true, allowRainbow5: true }
    const relevant = getOptimizationStatDependencies(opt, templates)
    const dependencyKey = [...relevant].sort().join(',')
    const artifacts: ICachedArtifact[] = []
    for (let i = 0; i < allArtifactSlotKeys.length; i++) {
      const slot = allArtifactSlotKeys[i]!, filters = req.optimization.mainStatFilters?.[slot]
      const mains = artSlotMainKeys[slot].filter(k => (!filters?.length || filters.includes(k)))
      for (const main of mains) {
        check()
        const key = `${slot}:${main}:${dependencyKey}`
        let generated = cache.get(key)
        if (!generated) {
          generated = generateExtremeArtifacts(slot, main, pattern[i]!, relevant, check)
          if (generated.length <= cacheLimit) {
            while (cachedCount + generated.length > cacheLimit && cache.size) {
              const oldest = cache.keys().next().value!
              cachedCount -= cache.get(oldest)!.length; cache.delete(oldest)
            }
            cache.set(key, generated); cachedCount += generated.length
          }
        }
        for (const art of generated) artifacts.push(art.setKey === pattern[i] ? art : { ...art, setKey: pattern[i]! })
        emit('generate', { slot, candidates: candidates + artifacts.length })
      }
    }
    candidates += artifacts.length
    const sharedFloor = callbacks.sharedBound ? readSharedSearchBound(callbacks.sharedBound) : Number.NEGATIVE_INFINITY
    const localFloor = best?.value ?? callbacks.initialLowerBound
    const floors = [localFloor, Number.isFinite(sharedFloor) ? sharedFloor : undefined].filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v),
    )
    const objectiveLowerBound = floors.length ? Math.max(...floors) : undefined
    const response = optimizeArtifactsSync({ ...opt, allArtifacts: artifacts }, {
      shouldCancel: callbacks.shouldCancel,
      searchOptions: {
        coalesceCandidates: callbacks.warmStart === false ? undefined : input => coalesceExtremeCandidates(input, check),
        foldChannels: callbacks.warmStart === false ? undefined : input => foldExtremeChannels(input, check),
        solveCartesian: callbacks.warmStart === false ? undefined : solveExtremeCartesian,
        objectiveLowerBound: callbacks.warmStart === false ? undefined : objectiveLowerBound,
        warmStart: callbacks.warmStart === false ? undefined : input => findExtremeSeed(input, check),
        onStage: next => { check(); emit(next) },
      },
      onBest: build => {
        if (bestValue === undefined || build.value > bestValue) {
          bestValue = build.value
          if (callbacks.sharedBound) publishSharedSearchBound(callbacks.sharedBound, build.value)
          emit(phase)
        }
      },
      onProgress: progress => {
        check()
        counters = { computed: progress.computed, skipped: progress.skipped, remaining: progress.remaining, searchTotal: progress.total }
        emit('search')
      },
    })
    totalComputed += response.progress.computed
    totalSkipped += response.progress.skipped
    check()
    emit('verify')
    const entry = response.builds[0]
    if (entry && (!best || entry.targetValue > best.value)) {
      const byId = new Map(artifacts.map(a => [a.id, a]))
      const selected = allArtifactSlotKeys.map(slot => byId.get(entry.artifactIds[slot])!)
      const actual = evaluateCharacterBuild({ ...live, artifacts: selected })
      const compiled = createArtifactStatEvaluator({ ...live, artifacts: templates }).score(selected)
      if (![actual.targetValue,entry.targetValue,compiled].every(Number.isFinite) || Math.abs(actual.targetValue - entry.targetValue) > Math.max(1e-5, Math.abs(actual.targetValue) * 1e-7) || Math.abs(actual.targetValue - compiled) > Math.max(1e-5, Math.abs(actual.targetValue) * 1e-7)) throw new Error('极限面板结果与完整引擎不一致，请检查当前条件。')
      best = { value: actual.targetValue, stats: actual.stats, artifacts: selected }
      if (callbacks.sharedBound) publishSharedSearchBound(callbacks.sharedBound, best.value)
    }
    emit('verify', { done: index + 1, bestValue: best?.value })
    callbacks.onPatternComplete?.(index, best?.value)
  }
  if (!best) throw new NoExtremeBuildError({ candidates, patterns: patterns.length, elapsedMs: Date.now() - started, computed: totalComputed, skipped: totalSkipped })
  return { ...best, originalValue: original.targetValue, candidates, patterns: patterns.length, elapsedMs: Date.now() - started, computed: totalComputed, skipped: totalSkipped }
}
