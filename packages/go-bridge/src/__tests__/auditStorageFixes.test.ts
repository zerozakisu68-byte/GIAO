import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { applyArtifactDiff, computeArtifactDiff, DatabaseRegistry, type IArtifact, type SavedCharacterBuild } from '../index'

const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true }) })
function registry() { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'giao-audit-fixes-')); roots.push(root); return new DatabaseRegistry(root) }
const artifact: IArtifact = { setKey: 'GladiatorsFinale', slotKey: 'flower', rarity: 5, level: 0, mainStatKey: 'hp', location: '', lock: false,
  substats: [{ key: 'critRate_', value: 3.9 }, { key: 'critDMG_', value: 7.8 }, { key: 'atk_', value: 5.8 }] }
const build = (flower = ''): Omit<SavedCharacterBuild, 'id' | 'updatedAt'> => ({ name: 'Saved build', charKey: 'Diluc', weaponKey: 'DullBlade', weaponLevel: 1, refinement: 1,
  artifactIds: { flower, plume: '', sands: '', goblet: '', circlet: '' } })

test('merge import resolves both new and unchanged incoming artifacts to the actual inventory IDs', () => {
  const reg = registry(), { db } = reg.openSlot()
  const existing = db.arts.new(artifact)
  const diff = computeArtifactDiff(db.arts.values, [artifact, { ...artifact, setKey: 'WanderersTroupe' }])
  const map = new Map<number, string>()
  applyArtifactDiff(db, diff, {}, (index, id) => map.set(index, id))
  expect(map.get(0)).toBe(existing)
  expect(map.get(1)).not.toBe(existing)
  expect(db.arts.get(map.get(1))?.setKey).toBe('WanderersTroupe')
  const excluded = computeArtifactDiff(db.arts.values, [{ ...artifact, setKey: 'NoblesseOblige' }])
  const seen: string[] = []
  applyArtifactDiff(db, excluded, { excludedDiffIds: excluded.items.map(i => i.diffId) }, (_index, id) => seen.push(id))
  expect(seen).toEqual([])
})

test('GOOD roundtrip remaps gaps, avoids wrong-item references, and remaps Beta wearing relationships', () => {
  const reg = registry(), { db, storage, slotId } = reg.openSlot()
  const removed = db.arts.new(artifact), saved = db.arts.new({ ...artifact, level: 4 }), other = db.arts.new({ ...artifact, level: 8 })
  db.arts.remove(removed); reg.saveSlot(slotId, db, storage); reg.saveBuild(build(saved))
  reg.setLiveArtBetaLocation(slotId, saved, 'TestBetaCharacter')
  const exported = reg.exportGOOD()
  exported.giao!.builds.push({ ...build('missing_artifact'), id: 'missing', updatedAt: new Date().toISOString() })
  const imported = reg.importGOODIntoNewSlot(JSON.parse(JSON.stringify(exported)))
  const after = reg.openSlot(imported.slot.id).db, builds = reg.listBuilds(imported.slot.id)
  expect(saved).not.toBe(after.arts.values.find(a => a.level === 4)!.id)
  expect(after.arts.get(builds[0]!.artifactIds.flower)?.level).toBe(4)
  expect(after.arts.get(builds[0]!.artifactIds.flower)?.level).not.toBe(8)
  expect(builds[1]!.artifactIds.flower).toBe('')
  const beta = reg.getSlotBetaOverlay(imported.slot.id)
  expect(beta.liveArtLocations[builds[0]!.artifactIds.flower]).toBe('TestBetaCharacter')
  expect(db.arts.get(other)?.level).toBe(8)
})

test('damaged build files cannot be overwritten by save/delete/export/snapshot; rollback preserves original bytes', () => {
  const reg = registry(); reg.saveBuild(build())
  const snapshot = reg.createSnapshot('default', 'valid')
  const file = reg.buildsFilePath('default')
  for (const broken of ['{broken', '{}', '[null]', '[{"id":"bad","name":"bad"}]']) {
    fs.writeFileSync(file, broken)
    expect(() => reg.listBuilds()).toThrow('原文件已保留')
    expect(() => reg.saveBuild(build())).toThrow()
    expect(() => reg.deleteBuild('anything')).toThrow()
    expect(() => reg.exportGOOD()).toThrow()
    expect(() => reg.createSnapshot('default')).toThrow()
    expect(fs.readFileSync(file, 'utf8')).toBe(broken)
  }
  const damaged = fs.readFileSync(file, 'utf8')
  reg.restoreSnapshot('default', snapshot.id)
  expect(reg.listBuilds()[0]!.name).toBe('Saved build')
  const backup = fs.readdirSync(path.dirname(file)).find(f => f.startsWith(path.basename(file) + '.corrupt-'))!
  expect(fs.readFileSync(path.join(path.dirname(file), backup), 'utf8')).toBe(damaged)
})

test('damaged Beta data cannot be silently deleted by an ordinary artifact update; rollback preserves the broken file', () => {
  const reg = registry(); const snapshot = reg.createSnapshot('default', 'valid')
  const file = reg.betaOverlayFilePath('default')
  for (const broken of ['{broken', 'null', '{}', '{"artifacts":[null],"characters":[],"weapons":[],"liveArtLocations":{}}']) {
    fs.writeFileSync(file, broken)
    expect(() => reg.getSlotBetaOverlay()).toThrow('原文件已保留')
    expect(() => reg.setLiveArtBetaLocation('default', 'artifact_0', '')).toThrow()
    expect(() => reg.exportGOOD()).toThrow()
    expect(() => reg.createSnapshot('default')).toThrow()
    expect(fs.readFileSync(file, 'utf8')).toBe(broken)
  }
  const damaged = fs.readFileSync(file, 'utf8')
  reg.restoreSnapshot('default', snapshot.id)
  expect(reg.getSlotBetaOverlay().artifacts).toEqual([])
  const backup = fs.readdirSync(path.dirname(file)).find(f => f.startsWith(path.basename(file) + '.corrupt-'))!
  expect(fs.readFileSync(path.join(path.dirname(file), backup), 'utf8')).toBe(damaged)
})
