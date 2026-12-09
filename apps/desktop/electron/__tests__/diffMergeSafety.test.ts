// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { DatabaseRegistry, applyArtifactDiff, computeArtifactDiff, type IArtifact } from '@giao/go-bridge'
import { DiffOriginGuard, guardInventoryMutation, diffDomainsForImport, inventoryDomainsForChannel } from '../diffOriginGuard'
const dirs: string[] = []
afterEach(() => { for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true }) })
const artifact: IArtifact = { setKey: 'GladiatorsFinale', slotKey: 'flower', rarity: 5, level: 0, mainStatKey: 'hp', substats: [{ key: 'critRate_', value: 3.9 }, { key: 'critDMG_', value: 7.8 }, { key: 'atk_', value: 5.8 }], location: '', lock: false }
function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'giao-merge-safety-')); dirs.push(dir)
  const registry = new DatabaseRegistry(dir), guard = new DiffOriginGuard(() => registry.getActiveSlotId())
  return { registry, guard, ...registry.openSlot() }
}
test('a consumed merge adds once and a replay is rejected before any second write', () => {
  const { db, guard } = fixture()
  const diff = guard.bind(computeArtifactDiff(db.arts.values, [artifact]), guard.capture())
  const merge = () => { guard.consume(diff); return applyArtifactDiff(db, diff, {}) }
  expect(merge().added).toBe(1)
  expect(() => merge()).toThrow('库存已变化')
  expect(db.arts.values).toHaveLength(1)
})
test('editing inventory invalidates a preview and prevents overwriting the manual edit', () => {
  const { db, guard } = fixture(), id = db.arts.new(artifact)
  const diff = guard.bind(computeArtifactDiff(db.arts.values, [{ ...artifact, lock: true }]), guard.capture())
  const edit = guardInventoryMutation(guard, () => db.arts.set(id, { ...artifact, astralMark: true }))
  edit()
  expect(() => { guard.consume(diff); applyArtifactDiff(db, diff, {}) }).toThrow('库存已变化')
  expect(db.arts.get(id)?.astralMark).toBe(true)
  expect(db.arts.get(id)?.lock).toBe(false)
})
test('failed or partially written operations also reject old previews; rechecking produces a usable preview', () => {
  const { db, guard } = fixture(), origin = guard.capture()
  expect(() => guardInventoryMutation(guard, () => { db.arts.new(artifact); throw Error('disk error') })()).toThrow('disk error')
  expect(() => guard.assert(origin)).toThrow('库存已变化')
  guard.assert(guard.bind(computeArtifactDiff(db.arts.values, [artifact]), guard.capture()))
})

test('OCR preview survives character and weapon writes, but artifact changes still invalidate it', () => {
  const { db, guard } = fixture()
  const diff = guard.bind(computeArtifactDiff(db.arts.values, [artifact]), guard.capture())
  guardInventoryMutation(guard, () => {}, inventoryDomainsForChannel('char:upsert'))()
  guardInventoryMutation(guard, () => {}, inventoryDomainsForChannel('wep:upsert'))()
  guard.assert(diff)
  guardInventoryMutation(guard, () => {}, inventoryDomainsForChannel('art:batchUpdate'))()
  expect(() => guard.assert(diff)).toThrow('库存已变化')
})

test('GOOD previews watch only the incoming domains, including changes while selecting a file', () => {
  const { db, guard } = fixture(), origin = guard.capture()
  const raw = computeArtifactDiff(db.arts.values, [artifact])
  const chars = guard.bind(raw, origin, diffDomainsForImport({ characters: [{}] }))
  const weapons = guard.bind(raw, origin, diffDomainsForImport({ weapons: [{}] }))
  guardInventoryMutation(guard, () => {}, ['characters'])()
  expect(() => guard.assert(chars)).toThrow()
  guard.assert(weapons)
  expect(() => guard.bind(raw, origin, diffDomainsForImport({ characters: [{}] }))).toThrow()
  guardInventoryMutation(guard, () => {}, ['weapons'])()
  expect(() => guard.assert(weapons)).toThrow()
})

test('capture watches all domains; equip and Beta cleanup invalidate every affected preview', () => {
  const { db, guard } = fixture()
  const diff = guard.bind(computeArtifactDiff(db.arts.values, [artifact]), guard.capture(['artifacts', 'characters', 'weapons']))
  guardInventoryMutation(guard, () => {}, ['characters'])()
  expect(() => guard.assert(diff)).toThrow()
  for (const channel of ['art:applyBuild', 'db:clearBeta']) {
    const origin = guard.capture(['artifacts', 'characters', 'weapons'])
    guardInventoryMutation(guard, () => {}, inventoryDomainsForChannel(channel))()
    expect(() => guard.assert(origin)).toThrow()
  }
  expect(() => inventoryDomainsForChannel('unregistered-write')).toThrow('Unknown')
})

test('server-required domains cannot be downgraded by preview metadata; consuming still rejects a replay', () => {
  const { db, guard } = fixture(), origin = guard.capture()
  const diff = guard.bind(computeArtifactDiff(db.arts.values, [artifact]), origin, ['artifacts', 'characters'])
  guardInventoryMutation(guard, () => {}, ['characters'])()
  expect(() => guard.assert({ ...diff, sourceDomains: ['artifacts'] }, ['artifacts', 'characters'])).toThrow()
  const current = guard.bind(computeArtifactDiff(db.arts.values, [artifact]), guard.capture())
  guard.consume(current)
  expect(() => guard.consume(current)).toThrow()
})
