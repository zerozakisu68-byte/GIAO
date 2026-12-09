// @vitest-environment node
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
const { spawn } = vi.hoisted(() => ({ spawn: vi.fn() }))
vi.mock('node:child_process', () => ({ fork: spawn }))
import { LiveEvaluationManager } from '../liveEvaluationManager'

class FakeProcess extends EventEmitter {
  stderr = new EventEmitter()
  pid = 42
  send = vi.fn()
  kill = vi.fn(() => true)
}
let children: FakeProcess[] = []
let managers: LiveEvaluationManager[] = []
beforeEach(() => {
  children = []; managers = []; spawn.mockReset()
  spawn.mockImplementation(() => { const child = new FakeProcess(); children.push(child); return child })
})
afterEach(() => { managers.forEach(m => m.dispose()); children.forEach(c => c.emit('close', 0)); vi.useRealTimers() })
function manager(log = vi.fn()) { const m = new LiveEvaluationManager('evaluate.cjs', () => null, log); managers.push(m); return m }
function complete(index: number, response: unknown = { value: 12 }) {
  children[index]!.emit('spawn')
  const payload = children[index]!.send.mock.calls.at(-1)![0]
  children[index]!.emit('message', { id: payload.id, type: 'evaluation_done', response })
}
test('rapid replacement waits for OS close and only starts the last pending request', async () => {
  const m = manager()
  const first = m.run('base', 'live', { value: 1 }).catch(e => e.message)
  const second = m.run('base', 'live', { value: 2 }).catch(e => e.message)
  const latest = m.run('base', 'live', { value: 3 })
  expect(spawn).toHaveBeenCalledTimes(1)
  expect(children[0]!.kill).toHaveBeenCalledOnce()
  expect(await first).toContain('替代'); expect(await second).toContain('替代')
  children[0]!.emit('exit', 0)
  expect(spawn).toHaveBeenCalledTimes(1)
  children[0]!.emit('close', 0)
  expect(spawn).toHaveBeenCalledTimes(2)
  complete(1)
  expect(children[1]!.send.mock.calls[0]![0].request).toEqual({ value: 3 })
  expect(await latest).toEqual({ value: 12 })
})
test('a base request preempts preview; pending lane requests remain bounded and base goes first', async () => {
  const m = manager()
  const preview = m.run('preview', 'live', {}).catch(e => e.message)
  const sheet = m.run('sheet', 'sheet', {}).catch(e => e.message)
  const base = m.run('base', 'live', {})
  expect(await preview).toContain('替代')
  children[0]!.emit('close', 0)
  complete(1); expect(children[1]!.send.mock.calls[0]![0].mode).toBe('live')
  await base
  expect(spawn).toHaveBeenCalledTimes(2)
  expect(children[1]!.send.mock.calls[1]![0].mode).toBe('sheet')
  complete(1)
  await sheet
})

test('completed work reuses the process and stale response IDs cannot finish a newer task', async () => {
  const m = manager(), first = m.run('base', 'live', { value: 1 })
  complete(0); await first
  const oldId = children[0]!.send.mock.calls[0]![0].id
  let settled = false
  const next = m.run('base', 'live', { value: 2 }).then(value => { settled = true; return value })
  expect(spawn).toHaveBeenCalledOnce()
  children[0]!.emit('message', { id: oldId, type: 'evaluation_done', response: 'stale' })
  await Promise.resolve(); expect(settled).toBe(false)
  complete(0, { value: 2 }); expect(await next).toEqual({ value: 2 })
  expect(children[0]!.kill).not.toHaveBeenCalled()
})

test('changing Beta paths recycles an idle process before the next request', async () => {
  let betaPath: string | null = null
  const m = new LiveEvaluationManager('evaluate.cjs', () => betaPath); managers.push(m)
  const first = m.run('base', 'live', {}); complete(0); await first
  betaPath = 'new-beta.cjs'
  const next = m.run('base', 'live', {})
  expect(children[0]!.kill).toHaveBeenCalledOnce(); expect(spawn).toHaveBeenCalledOnce()
  children[0]!.emit('close', 0); complete(1)
  expect(children[1]!.send.mock.calls[0]![0].betaPackPath).toBe(betaPath)
  await next
})

test('updating a Beta file at the same path also invalidates the warm process', async () => {
  const betaPath = path.join(os.tmpdir(), `giao-beta-generation-${randomUUID()}.cjs`)
  fs.writeFileSync(betaPath, 'old')
  const m = new LiveEvaluationManager('evaluate.cjs', () => betaPath); managers.push(m)
  try {
    const first = m.run('base', 'live', {}); complete(0); await first
    fs.writeFileSync(betaPath, 'updated protocol and formulas')
    const next = m.run('base', 'live', {})
    expect(children[0]!.kill).toHaveBeenCalledOnce(); expect(spawn).toHaveBeenCalledOnce()
    children[0]!.emit('close', 0); complete(1); await next
  } finally { fs.unlinkSync(betaPath) }
})

test('high memory reports recycle the process after delivering the completed response', async () => {
  const m = manager(), first = m.run('base', 'live', {})
  children[0]!.emit('spawn')
  const { id } = children[0]!.send.mock.calls[0]![0]
  children[0]!.emit('message', { id, type: 'evaluation_done', response: 123, rss: 600 * 1024 * 1024 })
  expect(await first).toBe(123); expect(children[0]!.kill).toHaveBeenCalledOnce()
  const next = m.run('base', 'live', {}); expect(spawn).toHaveBeenCalledOnce()
  children[0]!.emit('close', 0); complete(1); await next
})
test('abnormal process close is logged and pending work can still succeed', async () => {
  const log = vi.fn(), m = manager(log)
  const failed = m.run('base', 'live', {}).catch(e => e.message)
  const next = m.run('sheet', 'sheet', {})
  children[0]!.stderr.emit('data', 'fatal process error')
  children[0]!.emit('close', 17, null)
  expect(await failed).toContain('主窗口已保留')
  expect(log).toHaveBeenCalledWith('evaluation_process_exited', expect.objectContaining({ code: 17, stderr: 'fatal process error' }))
  complete(1); expect(await next).toEqual({ value: 12 })
})
test('timeout kills the process but waits for close before continuing', async () => {
  vi.useFakeTimers()
  const m = manager(), failed = m.run('base', 'live', {}).catch(e => e.message)
  const next = m.run('sheet', 'sheet', {})
  await vi.advanceTimersByTimeAsync(60000)
  expect(await failed).toContain('超时'); expect(spawn).toHaveBeenCalledTimes(1)
  children[0]!.emit('close', 1); complete(1); await next
})
test('serialization exceptions are contained and do not escape the spawn event', async () => {
  const m = manager(), failed = m.run('base', 'live', {}).catch(e => e.message)
  children[0]!.send.mockImplementation(() => { throw new Error('not serializable') })
  expect(() => children[0]!.emit('spawn')).not.toThrow()
  expect(await failed).toBe('not serializable'); expect(children[0]!.kill).toHaveBeenCalledOnce()
})
test('disposing cancels queued work without spawning replacement processes', async () => {
  const m = manager()
  const first = m.run('base', 'live', {}).catch(e => e.message), second = m.run('sheet', 'sheet', {}).catch(e => e.message)
  m.dispose(); children[0]!.emit('close', 0)
  expect(await first).toContain('替代'); expect(await second).toContain('替代')
  expect(spawn).toHaveBeenCalledTimes(1)
  await expect(m.run('base', 'live', {})).rejects.toThrow('已关闭')
})
