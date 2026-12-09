import { evaluateCharacterBuild, optimizeArtifactsSync, getGameNames, createOptimizePreparationCache,
  prepareOptimizeShardPlan, runOptimizeWorksChunk, finalizeOptimizeBuilds, compareRawBuilds, type OptimizeShardPlan, type OptimizeArtifactsRequest, type OptimizeRawBuild } from './OptimizerAdapter'
import { createParametricPrepCache, type ParametricPrepCache } from './ParametricPrep'
import { investmentCharacters, investmentContext, investmentScenarios, validateBudgetReplacements, validateInvestmentReplacement, type InvestmentRequest, type InvestmentResponse, type InvestmentScenario, type InvestmentRow } from './InvestmentScenarios'
import { rememberExactSearch } from './ExactSearchCache'
import type { OptimizeSearchInput, OptimizeSearchResult } from './OptimizeSearch'
export * from './InvestmentScenarios'

export function compareInvestments(req: InvestmentRequest, callbacks: {
  shouldCancel?: () => boolean
  onProgress?: (response: InvestmentResponse) => void
  /** Reference path for exactness checks and benchmarking. */
  reuseSearches?: boolean
} = {}): InvestmentResponse {
  validateRequest(req)
  const names = getGameNames()
  const scenarios = investmentScenarios(req, names)
  const response: InvestmentResponse = { baseline: null, rows: [], cancelled: false, total: scenarios.length + 1 }
  const metrics = { searches: 0, reusedSearches: 0, inventoryReuses: 0 }
  response.metrics = metrics
  const preparation = createOptimizePreparationCache()
  const solvedSearches = new Map<string, ReturnType<typeof runOptimizeWorksChunk>>()
  const solve = (request: OptimizeArtifactsRequest) => {
    if (callbacks.reuseSearches === false) {
      metrics.searches++
      return optimizeArtifactsSync(request, { shouldCancel: callbacks.shouldCancel })
    }
    const plan = prepareOptimizeShardPlan(request, preparation, {
      skipBaseline: true,
      skipLegacyPruneWhenFast: true,
      normalizePositiveScalar: true,
    })
    metrics.inventoryReuses = preparation.hits
    if (plan.emptyResponse) return plan.emptyResponse
    // Compare the entire detached problem, including every constraint, candidate,
    // and work ordering. Never group by sampled damage or constellation labels.
    const key = plan.equivalenceKey ?? searchKey(plan)
    let chunk = solvedSearches.get(key)
    if (chunk) metrics.reusedSearches++
    else {
      metrics.searches++
      chunk = runOptimizeWorksChunk({ ...plan.pruned, works: plan.works, fastPlan: plan.fastPlan, topN: 1 }, { shouldCancel: callbacks.shouldCancel })
      if (!chunk.cancelled) {
        rememberExactSearch(solvedSearches, key, chunk, 8_000_000, 4096)
      }
    }
    const progress = { computed: chunk.computed, failed: chunk.failed, skipped: plan.initialSkipped + chunk.skipped, remaining: chunk.remaining, total: plan.totalUnpruned }
    // Stats and baseline may differ even when the search is equivalent.
    return finalizeOptimizeBuilds(request, plan, chunk.builds, progress, chunk.cancelled)
  }
  const baseline: InvestmentScenario = { id: 'baseline', constellations: investmentCharacters(req).map(c => c.constellation), weapons: investmentCharacters(req).map(() => false), cost: 0 }
  for (const scenario of [baseline, ...scenarios]) {
    if (callbacks.shouldCancel?.()) { response.cancelled = true; break }
    const live = investmentContext(req, scenario)
    let row: InvestmentRow
    if (req.mode === 'quick' || req.mode === 'replace') {
      const evaluated = evaluateCharacterBuild(live)
      row = { ...scenario, value: evaluated.targetValue, stats: evaluated.stats }
    } else {
      const { artifacts: _artifacts, includeSubstatPriority: _priority, probeConditionals: _probes, ...context } = live
      const result = solve({ ...req.optimization, ...context, weapon: { ...live.weapon, id: req.optimization.weapon.id }, topN: 1 })
      if (result.cancelled || callbacks.shouldCancel?.()) { response.cancelled = true; break }
      const build = result.builds[0]
      row = { ...scenario, value: build?.targetValue ?? null, build, stats: build?.stats }
    }
    if (scenario.id === 'baseline') response.baseline = row
    else response.rows.push(row)
    callbacks.onProgress?.(response)
  }
  response.rows.sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity) || a.cost - b.cost)
  return response
}

function searchKey(plan: OptimizeShardPlan): string {
  return JSON.stringify([plan.pruned, plan.works, plan.topN], (_key, value) =>
    typeof value === 'number' && !Number.isFinite(value) ? { nonFiniteNumber: String(value) } : value)
}

/** Prepare and finalize in the coordinator; only detached numeric searches run in parallel. */
export async function compareInvestmentsAsync(req: InvestmentRequest, callbacks: {
  solve: (input: OptimizeSearchInput) => Promise<OptimizeSearchResult>
  concurrency?: number
  shouldCancel?: () => boolean
  onProgress?: (response: InvestmentResponse) => void
  /**
   * When set, every row keeps its exact value but only the leading rows of each view (all, original
   * team, each replacement route) get `build` and `stats`, filled in when the run ends.
   */
  statsForTopRows?: number
}): Promise<InvestmentResponse> {
  if (req.mode === 'quick' || req.mode === 'replace') return compareInvestments(req, callbacks)
  validateRequest(req)
  const scenarios = investmentScenarios(req, getGameNames())
  const baseline: InvestmentScenario = { id: 'baseline', constellations: investmentCharacters(req).map(c => c.constellation), weapons: investmentCharacters(req).map(() => false), cost: 0 }
  const metrics = { searches: 0, reusedSearches: 0, inventoryReuses: 0 }
  const response: InvestmentResponse = { baseline: null, rows: [], total: scenarios.length + 1, cancelled: false, metrics }
  const preparation = createOptimizePreparationCache()
  const parametric = createParametricPrepCache()
  const leaders = callbacks.statsForTopRows ? createLeaderBoards(callbacks.statsForTopRows) : undefined
  const completed = new Map<string, OptimizeSearchResult>()
  const pending = new Map<string, Promise<OptimizeSearchResult>>()
  const rows: (InvestmentRow | undefined)[] = new Array(scenarios.length)
  const report = () => callbacks.onProgress?.({ ...response, rows: [...response.rows], metrics: { ...metrics } })
  let stopped = false
  const cancelled = () => stopped || !!callbacks.shouldCancel?.()
  async function evaluate(scenario: InvestmentScenario, fullStats = false): Promise<InvestmentRow | undefined> {
    if (cancelled()) return
    const live = investmentContext(req, scenario)
    const { artifacts: _artifacts, includeSubstatPriority: _priority, probeConditionals: _probes, ...context } = live
    const request = { ...req.optimization, ...context, weapon: { ...live.weapon, id: req.optimization.weapon.id }, topN: 1 }
    const plan = prepareOptimizeShardPlan(request, preparation, {
      skipBaseline: true,
      skipLegacyPruneWhenFast: true,
      normalizePositiveScalar: true,
      parametric,
    })
    metrics.inventoryReuses = preparation.hits
    let result = plan.emptyResponse
    if (!result) {
      const key = plan.equivalenceKey ?? searchKey(plan)
      let chunk = completed.get(key)
      if (chunk) metrics.reusedSearches++
      else {
        let task = pending.get(key)
        if (task) metrics.reusedSearches++
        else {
          metrics.searches++
          task = Promise.resolve().then(() => callbacks.solve({ ...plan.pruned, works: plan.works, fastPlan: plan.fastPlan, topN: 1 }))
          pending.set(key, task)
        }
        try {
          chunk = await task
          if (!chunk.cancelled && !cancelled()) rememberExactSearch(completed, key, chunk, 8_000_000, 4096)
        } finally { if (pending.get(key) === task) pending.delete(key) }
      }
      if (chunk.cancelled) stopped = true
      if (cancelled()) return
      const progress = {
        computed: chunk.computed, failed: chunk.failed, skipped: plan.initialSkipped + chunk.skipped,
        remaining: chunk.remaining, total: plan.totalUnpruned,
      }
      const builds = chunk.builds
      // Exact value now; the full stats evaluation only for rows that can still be displayed.
      const top = leaders && !fullStats && plan.exactValue ? topRawBuild(builds) : undefined
      const value = top ? plan.exactValue!(top.ids) : Number.NaN
      if (top && Number.isFinite(value)) {
        const row: InvestmentRow = { ...scenario, value }
        leaders!.offer(row, () => {
          const build = finalizeOptimizeBuilds(request, plan, builds, progress, false).builds[0]
          row.value = build?.targetValue ?? null
          row.build = build
          row.stats = build?.stats
        })
        return row
      }
      result = finalizeOptimizeBuilds(request, plan, builds, progress, false)
    }
    if (cancelled()) return
    const build = result.builds[0]
    return { ...scenario, value: build?.targetValue ?? null, build, stats: build?.stats }
  }
  response.baseline = await evaluate(baseline, true) ?? null
  if (response.baseline) report()
  let next = 0, failed = false
  const concurrency = Math.max(1, Math.min(8, Math.floor(callbacks.concurrency || 1)))
  // A bounded pipeline also bounds the number of prepared graphs held in memory.
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (!failed && !cancelled()) {
      const index = next++
      if (index >= scenarios.length) break
      try {
        const row = await evaluate(scenarios[index]!)
        if (!row || failed || cancelled()) break
        rows[index] = row
        response.rows.push(row)
        report()
      } catch (error) { failed = true; throw error }
    }
  }))
  leaders?.hydrate()
  // Scenario order, so the stable sort breaks ties exactly as the serial path does.
  response.rows = rows.filter((r): r is InvestmentRow => !!r)
  response.cancelled = cancelled() || !response.baseline || response.rows.length < scenarios.length
  response.rows.sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity) || a.cost - b.cost)
  return response
}

/**
 * A search result; `floor` (search-value units) is set when the search only had to settle builds
 * at or above it. A top build at or above `floor` is then still the exact optimum; otherwise the
 * result only proves that the optimum lies below `floor`.
 */
type ShardSearch = ReturnType<typeof runOptimizeWorksChunk> & { floor?: number }

/** Worker-side state for sharded investment runs: every cache a scenario shard reuses. */
export interface InvestmentShardState {
  req: InvestmentRequest
  scenarios: InvestmentScenario[]
  baseline: InvestmentScenario
  preparation: ReturnType<typeof createOptimizePreparationCache>
  parametric: ParametricPrepCache
  searches: Map<string, ShardSearch>
  /** Values this thread has produced, best first, per leader view (see investmentLeaderViews). */
  localLeaders: Map<string, number[]>
}

/**
 * `row` carries a fully evaluated row; otherwise `value` is exact and `ids` names the top build.
 * `pruned` rows were proven to fall below every leader view they belong to and carry no value.
 */
export interface InvestmentShardItem { index: number; value: number | null; ids?: string[]; row?: InvestmentRow; pruned?: true }
export interface InvestmentShardResult {
  items: InvestmentShardItem[]
  searches: number
  reusedSearches: number
  inventoryReuses: number
  cancelled: boolean
}

/**
 * Leader pruning for budget runs whose views only show their leading rows. `bars[view]` is a lower
 * bound on the value of the `size`-th row the view will finally show (absent: the view is not
 * full yet). A scenario below the bar of every view it belongs to can never be shown.
 */
export interface InvestmentLeaderPruning { size: number; bars: Record<string, number> }

/** The views of the investment UI a row can appear in: all rows, the original team, each route. */
export function investmentLeaderViews(row: Pick<InvestmentScenario, 'replacedSlot' | 'replacementIndex' | 'teamSelections'>): string[] {
  const out = ['all']
  if (row.replacedSlot === undefined && !row.teamSelections?.length) out.push('orig')
  const routes = new Set<number>(row.teamSelections?.map(s => s.replacementIndex) ?? [])
  if (row.replacementIndex !== undefined) routes.add(row.replacementIndex)
  for (const r of routes) out.push(`route:${r}`)
  return out
}

/** Relative and absolute slack keeping bars conservative against rounding between value paths. */
const pruneSlack = (v: number) => Math.max(1e-7, Math.abs(v) * 1e-9)

/**
 * `enumerate: false` leaves `scenarios` empty for threads that receive their scenarios with each
 * shard (see runInvestmentShard's `scenarios`): a large run's list is ~1 KB per scenario.
 */
export function createInvestmentShardState(req: InvestmentRequest, options: { enumerate?: boolean } = {}): InvestmentShardState {
  validateRequest(req)
  return {
    req,
    scenarios: options.enumerate === false ? [] : investmentScenarios(req, getGameNames()),
    baseline: baselineScenario(req),
    preparation: createOptimizePreparationCache(),
    parametric: createParametricPrepCache(),
    searches: new Map(),
    localLeaders: new Map(),
  }
}

/**
 * Drop every reusable cache of a shard thread. The parametric caches share interned node ids, so
 * they are only ever cleared together. Eviction only repeats work; values and builds are unchanged.
 */
export function resetInvestmentShardCaches(state: InvestmentShardState): void {
  state.preparation = createOptimizePreparationCache()
  state.parametric = createParametricPrepCache()
  state.searches = new Map()
}

function baselineScenario(req: InvestmentRequest): InvestmentScenario {
  const chars = investmentCharacters(req)
  return { id: 'baseline', constellations: chars.map(c => c.constellation), weapons: chars.map(() => false), cost: 0 }
}

function prepareScenario(state: InvestmentShardState, scenario: InvestmentScenario) {
  const live = investmentContext(state.req, scenario)
  const { artifacts: _artifacts, includeSubstatPriority: _priority, probeConditionals: _probes, ...context } = live
  const request: OptimizeArtifactsRequest = { ...state.req.optimization, ...context, weapon: { ...live.weapon, id: state.req.optimization.weapon.id }, topN: 1 }
  const plan = prepareOptimizeShardPlan(request, state.preparation, {
    skipBaseline: true,
    skipLegacyPruneWhenFast: true,
    normalizePositiveScalar: true,
    parametric: state.parametric,
  })
  return { request, plan }
}

/** Prepare, search and value a list of scenarios (index -1 is the baseline) in this thread. */
export function runInvestmentShard(state: InvestmentShardState, indices: readonly number[], options: {
  fullStats?: boolean
  shouldCancel?: () => boolean
  /** Checked after each scenario; true drops the thread's caches before the heap cap is reached. */
  memoryPressure?: () => boolean
  /** Skip scenarios that cannot reach any leader view (only with fullStats off). */
  prune?: InvestmentLeaderPruning
  /** The scenarios of `indices`, in the same order, for threads that do not enumerate them. */
  scenarios?: readonly InvestmentScenario[]
} = {}): InvestmentShardResult {
  const out: InvestmentShardResult = { items: [], searches: 0, reusedSearches: 0, inventoryReuses: 0, cancelled: false }
  let hits = state.preparation.hits
  for (let k = 0; k < indices.length; k++) {
    const index = indices[k]!
    if (options.shouldCancel?.()) { out.cancelled = true; break }
    if (options.memoryPressure?.()) {
      out.inventoryReuses += state.preparation.hits - hits
      resetInvestmentShardCaches(state)
      hits = 0
    }
    const scenario = index < 0 ? state.baseline : options.scenarios ? options.scenarios[k] : state.scenarios[index]
    if (!scenario) throw new Error(`Unknown investment scenario ${index}`)
    const { request, plan } = prepareScenario(state, scenario)
    if (plan.emptyResponse) {
      out.items.push({ index, value: null, row: { ...scenario, value: null, build: undefined, stats: undefined } })
      continue
    }
    // Search-value floor below which this scenario cannot reach any view it belongs to.
    let floor = -Infinity
    if (options.prune && !options.fullStats && index >= 0 && plan.exactValue && plan.fastPlan && plan.searchScale && plan.searchScale > 0) {
      const bar = leaderBar(state, options.prune, scenario)
      if (Number.isFinite(bar)) {
        const scaled = bar / plan.searchScale
        floor = scaled - pruneSlack(scaled)
      }
    }
    const key = plan.equivalenceKey ?? searchKey(plan)
    let chunk = state.searches.get(key)
    // A floored search that found nothing at its floor only answers floors at least as high. The
    // repeat runs without a floor, so one search is never redone more than once.
    let searchFloor = floor
    if (chunk?.floor !== undefined && !(floor >= chunk.floor) && !((topRawBuild(chunk.builds)?.value ?? -Infinity) >= chunk.floor)) {
      chunk = undefined
      searchFloor = -Infinity
    }
    if (chunk) out.reusedSearches++
    else {
      out.searches++
      const searched: ShardSearch = runOptimizeWorksChunk({ ...plan.pruned, works: plan.works, fastPlan: plan.fastPlan, topN: 1 },
        { shouldCancel: options.shouldCancel, ...(searchFloor > -Infinity ? { initialThreshold: searchFloor } : {}) })
      if (searched.cancelled) { out.cancelled = true; break }
      if (searchFloor > -Infinity) searched.floor = searchFloor
      chunk = searched
      rememberExactSearch(state.searches, key, chunk, 8_000_000, 4096)
    }
    if (floor > -Infinity && !((topRawBuild(chunk.builds)?.value ?? -Infinity) >= floor)) {
      out.items.push({ index, value: null, pruned: true })
      continue
    }
    if (!options.fullStats && index >= 0 && plan.exactValue) {
      const top = topRawBuild(chunk.builds)
      const value = top ? plan.exactValue(top.ids) : Number.NaN
      if (top && Number.isFinite(value)) {
        if (options.prune) offerLocalLeader(state, options.prune.size, scenario, value)
        out.items.push({ index, value, ids: top.ids })
        continue
      }
    }
    const build = finalizeOptimizeBuilds(request, plan, chunk.builds, {
      computed: chunk.computed, failed: chunk.failed, skipped: plan.initialSkipped + chunk.skipped,
      remaining: chunk.remaining, total: plan.totalUnpruned,
    }, false).builds[0]
    out.items.push({ index, value: build?.targetValue ?? null, row: { ...scenario, value: build?.targetValue ?? null, build, stats: build?.stats } })
  }
  out.inventoryReuses += state.preparation.hits - hits
  return out
}

/** Lowest bar among the views of `scenario`: the coordinator's bars or this thread's own leaders. */
function leaderBar(state: InvestmentShardState, prune: InvestmentLeaderPruning, scenario: InvestmentScenario): number {
  let lowest = Infinity
  for (const view of investmentLeaderViews(scenario)) {
    const local = state.localLeaders.get(view)
    const own = local && local.length >= prune.size ? local[prune.size - 1]! : -Infinity
    const bar = Math.max(prune.bars[view] ?? -Infinity, own)
    if (bar < lowest) lowest = bar
  }
  return lowest
}

function offerLocalLeader(state: InvestmentShardState, size: number, scenario: InvestmentScenario, value: number): void {
  for (const view of investmentLeaderViews(scenario)) {
    let list = state.localLeaders.get(view)
    if (!list) state.localLeaders.set(view, list = [])
    if (list.length >= size && value <= list[size - 1]!) continue
    let at = list.length
    while (at > 0 && list[at - 1]! < value) at--
    list.splice(at, 0, value)
    if (list.length > size) list.length = size
  }
}

/** Full build and stats for a row valued by a shard, from the build ids the shard reported. */
function hydrateShardRow(state: InvestmentShardState, row: InvestmentRow, ids: string[]): void {
  const { request, plan } = prepareScenario(state, row)
  const build = plan.emptyResponse ? undefined
    : finalizeOptimizeBuilds(request, plan, [{ ids, value: 0 }], { computed: 0, failed: 0, skipped: 0, remaining: 0, total: 0 }, false).builds[0]
  row.value = build?.targetValue ?? null
  row.build = build
  row.stats = build?.stats
}

/** Scenarios sharing team members and bought weapons share parametric graphs and searches. */
function affinityKey(s: InvestmentScenario): string {
  const team = s.teamSelections?.map(t => `${t.slotIndex}=${t.replacementIndex}`).join(',') ?? `${s.replacedSlot ?? ''}=${s.replacementIndex ?? ''}`
  return `${team}|${s.weapons.map(w => (w ? 1 : 0)).join('')}`
}

/**
 * Sharded investment precision: each worker prepares, searches and values whole scenarios with
 * its own caches; the coordinator only schedules (keeping related scenarios on one worker),
 * merges, and evaluates full stats for the rows the views can show.
 */
export async function compareInvestmentsSharded(req: InvestmentRequest, callbacks: {
  workers: number
  /** `scenarios` holds the scenarios of `indices`, so threads need not enumerate the request. */
  runShard: (worker: number, indices: number[], fullStats: boolean, prune: InvestmentLeaderPruning | undefined, scenarios: InvestmentScenario[]) => Promise<InvestmentShardResult>
  shouldCancel?: () => boolean
  onProgress?: (response: InvestmentResponse) => void
  /** As in compareInvestmentsAsync; when unset, every row carries its build and stats. */
  statsForTopRows?: number
  /**
   * Budget runs with statsForTopRows: leave out scenarios proven unable to enter the leading
   * `statsForTopRows` rows of any view (metrics.pruned counts them). Every row a view can show is
   * unchanged; the response then holds only part of the remaining rows.
   */
  pruneBelowLeaders?: boolean
}): Promise<InvestmentResponse> {
  const local = createInvestmentShardState(req)
  const { scenarios } = local
  const metrics = { searches: 0, reusedSearches: 0, inventoryReuses: 0, pruned: 0 }
  const response: InvestmentResponse = { baseline: null, rows: [], total: scenarios.length + 1, cancelled: false, metrics }
  const fullStats = !callbacks.statsForTopRows
  const leaders = callbacks.statsForTopRows ? createLeaderBoards(callbacks.statsForTopRows) : undefined
  // Only the budget views are limited to their leading rows; other modes show every row.
  const pruneSize = leaders && req.mode === 'budget' && callbacks.pruneBelowLeaders ? callbacks.statsForTopRows : undefined
  let done = 0
  const report = () => callbacks.onProgress?.({ ...response, rows: [...response.rows], metrics: { ...metrics }, completed: done + (response.baseline ? 1 : 0) })
  let stopped = false, failed = false
  const cancelled = () => stopped || failed || !!callbacks.shouldCancel?.()
  const absorb = (r: InvestmentShardResult) => {
    metrics.searches += r.searches
    metrics.reusedSearches += r.reusedSearches
    metrics.inventoryReuses += r.inventoryReuses
    if (r.cancelled) stopped = true
  }
  const base = runInvestmentShard(local, [-1], { fullStats: true, shouldCancel: callbacks.shouldCancel })
  absorb(base)
  if (!cancelled()) response.baseline = base.items[0]?.row ?? null
  if (response.baseline) report()

  const workers = Math.max(1, Math.min(8, Math.floor(callbacks.workers || 1)))
  const size = Math.max(16, Math.min(256, Math.ceil(scenarios.length / (workers * 8))))
  const byAffinity = new Map<string, number[]>()
  scenarios.forEach((s, i) => {
    const key = affinityKey(s)
    const list = byAffinity.get(key)
    if (list) list.push(i)
    else byAffinity.set(key, [i])
  })
  const queues = [...byAffinity.values()].map(list => {
    const chunks: number[][] = []
    for (let i = 0; i < list.length; i += size) chunks.push(list.slice(i, i + size))
    return chunks
  })
  const active = queues.map(() => 0)
  const take = (prefer: number | undefined): number | undefined => {
    if (prefer !== undefined && queues[prefer]!.length) return prefer
    let best: number | undefined
    for (let q = 0; q < queues.length; q++) {
      if (!queues[q]!.length) continue
      if (best === undefined) { best = q; continue }
      // Prefer groups no worker is on (their caches live nowhere else), then the most remaining work.
      const fresh = active[q] === 0, bestFresh = active[best] === 0
      if (fresh !== bestFresh ? fresh : queues[q]!.length > queues[best]!.length) best = q
    }
    return best
  }
  const rows: (InvestmentRow | undefined)[] = new Array(scenarios.length)
  if (response.baseline) await Promise.all(Array.from({ length: workers }, async (_, worker) => {
    let current: number | undefined
    while (!cancelled()) {
      const q = take(current)
      if (q === undefined) break
      current = q
      const indices = queues[q]!.shift()!
      active[q]!++
      let result: InvestmentShardResult
      const prune = pruneSize ? { size: pruneSize, bars: leaders!.bars() } : undefined
      try { result = await callbacks.runShard(worker, indices, fullStats, prune, indices.map(i => scenarios[i]!)) }
      catch (error) { failed = true; throw error }
      finally { active[q]!-- }
      absorb(result)
      if (cancelled()) break
      for (const item of result.items) {
        done++
        if (item.pruned) { metrics.pruned++; continue }
        let row = item.row
        if (!row) {
          const newRow: InvestmentRow = row = { ...scenarios[item.index]!, value: item.value }
          const ids = item.ids!
          leaders?.offer(newRow, () => hydrateShardRow(local, newRow, ids))
        }
        rows[item.index] = row
        response.rows.push(row)
      }
      report()
    }
  }))
  leaders?.hydrate()
  response.rows = rows.filter((r): r is InvestmentRow => !!r)
  response.completed = done + (response.baseline ? 1 : 0)
  response.cancelled = cancelled() || !response.baseline || done < scenarios.length
  response.rows.sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity) || a.cost - b.cost)
  return response
}

function topRawBuild(builds: readonly OptimizeRawBuild[]): OptimizeRawBuild | undefined {
  let best: OptimizeRawBuild | undefined
  for (const b of builds) if (!best || compareRawBuilds(b, best) < 0) best = b
  return best
}

const compareRows = (a: InvestmentRow, b: InvestmentRow) =>
  (b.value ?? -Infinity) - (a.value ?? -Infinity) || a.cost - b.cost || a.id.localeCompare(b.id)

/**
 * Top rows of every view the investment UI shows (all, original team, each replacement route).
 * Values only grow the bar, so a row that misses every board can never be displayed; only rows still
 * on a board keep their deferred full-stats evaluation.
 */
function createLeaderBoards(size: number) {
  const boards = new Map<string, InvestmentRow[]>()
  const pending = new Map<InvestmentRow, () => void>()
  const groups = investmentLeaderViews
  const onAnyBoard = (row: InvestmentRow) => groups(row).some(g => boards.get(g)?.includes(row))
  return {
    offer(row: InvestmentRow, hydrate: () => void) {
      let kept = false
      for (const g of groups(row)) {
        let board = boards.get(g)
        if (!board) boards.set(g, board = [])
        if (board.length >= size && compareRows(row, board[board.length - 1]!) >= 0) continue
        const at = board.findIndex(r => compareRows(row, r) < 0)
        board.splice(at < 0 ? board.length : at, 0, row)
        kept = true
        if (board.length > size) {
          const out = board.pop()!
          if (!onAnyBoard(out)) pending.delete(out)
        }
      }
      if (kept) pending.set(row, hydrate)
    },
    hydrate() {
      for (const hydrate of pending.values()) hydrate()
      pending.clear()
    },
    /** Value of the last row of every full view: a lower bound on what that view finally shows. */
    bars(): Record<string, number> {
      const out: Record<string, number> = {}
      for (const [view, board] of boards) {
        const last = board.length >= size ? board[size - 1]!.value : null
        if (last !== null && Number.isFinite(last)) out[view] = last - pruneSlack(last)
      }
      return out
    },
  }
}

function validateRequest(req: InvestmentRequest): void {
  if (investmentCharacters(req).length > 4) throw new Error('最多比较四名角色')
  const names = getGameNames()
  if (req.mode === 'replace' || req.mode === 'replace_opt') {
    validateInvestmentReplacement(req, names)
  } else {
    req.members.forEach((m, i) => {
      if (!m.candidate) return
      const character = investmentCharacters(req)[i]
      const meta = names.weapons[m.candidate.weapon.key]
      if (!character || meta?.rarity !== 5 || meta.weaponType !== names.characters[character.key]?.weaponType) throw new Error('候选武器须为角色可用的五星武器')
      if (![0, 1].includes(m.candidate.cost)) throw new Error('武器成本须为 0 或 1 金')
    })
    if (req.mode === 'budget' && req.budgetReplacements?.length) {
      validateBudgetReplacements(req, names)
    }
  }
}
