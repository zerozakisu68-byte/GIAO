import { createRequire } from 'node:module'
import { isMainThread, parentPort, workerData } from 'node:worker_threads'
import { simulateExtremePanel, registerBetaPack, NoExtremeBuildError, type ExtremePanelRequest, type ExtremePanelProgress } from '@giao/go-bridge'
import { runExtremeParallel } from './extremeParallel'

function loadBeta(file?: string | null) {
  if (!file) return
  const mod = createRequire(__filename)(file), plugin = mod?.default?.default ?? mod?.default ?? mod
  if (plugin?.manifest) registerBetaPack(plugin)
}
if (!isMainThread) {
  try {
    loadBeta(workerData.betaPackPath)
    const response = simulateExtremePanel(workerData.request, {
      patterns: workerData.patterns,
      initialBest: workerData.initialBest,
      sharedBound: workerData.sharedBound,
      onProgress: progress => parentPort!.postMessage({ type: 'progress', progress }),
      onPatternComplete: (index, bestValue) => parentPort!.postMessage({ type: 'pattern', index, bestValue }),
    })
    parentPort!.postMessage({ type: 'done', result: { response, metrics: response } })
  } catch (error) {
    if (error instanceof NoExtremeBuildError) parentPort!.postMessage({ type: 'done', result: { response: null, metrics: error.metrics } })
    else parentPort!.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) })
  } finally { parentPort!.close() }
} else {
  // Dedicated process; terminating it also tears down its worker threads.
  process.once('message', async (payload: { request: ExtremePanelRequest; betaPackPath?: string | null }) => {
    try {
      loadBeta(payload.betaPackPath)
      let last = 0, lastPhase = '', lastDone = -1
      const publish = (progress: ExtremePanelProgress) => {
        const now = Date.now()
        if (progress.phase !== lastPhase || progress.done !== lastDone || now - last >= 150 || progress.done === progress.total) {
          last = now; lastPhase = progress.phase; lastDone = progress.done
          process.send?.({ type: 'progress', progress })
        }
      }
      const response = await runExtremeParallel(payload.request, __filename, payload.betaPackPath ?? null, publish)
      process.send?.({ type: 'done', response }, () => process.disconnect())
    } catch (error) {
      process.send?.({ type: 'error', message: error instanceof Error ? error.message : String(error) }, () => process.disconnect())
    }
  })
}
