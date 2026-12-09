import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

/**
 * Bug-report bundle: a plain .zip the player attaches to an issue. Everything goes through `redact*`
 * first, so the user's Windows account name / home folder and any account identifier never leave the machine.
 */

export interface ZipEntry {
  name: string
  data: Buffer | string
  /** Defaults to the build time; tests pin it for byte-stable output. */
  mtime?: Date
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

export function crc32(data: Buffer): number {
  let c = 0xffffffff
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.min(2107, Math.max(1980, date.getFullYear()))
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  }
}

/** Minimal ZIP writer (deflate, UTF-8 names, no ZIP64): the bundle stays far below 4 GB. */
export function createZip(entries: ZipEntry[]): Buffer {
  const locals: Buffer[] = []
  const centrals: Buffer[] = []
  let offset = 0
  const now = new Date()
  for (const entry of entries) {
    const name = Buffer.from(entry.name.replace(/\\/g, '/'), 'utf8')
    const raw = typeof entry.data === 'string' ? Buffer.from(entry.data, 'utf8') : entry.data
    const deflated = zlib.deflateRawSync(raw, { level: 9 })
    const stored = deflated.length >= raw.length
    const body = stored ? raw : deflated
    const crc = crc32(raw)
    const { time, date } = dosDateTime(entry.mtime ?? now)
    const method = stored ? 0 : 8
    const flags = 0x0800 // UTF-8 file names

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(flags, 6)
    local.writeUInt16LE(method, 8)
    local.writeUInt16LE(time, 10)
    local.writeUInt16LE(date, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(body.length, 18)
    local.writeUInt32LE(raw.length, 22)
    local.writeUInt16LE(name.length, 26)
    local.writeUInt16LE(0, 28)
    locals.push(local, name, body)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(flags, 8)
    central.writeUInt16LE(method, 10)
    central.writeUInt16LE(time, 12)
    central.writeUInt16LE(date, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(body.length, 20)
    central.writeUInt32LE(raw.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(offset, 42)
    centrals.push(central, name)

    offset += local.length + name.length + body.length
  }
  const centralSize = centrals.reduce((sum, b) => sum + b.length, 0)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralSize, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, ...centrals, end])
}

export interface RedactionContext {
  homeDir: string
  userName: string
}

/** JSON keys whose values identify the player's account (capture account hash, game UID). */
const ACCOUNT_KEY = /^(accountKey|account_key|uid|gameUid|game_uid)$/i

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function redactText(text: string, ctx: RedactionContext): string {
  let out = text
  const home = ctx.homeDir.replace(/[\\/]+$/, '')
  if (home.length > 3) {
    // Raw, forward-slash and JSON-escaped (doubled backslash) spellings of the home folder.
    const variants = new Set([home, home.replace(/\\/g, '/'), home.replace(/\\/g, '\\\\')])
    for (const variant of variants) out = out.replace(new RegExp(escapeRegExp(variant), 'gi'), '%USERPROFILE%')
  }
  if (ctx.userName.length >= 2) {
    // The account name on its own, e.g. inside another drive's path; whole path segments only.
    out = out.replace(new RegExp(`(^|[\\\\/])${escapeRegExp(ctx.userName)}(?=[\\\\/]|$)`, 'gim'), '$1<user>')
  }
  out = out.replace(/("(?:accountKey|account_key|uid|gameUid|game_uid)"\s*:\s*)("(?:[^"\\]|\\.)*"|-?\d+)/gi, '$1"<redacted>"')
  return out
}

export function redactJson<T>(value: T, ctx: RedactionContext): T {
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return redactText(v, ctx)
    if (Array.isArray(v)) return v.map(walk)
    if (v && typeof v === 'object') {
      const out: Record<string, unknown> = {}
      for (const [k, inner] of Object.entries(v as Record<string, unknown>)) {
        out[k] = ACCOUNT_KEY.test(k) && inner != null && inner !== '' ? '<redacted>' : walk(inner)
      }
      return out
    }
    return v
  }
  return walk(value) as T
}

/** Last `maxBytes` of a log, cut at a line boundary, or null when the file is missing. */
export function readTail(file: string, maxBytes: number): string | null {
  try {
    const size = fs.statSync(file).size
    const start = Math.max(0, size - maxBytes)
    const fd = fs.openSync(file, 'r')
    try {
      const buf = Buffer.alloc(size - start)
      fs.readSync(fd, buf, 0, buf.length, start)
      let text = buf.toString('utf8')
      if (start > 0) text = `[… ${start} earlier bytes omitted]\n` + text.slice(text.indexOf('\n') + 1)
      return text
    } finally {
      fs.closeSync(fd)
    }
  } catch {
    return null
  }
}

export function listCrashDumps(directory: string): { file: string; bytes: number; modified: string }[] {
  const out: { file: string; bytes: number; modified: string }[] = []
  const walk = (dir: string) => {
    let names: fs.Dirent[]
    try { names = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const d of names) {
      const full = path.join(dir, d.name)
      if (d.isDirectory()) walk(full)
      else if (d.name.toLowerCase().endsWith('.dmp')) {
        try {
          const st = fs.statSync(full)
          out.push({ file: path.relative(directory, full).replace(/\\/g, '/'), bytes: st.size, modified: st.mtime.toISOString() })
        } catch { /* vanished */ }
      }
    }
  }
  walk(directory)
  return out.sort((a, b) => b.modified.localeCompare(a.modified)).slice(0, 20)
}

export interface DiagnosticBundleInput {
  generatedAt: Date
  system: Record<string, unknown>
  renderer: unknown
  logs: { name: string; text: string | null }[]
  crashDumps: unknown
  scanDiag: string | null
  save: { good: unknown } | { error: string } | null
  screenshot: Buffer | null
  redaction: RedactionContext
}

const README = (input: DiagnosticBundleInput, names: string[]) => `GIAO 诊断包 / GIAO diagnostic bundle
生成时间 / Generated: ${input.generatedAt.toISOString()}

用途：反馈 bug 时把这个 zip 连同截图和问题描述一起提交（GitHub Issues 或国内反馈表）。
Use: attach this zip to your bug report together with screenshots and a description.

已移除 / Removed: Windows 用户名与用户目录路径、抓包账号标识、UID 字段。
Windows user name and home-folder paths, packet-capture account key and UID fields.
不包含 / Not included: 游戏截图、抓包原始数据、崩溃转储文件本体（仅列出文件名）。
Game screenshots, raw capture data, crash-dump contents (file names only).

文件 / Files:
${names.map((n) => `  - ${n}`).join('\n')}

说明 / Notes:
  system.json            版本、系统、显示器缩放 / versions, OS, display scaling
  ui-state.json          当前页面、界面设置、角色 Buff 记忆 / current page, UI prefs, per-character buff memory
  logs/                  运行日志 / runtime logs
  scanner/               最近一次扫描统计 / last scan statistics
  save/GOOD.json         当前存档（圣遗物、角色、武器、队伍配置）/ active save (artifacts, characters, weapons, teams)
  screenshot.png         导出时的 GIAO 窗口 / the GIAO window at export time
`

export function buildDiagnosticEntries(input: DiagnosticBundleInput): ZipEntry[] {
  const ctx = input.redaction
  const json = (v: unknown) => JSON.stringify(redactJson(v, ctx), null, 2)
  const entries: ZipEntry[] = []
  entries.push({ name: 'system.json', data: json(input.system) })
  entries.push({ name: 'ui-state.json', data: json(input.renderer ?? null) })
  for (const log of input.logs) {
    if (log.text != null) entries.push({ name: `logs/${log.name}`, data: redactText(log.text, ctx) })
  }
  entries.push({ name: 'logs/crash-dumps.json', data: json(input.crashDumps) })
  if (input.scanDiag != null) {
    let scan: string
    try { scan = json(JSON.parse(input.scanDiag)) } catch { scan = redactText(input.scanDiag, ctx) }
    entries.push({ name: 'scanner/last_scan_diag.json', data: scan })
  }
  if (input.save) {
    if ('good' in input.save) entries.push({ name: 'save/GOOD.json', data: json(input.save.good) })
    else entries.push({ name: 'save/EXPORT_FAILED.txt', data: redactText(input.save.error, ctx) })
  }
  if (input.screenshot && input.screenshot.length > 0) entries.push({ name: 'screenshot.png', data: input.screenshot })
  const readme = README(input, ['README.txt', ...entries.map((e) => e.name)])
  return [{ name: 'README.txt', data: readme.replace(/\n/g, '\r\n') }, ...entries].map((e) => ({ ...e, mtime: input.generatedAt }))
}

export function diagnosticFileName(version: string, at: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  const stamp = `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}-${pad(at.getHours())}${pad(at.getMinutes())}`
  return `GIAO-diagnostics-v${version}-${stamp}.zip`
}
