import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import { DatabaseRegistry, type IArtifact } from '../index'

const roots: string[] = []
afterEach(() => {
  for (const p of roots.splice(0)) fs.rmSync(p, { recursive: true, force: true })
})

const artifact = (level: number): IArtifact => ({
  setKey: 'EmblemOfSeveredFate',
  slotKey: 'flower',
  level,
  rarity: 5,
  mainStatKey: 'hp',
  location: '',
  lock: false,
  substats: [
    { key: 'critRate_', value: 10.5 },
    { key: 'critDMG_', value: 21.0 },
    { key: 'enerRech_', value: 11.7 },
    { key: 'atk_', value: 5.3 },
  ],
})

/** A registry whose default slot holds three artifacts and has one snapshot of them. */
function seeded() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'giao-damaged-slot-'))
  roots.push(root)
  const registry = new DatabaseRegistry(root)
  const { db, storage } = registry.openSlot('default')
  for (const level of [0, 12, 20]) db.arts.new(artifact(level))
  registry.saveSlot('default', db, storage)
  const snapshot = registry.createSnapshot('default', 'manual')
  return { root, registry, snapshot, file: registry.slotFilePath('default') }
}

/** Every file under root with its bytes, to prove a call wrote nothing. */
function tree(root: string): Record<string, string> {
  const out: Record<string, string> = {}
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else out[path.relative(root, p)] = fs.readFileSync(p).toString('base64')
    }
  }
  walk(root)
  return out
}

describe('inspectSlotFile', () => {
  test('reports ok, corrupt and missing without writing anything', () => {
    const { root, registry, file } = seeded()
    expect(registry.inspectSlotFile('default')).toEqual({ kind: 'ok', filePath: file })

    const raw = fs.readFileSync(file)
    fs.writeFileSync(file, raw.subarray(0, Math.floor(raw.length / 2)))
    let before = tree(root)
    expect(registry.inspectSlotFile('default').kind).toBe('corrupt')
    expect(tree(root)).toEqual(before)

    for (const shaped of ['null', '[1,2]', '"text"', '{"format":"GIAO_STORAGE","version":1,"entries":[]}', '{"format":"GIAO_STORAGE","entries":{"a":1}}']) {
      fs.writeFileSync(file, shaped)
      expect(registry.inspectSlotFile('default').kind, shaped).toBe('corrupt')
    }

    fs.unlinkSync(file)
    before = tree(root)
    expect(registry.inspectSlotFile('default')).toMatchObject({ kind: 'missing', filePath: file })
    expect(tree(root)).toEqual(before)
  })

  test('a slot that never held anything is ok even without its file', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'giao-damaged-slot-'))
    roots.push(root)
    const registry = new DatabaseRegistry(root)
    const slot = registry.createSlot('empty')
    expect(registry.inspectSlotFile(slot.id).kind).toBe('ok')
    fs.unlinkSync(registry.slotFilePath(slot.id))
    expect(registry.inspectSlotFile(slot.id).kind).toBe('ok')
  })
})

describe('restoreSnapshot over a damaged slot', () => {
  test('a corrupt file is kept byte-for-byte as .bak and the snapshot comes back', () => {
    const { registry, snapshot, file } = seeded()
    const raw = fs.readFileSync(file)
    const truncated = raw.subarray(0, Math.floor(raw.length / 2))
    fs.writeFileSync(file, truncated)
    const snapshotsBefore = registry.listSnapshots('default').length

    const res = registry.restoreSnapshot('default', snapshot.id)
    expect(res.safetySnapshot).toBeNull()
    expect(res.preservedDamagedFile).toMatch(/default\.json\.corrupt-.+\.bak$/)
    expect(fs.readFileSync(res.preservedDamagedFile!)).toEqual(truncated)
    expect(res.restoredSlot.artifactCount).toBe(3)
    expect(registry.openSlot('default').db.arts.values).toHaveLength(3)
    expect(registry.inspectSlotFile('default').kind).toBe('ok')
    // No pre_rollback snapshot of the unreadable file was attempted.
    expect(registry.listSnapshots('default')).toHaveLength(snapshotsBefore)
  })

  test('a missing file is written again from the snapshot', () => {
    const { registry, snapshot, file } = seeded()
    fs.unlinkSync(file)
    const res = registry.restoreSnapshot('default', snapshot.id)
    expect(res.safetySnapshot).toBeNull()
    expect(res.preservedDamagedFile).toBeUndefined()
    expect(registry.openSlot('default').db.arts.values).toHaveLength(3)
  })

  test('a healthy slot still gets its pre_rollback safety snapshot', () => {
    const { registry, snapshot } = seeded()
    const res = registry.restoreSnapshot('default', snapshot.id)
    expect(res.safetySnapshot?.reason).toBe('pre_rollback')
    expect(res.preservedDamagedFile).toBeUndefined()
  })

  test('a broken snapshot is rejected before the damaged file is touched', () => {
    const { root, registry, snapshot, file } = seeded()
    const gz = path.join(root, 'snapshots', 'default', `${snapshot.id}.json.gz`)
    fs.writeFileSync(gz, 'not gzip')
    fs.writeFileSync(file, '{broken')
    expect(() => registry.restoreSnapshot('default', snapshot.id)).toThrow()
    expect(fs.readFileSync(file, 'utf8')).toBe('{broken')
    expect(fs.readdirSync(path.dirname(file)).some((n) => n.includes('.corrupt-'))).toBe(false)
  })

  test('the constructor still refuses a corrupt file, so nothing treats it as empty', () => {
    const { registry, file } = seeded()
    fs.writeFileSync(file, '{broken')
    expect(() => registry.openSlot('default')).toThrow()
    expect(fs.readFileSync(file, 'utf8')).toBe('{broken')
  })
})
