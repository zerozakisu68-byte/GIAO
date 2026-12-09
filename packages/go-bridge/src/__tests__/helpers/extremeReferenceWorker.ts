import { parentPort } from 'node:worker_threads'
import { simulateExtremePanel, type ExtremePanelRequest } from '../../index'
parentPort!.on('message', ({ request, warmStart }: { request: ExtremePanelRequest; warmStart: boolean }) => {
 try {
  const phases: string[] = [], counters: number[] = []
  const result = simulateExtremePanel(request, { warmStart, onProgress: p => { phases.push(p.phase); if (p.computed !== undefined) counters.push(p.computed) } })
  parentPort!.postMessage({ result, phases, counters })
 } catch (error) { parentPort!.postMessage({ error: error instanceof Error ? error.stack : String(error) }) }
})
