import { createRequire } from 'node:module'
import { getHeapStatistics } from 'node:v8'
import { parentPort, workerData } from 'node:worker_threads'
import { createInvestmentShardState, registerBetaPack, runInvestmentShard, type BetaPackPlugin, type InvestmentLeaderPruning, type InvestmentRequest, type InvestmentScenario } from '@giao/go-bridge'

/** One investment precision thread: prepares, searches and values whole scenario shards. */
const { request, betaPackPath } = workerData as { request: InvestmentRequest; betaPackPath?: string | null }
if (!parentPort) throw new Error('Investment shard worker requires parentPort')
if (betaPackPath) {
  const pack = createRequire(__filename)(betaPackPath)
  registerBetaPack((pack?.default?.default ?? pack?.default ?? pack) as BetaPackPlugin)
}
// Scenarios arrive with each shard, so this thread never holds the whole (possibly 100k+) list.
const state = createInvestmentShardState(request, { enumerate: false })
/**
 * Many distinct searches (refinement × constellation × replacement variety) grow the caches
 * without bound; past half the heap cap they are dropped and rebuilt as needed. The cooldown lets
 * garbage from the dropped caches be collected before the heap is judged again.
 */
const TRIM_HEAP_FRACTION = 0.5
const TRIM_COOLDOWN_SCENARIOS = 32
let cooldown = 0
const memoryPressure = () => {
  if (cooldown > 0) { cooldown--; return false }
  const heap = getHeapStatistics()
  if (heap.used_heap_size < heap.heap_size_limit * TRIM_HEAP_FRACTION) return false
  cooldown = TRIM_COOLDOWN_SCENARIOS
  return true
}
parentPort.on('message', (task: { id: number; indices: number[]; fullStats: boolean; prune?: InvestmentLeaderPruning; scenarios: InvestmentScenario[] }) => {
  try {
    parentPort!.postMessage({ id: task.id, result: runInvestmentShard(state, task.indices, { fullStats: task.fullStats, memoryPressure, prune: task.prune, scenarios: task.scenarios }) })
  } catch (error) {
    parentPort!.postMessage({ id: task.id, error: error instanceof Error ? error.message : String(error) })
  }
})
