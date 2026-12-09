import React from 'react'
import { render } from '@testing-library/react'
import { expect, test } from 'vitest'
import { ArtifactRollPips } from '../components/common/ArtifactRollPips'
import { hasRvCeiling, matchRvPreset, remainingUpgrades, substatRollTitle } from '../utils/artifactRv'

test('remaining upgrades follow the rarity cap: one substat roll every 4 levels', () => {
  expect(remainingUpgrades(20, 5)).toBe(0)
  expect(remainingUpgrades(16, 5)).toBe(1)
  expect(remainingUpgrades(0, 5)).toBe(5)
  expect(remainingUpgrades(3, 5)).toBe(5)
  expect(remainingUpgrades(16, 4)).toBe(0)
  expect(remainingUpgrades(12, 4)).toBe(1)
})

test('the RV ceiling is hidden on maxed artifacts and when it cannot rise', () => {
  // Maxed: ceiling equals current, so it says nothing.
  expect(hasRvCeiling({ currentRV: 412, maxRV: 412 }, 20, 5)).toBe(false)
  expect(hasRvCeiling({ currentRV: 300, maxRV: 700 }, 8, 5)).toBe(true)
  // Upgrades left but none of them could add useful RV.
  expect(hasRvCeiling({ currentRV: 120, maxRV: 120.2 }, 8, 5)).toBe(false)
})

test('presets are matched regardless of order; a custom selection matches none', () => {
  expect(matchRvPreset(['atk_', 'critDMG_', 'critRate_'])?.chs).toBe('攻击双暴')
  expect(matchRvPreset(['critRate_', 'critDMG_', 'atk_', 'enerRech_'])).toBeNull()
})

test('pip hover text says how many rolls and whether they count toward RV', () => {
  expect(substatRollTitle('暴击率', 3, true, 'chs')).toBe('暴击率 · 3 个词条（初始 1 + 强化 2）· 计入 RV')
  expect(substatRollTitle('DEF', 1, false, 'en')).toBe('DEF · 1 roll (1 initial + 0 upgrades) · not counted (not a useful substat)')
  const { container } = render(<ArtifactRollPips rolls={3} useful title="说明" />)
  expect(container.firstElementChild).toHaveAttribute('title', '说明')
  const sample = render(<ArtifactRollPips rolls={2} title="" />).container.firstElementChild
  expect(sample).toHaveAttribute('aria-hidden', 'true')
  expect(sample).not.toHaveAttribute('title')
})
