import { createRequire } from 'node:module'
import { createLiveEvaluationSession, registerBetaPack,
  type BetaPackPlugin, type LiveTeamSnapshotRequest, type FullDamageSheetRequest } from '@giao/go-bridge'

// No database access. Native failures and heap exhaustion stay outside Electron.
let loaded = false
const session = createLiveEvaluationSession()
process.on('message', (payload: { id: number; mode: 'live' | 'sheet'; request: LiveTeamSnapshotRequest | FullDamageSheetRequest; betaPackPath?: string | null }) => {
  try {
    if (!loaded && payload.betaPackPath) {
      const mod = createRequire(__filename)(payload.betaPackPath)
      const plugin: BetaPackPlugin = mod?.default?.default ?? mod?.default ?? mod
      if (plugin?.manifest) registerBetaPack(plugin)
    }
    loaded = true
    const response = payload.mode === 'live'
      ? session.evaluateLive(payload.request as LiveTeamSnapshotRequest)
      : session.evaluateSheet(payload.request as FullDamageSheetRequest)
    process.send?.({ id: payload.id, type: 'evaluation_done', response, rss: process.memoryUsage().rss })
  } catch (error) {
    process.send?.({ id: payload.id, type: 'error', message: error instanceof Error ? error.stack ?? error.message : String(error) })
  }
})
process.once('disconnect', () => process.exit(0))
