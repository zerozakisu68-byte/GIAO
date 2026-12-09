// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { buildDiagnosticEntries, crc32, createZip, diagnosticFileName, readTail, redactJson, redactText } from '../diagnosticsBundle'

/** Reads a zip back through its central directory, the way unzip tools do. */
function readZip(buf: Buffer): Map<string, Buffer> {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  expect(eocd).toBeGreaterThan(-1)
  const count = buf.readUInt16LE(eocd + 10)
  let p = buf.readUInt32LE(eocd + 16)
  const out = new Map<string, Buffer>()
  for (let i = 0; i < count; i++) {
    expect(buf.readUInt32LE(p)).toBe(0x02014b50)
    const method = buf.readUInt16LE(p + 10)
    const crc = buf.readUInt32LE(p + 16)
    const compSize = buf.readUInt32LE(p + 20)
    const size = buf.readUInt32LE(p + 24)
    const nameLen = buf.readUInt16LE(p + 28)
    const local = buf.readUInt32LE(p + 42)
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8')
    const localNameLen = buf.readUInt16LE(local + 26)
    const body = buf.subarray(local + 30 + localNameLen, local + 30 + localNameLen + compSize)
    const data = method === 8 ? zlib.inflateRawSync(body) : Buffer.from(body)
    expect(data.length).toBe(size)
    expect(crc32(data)).toBe(crc)
    out.set(name, data)
    p += 46 + nameLen
  }
  return out
}

const ctx = { homeDir: 'C:\\Users\\alice', userName: 'alice' }

describe('diagnostic bundle', () => {
  it('crc32 matches the standard check value', () => {
    expect(crc32(Buffer.from('123456789'))).toBe(0xcbf43926)
  })

  it('writes a zip that round-trips, with UTF-8 names and both stored and deflated entries', () => {
    const big = 'x'.repeat(10_000)
    const tiny = Buffer.from([1, 2, 3])
    const zip = createZip([
      { name: 'logs/运行.log', data: big },
      { name: 'raw.bin', data: tiny },
      { name: 'empty.txt', data: '' },
    ])
    const files = readZip(zip)
    expect(files.get('logs/运行.log')!.toString()).toBe(big)
    expect([...files.get('raw.bin')!]).toEqual([1, 2, 3])
    expect(files.get('empty.txt')!.length).toBe(0)
    expect(zip.length).toBeLessThan(big.length)
  })

  it('removes the home folder, the account name and account identifiers', () => {
    const text = [
      'path C:\\Users\\alice\\AppData\\Roaming\\@giao',
      'json "C:\\\\Users\\\\Alice\\\\Desktop\\\\x.json"',
      'slash c:/users/alice/x',
      'other drive D:\\alice\\games and D:\\alicegames stays',
      '{"accountKey":"' + 'a'.repeat(64) + '","uid": 812345678,"level":20}',
    ].join('\n')
    const out = redactText(text, ctx)
    expect(out).not.toMatch(/alice\\|alice\/|\\alice\b/i)
    expect(out).toContain('%USERPROFILE%\\AppData')
    expect(out).toContain('D:\\<user>\\games')
    expect(out).toContain('D:\\alicegames')
    expect(out).not.toContain('a'.repeat(64))
    expect(out).not.toContain('812345678')
    expect(out).toContain('"level":20')
  })

  it('redacts account keys in nested JSON without touching game data', () => {
    const good = { format: 'GOOD', artifacts: [{ setKey: 'GladiatorsFinale', level: 20 }], giao: { capture: { accountKey: 'f'.repeat(64), uid: 123 } }, dataDir: 'C:\\Users\\alice\\x' }
    const out = redactJson(good, ctx)
    expect(out.giao.capture).toEqual({ accountKey: '<redacted>', uid: '<redacted>' })
    expect(out.artifacts).toEqual(good.artifacts)
    expect(out.dataDir).toBe('%USERPROFILE%\\x')
  })

  it('builds README, system, ui-state, logs, scan diag, save and screenshot entries', () => {
    const at = new Date(2026, 11, 8, 9, 5)
    const entries = buildDiagnosticEntries({
      generatedAt: at,
      system: { appVersion: '0.7.3', dataDir: 'C:\\Users\\alice\\AppData' },
      renderer: { activeTab: 'optimizer' },
      logs: [{ name: 'runtime.log', text: '{"event":"x","path":"C:\\\\Users\\\\alice"}' }, { name: 'runtime.previous.log', text: null }],
      crashDumps: [],
      scanDiag: '{"mode":"auto_scroll","pages":3}',
      save: { good: { format: 'GOOD', artifacts: [] } },
      screenshot: Buffer.from([0x89, 0x50]),
      redaction: ctx,
    })
    const names = entries.map((e) => e.name)
    expect(names).toEqual(['README.txt', 'system.json', 'ui-state.json', 'logs/runtime.log', 'logs/crash-dumps.json', 'scanner/last_scan_diag.json', 'save/GOOD.json', 'screenshot.png'])
    const files = readZip(createZip(entries))
    expect(files.get('README.txt')!.toString()).toContain('save/GOOD.json')
    expect(files.get('system.json')!.toString()).not.toMatch(/alice/i)
    expect(files.get('logs/runtime.log')!.toString()).not.toMatch(/alice/i)
    expect(JSON.parse(files.get('scanner/last_scan_diag.json')!.toString())).toEqual({ mode: 'auto_scroll', pages: 3 })
    expect(diagnosticFileName('0.7.3', at)).toBe('GIAO-diagnostics-v0.7.3-20261208-0905.zip')
  })

  it('records a failed save export instead of the save', () => {
    const entries = buildDiagnosticEntries({
      generatedAt: new Date(), system: {}, renderer: null, logs: [], crashDumps: [], scanDiag: null,
      save: { error: '存档的库存文件已损坏，无法导出。' }, screenshot: null, redaction: ctx,
    })
    expect(entries.map((e) => e.name)).toContain('save/EXPORT_FAILED.txt')
    expect(entries.map((e) => e.name)).not.toContain('save/GOOD.json')
  })

  it('reads only the tail of a large log, starting at a whole line', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'giao-diag-'))
    const file = path.join(dir, 'runtime.log')
    fs.writeFileSync(file, Array.from({ length: 200 }, (_, i) => `line-${i}`).join('\n'))
    const tail = readTail(file, 100)!
    expect(tail.startsWith('[… ')).toBe(true)
    expect(tail.split('\n')[1]).toMatch(/^line-\d+$/)
    expect(tail.endsWith('line-199')).toBe(true)
    expect(readTail(path.join(dir, 'missing.log'), 100)).toBeNull()
    fs.rmSync(dir, { recursive: true, force: true })
  })
})
