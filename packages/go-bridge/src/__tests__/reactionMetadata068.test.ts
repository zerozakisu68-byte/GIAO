import { createRequire } from 'node:module'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { evaluateFullDamageSheet, getGameNames, getSpecialReactionSkillSpec, listCharacterFormulas,
  registerBetaPack, type CharacterKey, type LiveTeamSnapshotRequest } from '../index'

beforeAll(() => {
  const m = createRequire(import.meta.url)('../../../../beta/pack.cjs')
  registerBetaPack(m?.default?.default ?? m?.default ?? m)
})
afterAll(() => registerBetaPack(null))

test('every native and Beta target carries serializable metadata matching the engine, including aliases and reaction targets', () => {
  let checked = 0, special = 0
  for (const key of Object.keys(getGameNames().characters)) for (const f of listCharacterFormulas(key as CharacterKey)) {
    checked++
    const meta = JSON.parse(JSON.stringify(f)).specialReaction
    expect(meta, `${key}:${f.name} must explicitly include metadata`).not.toBeUndefined()
    if (f.sheet === 'reaction') {
      expect(meta.variant).toBe(f.name)
      expect(f.tag.sheet).toBe('custom')
      special++
    } else {
      const expected = getSpecialReactionSkillSpec(f.tag, 6)
      expect(meta, `${key}:${f.name}`).toEqual(expected)
      if (expected) special++
    }
  }
  expect(checked).toBeGreaterThan(2500)
  expect(special).toBeGreaterThan(60)
  console.log('REACTION_METADATA_AUDIT', { checked, special })
})

for (const c of [0, 6]) test(`full damage sheet resolves Nefer reaction metadata at C${c}`, () => {
  const r: LiveTeamSnapshotRequest = {
    character: { key: 'Nefer', level: 90, ascension: 6, constellation: c, talent: { auto: 10, skill: 10, burst: 10 } },
    weapon: { key: 'ApprenticesNotes', level: 1, ascension: 0, refinement: 1, location: '', lock: false }, artifacts: [],
    targetTag: listCharacterFormulas('Nefer').find(f => f.name === 'skill_nefer2Dmg')!.tag,
  }
  const sheet = evaluateFullDamageSheet(r)
  const second = sheet.formulas.find(f => f.name === 'skill_nefer2Dmg')!
  expect(second).toBeDefined()
  expect(second.specialReaction?.variant ?? null).toBe(c === 6 ? 'lunarbloom' : null)
  for (const f of sheet.formulas) expect(Boolean(f.specialReaction)).toBe(f.isSpecialReaction)
})
