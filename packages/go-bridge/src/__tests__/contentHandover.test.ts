import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, test } from 'vitest'
import type { ICachedArtifact, ICachedCharacter, ICachedWeapon } from '@genshin-optimizer/gi/db'
import type { IArtifact } from '@genshin-optimizer/gi/good'
import { allArtifactSetKeys, allCharacterKeys, allWeaponKeys } from '@genshin-optimizer/gi/consts'
import { DatabaseRegistry, type SavedTeamPreset } from '../index'

const roots: string[] = []
afterEach(() => { for (const p of roots.splice(0)) fs.rmSync(p, { recursive: true, force: true }) })

const art = (setKey: string, slotKey: string, location: string): IArtifact => ({
  setKey, slotKey, location, rarity: 5, level: 20, mainStatKey: slotKey === 'flower' ? 'hp' : slotKey === 'plume' ? 'atk' : 'hp_', lock: false,
  substats: [{ key: 'critRate_', value: 3.9 }, { key: 'critDMG_', value: 7.8 }, { key: 'atk_', value: 5.8 }, { key: 'eleMas', value: 23 }],
} as unknown as IArtifact)

// Simulates content that used to be built in and that GO now ships officially: the overlay holds
// official GO keys (Nahida / A Thousand Floating Dreams / Deepwood Memories) while the built-in
// content still claims only Danica + Epochal Advent.
const activeKeys = { characters: new Set(['Danica']), weapons: new Set<string>(), artifactSets: new Set(['EpochalAdvent']) }

test('content GO now supports moves from the overlay into the main database, remapping saved artifact ids', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'giao-handover-')); roots.push(root)
  const registry = new DatabaseRegistry(root)
  const { db, storage } = registry.openSlot('default')
  const liveOnNahida = db.arts.new(art('GladiatorsFinale', 'flower', ''))
  registry.saveSlot('default', db, storage)

  registry.saveSlotBetaOverlay('default', {
    characters: [
      { key: 'Nahida', level: 90, ascension: 6, constellation: 2, talent: { auto: 6, skill: 10, burst: 9 } } as unknown as ICachedCharacter,
      { key: 'Danica', level: 80, ascension: 5, constellation: 0, talent: { auto: 1, skill: 1, burst: 1 } } as unknown as ICachedCharacter,
    ],
    weapons: [
      { id: 'beta_wep_a', key: 'AThousandFloatingDreams', level: 90, ascension: 6, refinement: 1, location: 'Nahida', lock: true } as unknown as ICachedWeapon,
      { id: 'beta_wep_b', key: 'TorrentsOfSpring', level: 90, ascension: 6, refinement: 1, location: 'Danica', lock: false } as unknown as ICachedWeapon,
    ],
    artifacts: [
      { ...art('DeepwoodMemories', 'plume', 'Nahida'), id: 'beta_art_deepwood_nahida' } as unknown as ICachedArtifact,
      { ...art('DeepwoodMemories', 'sands', 'Danica'), id: 'beta_art_deepwood_danica' } as unknown as ICachedArtifact,
      { ...art('EpochalAdvent', 'goblet', 'Nahida'), id: 'beta_art_epochal' } as unknown as ICachedArtifact,
      { ...art('DeepwoodMemories', 'circlet', ''), mainStatKey: 'not_a_stat', id: 'beta_art_rejected' } as unknown as ICachedArtifact,
    ],
    liveArtLocations: { [liveOnNahida]: 'Nahida' },
  })
  registry.saveBuild({ name: 'Nahida build', charKey: 'Nahida', weaponKey: 'AThousandFloatingDreams', weaponLevel: 90, refinement: 1,
    artifactIds: { flower: liveOnNahida, plume: 'beta_art_deepwood_nahida', sands: '', goblet: 'beta_art_epochal', circlet: '' } }, 'default')
  registry.saveTeam({ name: 't', excludeArtifactIds: ['beta_art_deepwood_danica'] } as unknown as SavedTeamPreset, 'default')

  const moved = registry.handOverOfficialContent('default', activeKeys)
  expect(moved).toEqual({ characters: 1, weapons: 1, artifacts: 2, equipped: 1 })

  const after = registry.openSlot('default').db
  expect(after.chars.get('Nahida')).toMatchObject({ constellation: 2, talent: { skill: 10 } })
  const dreams = after.weapons.values.find((w) => w.key === 'AThousandFloatingDreams')!
  expect(dreams).toMatchObject({ location: 'Nahida', lock: true })
  expect(after.arts.get(liveOnNahida)!.location).toBe('Nahida')
  const deepwood = after.arts.values.filter((a) => a.setKey === 'DeepwoodMemories')
  expect(deepwood.map((a) => a.location).sort()).toEqual(['', 'Nahida'])

  const ov = registry.getSlotBetaOverlay('default')
  expect(ov.characters.map((c) => c.key)).toEqual(['Danica'])
  expect(ov.weapons.map((w) => w.id)).toEqual(['beta_wep_b'])
  expect(ov.artifacts.map((a) => a.id)).toEqual(['beta_art_epochal', 'beta_art_rejected'])
  const onDanica = deepwood.find((a) => a.location === '')!
  // An item now in GO but worn by content GO still lacks keeps its holder through the overlay's location map.
  expect(ov.liveArtLocations).toEqual({ [onDanica.id]: 'Danica' })

  const build = registry.listBuilds('default')[0]!
  expect(build.artifactIds.plume).toBe(deepwood.find((a) => a.location === 'Nahida')!.id)
  expect(build.artifactIds.goblet).toBe('beta_art_epochal')
  expect(registry.listTeams('default')[0]!.excludeArtifactIds).toEqual([onDanica.id])
  expect(registry.listSnapshots('default').some((s) => s.reason === 'pre_content_handover')).toBe(true)

  // What GO rejected stays put; later runs retry it without new snapshots or disturbing what already moved.
  const snapshotCount = registry.listSnapshots('default').length
  expect(registry.handOverOfficialContent('default', activeKeys)).toBeNull()
  expect(registry.listSnapshots('default').length).toBe(snapshotCount)
  expect(registry.getSlotBetaOverlay('default').artifacts.map((a) => a.id)).toEqual(['beta_art_epochal', 'beta_art_rejected'])
  expect(registry.openSlot('default').db.arts.values.filter((a) => a.setKey === 'DeepwoodMemories')).toHaveLength(2)
})

test('a slot with only content GO lacks is left untouched', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'giao-handover-')); roots.push(root)
  const registry = new DatabaseRegistry(root)
  const { db, storage } = registry.openSlot('default')
  registry.saveSlot('default', db, storage)
  const overlay = {
    characters: [{ key: 'Danica', level: 80 } as unknown as ICachedCharacter],
    weapons: [],
    artifacts: [{ ...art('EpochalAdvent', 'goblet', 'Danica'), id: 'beta_art_epochal' } as unknown as ICachedArtifact],
    liveArtLocations: {},
  }
  registry.saveSlotBetaOverlay('default', overlay)
  expect(registry.handOverOfficialContent('default', activeKeys)).toBeNull()
  expect(registry.handOverOfficialContent('default', null)).toBeNull()
  expect(registry.getSlotBetaOverlay('default')).toEqual(overlay)
  expect(registry.listSnapshots('default')).toEqual([])
})

test('built-in content claims no key GO already ships (retire it from beta-src when GO adds it)', async () => {
  // Loaded by path so the bridge typecheck stays limited to its own sources.
  const contentEntry = path.resolve(__dirname, '../../../../beta-src/index.ts')
  const { manifest } = ((await import(/* @vite-ignore */ contentEntry)) as { default: { manifest: { characters: string[]; weapons: string[]; artifactSets: string[] } } }).default
  expect(manifest.characters).toContain('Danica')
  const official = new Set<string>([...allCharacterKeys, ...allWeaponKeys, ...allArtifactSetKeys])
  const overlap = [...manifest.characters, ...manifest.weapons, ...manifest.artifactSets].filter((key) => official.has(key))
  // When this fails after a GO update: delete these keys from beta-src (formulas, names, conditions,
  // icons). On next launch GIAO moves users' saved data for them into the main database by itself.
  expect(overlap, `GO now officially ships: ${overlap.join(', ')}`).toEqual([])
})
