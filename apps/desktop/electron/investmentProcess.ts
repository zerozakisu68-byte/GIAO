import { createRequire } from 'node:module'
import { availableParallelism, freemem } from 'node:os'
import path from 'node:path'
import { compareInvestmentsAsync, compareInvestmentsSharded, getGameNames, investmentScenarioCount, registerBetaPack, type InvestmentRequest, type InvestmentResponse, type BetaPackPlugin } from '@giao/go-bridge'
import { InvestmentSearchPool } from './investmentSearchPool'
import { InvestmentShardPool } from './investmentShardPool'
import { leadingRows } from './investmentLeaders'
import { investmentThreadCount } from './investmentThreads'

/** Below this many scenarios, keep one coordinator and split large single searches instead. */
const SHARDED_MIN_SCENARIOS = 64
/** Heap cap per sharded thread, and the typical resident size used to size the thread count. */
const SHARD_HEAP_MB = 1024
const SHARD_RESIDENT_MB = 300

let started = false
process.on('disconnect', () => process.exit(0))
process.on('message', async (msg: { request: InvestmentRequest; betaPackPath?: string | null }) => {
  if (started) return
  started = true
  const requested = msg.request.optimization.maxThreads
  const limit = Number.isFinite(requested) && requested! > 0 ? Math.floor(requested!) : 4
  const threadsFor = (perThreadMb: number) =>
    investmentThreadCount({ cpus: availableParallelism(), limit, freeMb: freemem() / 1024 ** 2, perThreadMb })
  let pool: { dispose(): Promise<void> } | undefined
  try {
    if (msg.betaPackPath) {
      const pack = createRequire(__filename)(msg.betaPackPath)
      registerBetaPack((pack?.default?.default ?? pack?.default ?? pack) as BetaPackPlugin)
    }
    let last = 0
    // Progress rows only grow at the end, so the leading rows of each view are kept incrementally:
    // re-sorting every row each report stalls the coordinator once a run holds 100k+ rows.
    const leaders = leadingRows(10)
    let seen = 0
    const onProgress = (response: InvestmentResponse) => {
      for (; seen < response.rows.length; seen++) leaders.offer(response.rows[seen]!)
      // Pruned scenarios complete without a row, so the sharded path reports its own count.
      const completed = response.completed ?? response.rows.length + (response.baseline ? 1 : 0)
      if (Date.now() - last < 250 && completed < response.total) return
      last = Date.now()
      process.send?.({ type: 'progress', response: { ...response, rows: leaders.rows(), completed } })
    }
    const quick = msg.request.mode === 'quick' || msg.request.mode === 'replace'
    // Only the budget views are limited to their leading rows; the other modes list every row with
    // its build and stats, and are small enough to evaluate them all.
    const statsForTopRows = msg.request.mode === 'budget' ? 10 : undefined
    let response: InvestmentResponse
    if (!quick && investmentScenarioCount(msg.request, getGameNames()).count >= SHARDED_MIN_SCENARIOS) {
      // Many scenarios: every thread prepares, searches and values whole scenarios.
      const workers = threadsFor(SHARD_RESIDENT_MB)
      const shards = new InvestmentShardPool(path.join(__dirname, 'investmentShardWorker.cjs'), workers, msg.request, msg.betaPackPath, SHARD_HEAP_MB)
      pool = shards
      response = await compareInvestmentsSharded(msg.request, { workers, statsForTopRows, pruneBelowLeaders: true, runShard: (w, indices, fullStats, prune, scenarios) => shards.run(w, indices, fullStats, prune, scenarios), onProgress })
    } else {
      const concurrency = threadsFor(320)
      const search = new InvestmentSearchPool(path.join(__dirname, 'investmentSearchWorker.cjs'), concurrency)
      pool = search
      response = await compareInvestmentsAsync(msg.request, { concurrency, statsForTopRows, solve: input => search.solve(input), onProgress })
    }
    await pool.dispose()
    process.send?.({ type: 'done', response })
  } catch (error) {
    await pool?.dispose()
    const message = error instanceof Error ? error.message : String(error)
    process.send?.({ type: 'error', message: /heap|memory/i.test(message) ? '精算达到内存上限，已停止本次计算。请缩小候选范围后重试。' : message })
  }
})
