import React from 'react'
import { createRequire } from 'node:module'
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { getGameNames, getSpecialReactionSkillSpec, listCharacterFormulas, registerBetaPack, type CharacterKey } from '@giao/go-bridge'
import { FormulaPickerModal } from '../components/pickers/FormulaPickerModal'
import { formatSpecialReactionBadgeText, getSpecialReactionDisplayMeta } from '../utils/specialReactionMeta'

beforeAll(() => {
  const m = createRequire(import.meta.url)('../../../../beta/pack.cjs')
  registerBetaPack(m?.default?.default ?? m?.default ?? m)
})
afterAll(() => registerBetaPack(null))
afterEach(cleanup)

test('all displayed classifications match the engine at every constellation, with no second skill-name whitelist', () => {
  for (const key of Object.keys(getGameNames().characters)) for (const f of listCharacterFormulas(key as CharacterKey)) {
    for (let c = 0; c <= 6; c++) {
      const expected = f.sheet === 'reaction' ? f.name : getSpecialReactionSkillSpec(f.tag, c)?.variant ?? null
      const actual = getSpecialReactionDisplayMeta(f.specialReaction, c)
      expect(actual?.variant ?? null, `${key}:${f.name}:C${c}`).toBe(expected)
      if (actual) {
        expect(formatSpecialReactionBadgeText(actual, 'chs', true)).toContain(actual.chsBadge)
        expect(formatSpecialReactionBadgeText(actual, 'en', true)).toContain(actual.enBadge)
      }
    }
  }
})

for (const [key, name, badge] of [
  ['Zibai', 'skill_stride2FirstDmg', '月结晶'], ['Sandrone', 'charged_beamSsDmg', '星扩散'],
  ['Sandrone', 'c4', '星超导'], ['Sandrone', 'c4_ssDmg', '星扩散'],
  ['Sandrone', 'c6_dmg2', '星超导'], ['Sandrone', 'c6_ssDmg', '星扩散'],
] as const) test(`${key}:${name} renders its previously missing reaction badge`, () => {
  const f = listCharacterFormulas(key).find(f => f.name === name)!
  render(<FormulaPickerModal open locale="chs" gameNames={null} characterLabel={key} constellation={6}
    formulas={[f]} selectedId="" onSelect={vi.fn()} onClose={vi.fn()} />)
  expect(screen.getByText(new RegExp(`${badge} ·`))).toBeInTheDocument()
})

test('Nefer ordinary second hit is not mislabeled as Lunar-Bloom before C6, including a live C6 change', () => {
  const f = listCharacterFormulas('Nefer').find(f => f.name === 'skill_nefer2Dmg')!
  const props = { open: true, locale: 'chs' as const, gameNames: null, characterLabel: '奈芙尔', formulas: [f], selectedId: '', onSelect: vi.fn(), onClose: vi.fn() }
  const { rerender } = render(<FormulaPickerModal {...props} constellation={0} />)
  expect(screen.queryByText(/月绽放 ·/)).toBeNull()
  rerender(<FormulaPickerModal {...props} constellation={6} />)
  expect(screen.getByText(/月绽放 ·/)).toBeInTheDocument()
})

test('ordinary Kinich first cannon is not given a special-reaction badge', () => {
  const f = listCharacterFormulas('Kinich').find(f => f.name === 'skill_cannonFirstDmg')!
  expect(f.specialReaction).toBeNull()
  expect(getSpecialReactionDisplayMeta(f.specialReaction, 6)).toBeNull()
})
