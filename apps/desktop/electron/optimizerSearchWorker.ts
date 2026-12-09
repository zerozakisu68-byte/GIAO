/**
 * Slim numeric shard worker for the main optimizer.
 * Loads only OptimizeSearch — not the full formula/Beta engine bundle.
 */
import { parentPort, workerData } from 'node:worker_threads'
import { ensureGenshinResCustomOp } from '../../../packages/go-bridge/src/engine/FastBranchSolver'
import {
  runOptimizeWorksChunk,
  type OptimizeSearchInput,
} from '../../../packages/go-bridge/src/engine/OptimizeSearch'

ensureGenshinResCustomOp()

if (!parentPort) throw new Error('optimizerSearchWorker requires parentPort')

type ShardPayload = {
  mode: 'shard'
  cancelSab?: SharedArrayBuffer
  nodes: OptimizeSearchInput['nodes']
  minimum: number[]
  candidates: OptimizeSearchInput['candidates']
  works: OptimizeSearchInput['works']
  fastPlan?: OptimizeSearchInput['fastPlan']
  shard?: OptimizeSearchInput['shard']
  topN: number
  sharedTopNBound?: SharedArrayBuffer
  detectTies?: boolean
}

let msgCancelled = false
parentPort.on('message', (msg: { type?: string; input?: OptimizeSearchInput }) => {
  if (msg?.type === 'cancel') {
    msgCancelled = true
    return
  }
  if (msg?.type === 'reference' && msg.input) {
    try {
      const cancelView = payloadCancelView
      const shouldCancel = () =>
        msgCancelled || (cancelView !== null && Atomics.load(cancelView, 0) !== 0)
      const verified = runOptimizeWorksChunk(msg.input, {
        shouldCancel,
        onDelta: (delta) => parentPort!.postMessage({ type: 'reference_delta', delta }),
      })
      parentPort!.postMessage({ type: 'reference_done', chunk: verified })
    } catch (error) {
      parentPort!.postMessage({
        type: 'error',
        message: error instanceof Error ? error.message : String(error),
      })
    } finally {
      parentPort!.close()
    }
  }
})

const payload = workerData as ShardPayload
const payloadCancelView = payload?.cancelSab ? new Int32Array(payload.cancelSab) : null
const shouldCancel = () =>
  msgCancelled || (payloadCancelView !== null && Atomics.load(payloadCancelView, 0) !== 0)

try {
  if (!payload || payload.mode !== 'shard') {
    throw new Error('optimizerSearchWorker only supports mode=shard')
  }
  if (shouldCancel()) {
    parentPort.postMessage({
      type: 'shard_done',
      chunk: {
        builds: [],
        computed: 0,
        failed: 0,
        skipped: 0,
        remaining: payload.fastPlan ? payload.fastPlan.totalDisplaySpace : payload.works.reduce((a, w) => a + w.count, 0),
        cancelled: true,
      },
    })
    parentPort.close()
  } else {
  const chunk = runOptimizeWorksChunk(
    {
      nodes: payload.nodes,
      minimum: payload.minimum,
      candidates: payload.candidates,
      works: payload.works,
      fastPlan: payload.fastPlan,
      shard: payload.shard,
      topN: payload.topN,
    },
    {
      sharedTopNBound: payload.sharedTopNBound,
      detectTies: payload.detectTies,
      onBuilds: payload.sharedTopNBound
        ? (builds) => parentPort!.postMessage({ type: 'builds', builds })
        : undefined,
      onDelta: (delta) => parentPort!.postMessage({ type: 'delta', delta }),
      shouldCancel,
    },
  )
  parentPort.postMessage({ type: 'shard_done', chunk })
  if (!payload.detectTies) parentPort.close()
  }
} catch (error) {
  parentPort.postMessage({
    type: 'error',
    message: error instanceof Error ? error.message : String(error),
  })
  parentPort.close()
}
