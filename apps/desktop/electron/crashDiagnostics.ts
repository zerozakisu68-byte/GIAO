import fs from 'node:fs'
import path from 'node:path'

/** Bounded diagnostics without the player's save, inventory or complete requests. */
export function createDiagnosticLogger(directory: string) {
  return (event: string, details: Record<string, unknown> = {}) => {
    try {
      fs.mkdirSync(directory, { recursive: true })
      const file = path.join(directory, 'runtime.log')
      if (fs.existsSync(file) && fs.statSync(file).size > 1024 * 1024) {
        fs.renameSync(file, path.join(directory, 'runtime.previous.log'))
      }
      fs.appendFileSync(file, JSON.stringify({ time: new Date().toISOString(), event, ...details }) + '\n', 'utf8')
    } catch { /* Logging must never make the application fail. */ }
  }
}
