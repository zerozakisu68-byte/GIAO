import { parentPort } from 'node:worker_threads'
import { ensureGenshinResCustomOp } from '../../../packages/go-bridge/src/engine/FastBranchSolver'
import { runOptimizeWorksChunk, type OptimizeSearchInput } from '../../../packages/go-bridge/src/engine/OptimizeSearch'

ensureGenshinResCustomOp()

if (!parentPort) throw new Error('Search worker requires parentPort')
parentPort.on('message', (task: { id: number; input: OptimizeSearchInput; sharedBound?: SharedArrayBuffer }) => {
  try {
    const result = runOptimizeWorksChunk(task.input, { sharedBound: task.sharedBound, detectTies: !!task.sharedBound })
    parentPort!.postMessage({ id: task.id, result })
  } catch (error) {
    parentPort!.postMessage({ id: task.id, error: error instanceof Error ? error.message : String(error) })
  }
})
