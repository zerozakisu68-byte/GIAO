// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test } from 'vitest'
import { createDiagnosticLogger } from '../crashDiagnostics'

test('diagnostics writes parseable events and rotates bounded logs repeatedly', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'giao-diagnostics-'))
  const file = path.join(directory, 'runtime.log'), previous = path.join(directory, 'runtime.previous.log')
  try {
    const log = createDiagnosticLogger(directory)
    log('test', { message: '测试错误', code: 17 })
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toMatchObject({ event: 'test', code: 17, message: '测试错误' })
    for (let i = 0; i < 2; i++) {
      fs.writeFileSync(file, 'x'.repeat(1024 * 1024 + 1))
      log('rotated', { i })
      expect(fs.statSync(file).size).toBeLessThan(1024)
      expect(fs.statSync(previous).size).toBe(1024 * 1024 + 1)
      expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toMatchObject({ event: 'rotated', i })
    }
  } finally { for (const entry of [file, previous]) if (fs.existsSync(entry)) fs.unlinkSync(entry); fs.rmdirSync(directory) }
})
test('an unavailable log directory never throws into the application', () => {
  expect(() => createDiagnosticLogger('\0invalid')('event')).not.toThrow()
})
