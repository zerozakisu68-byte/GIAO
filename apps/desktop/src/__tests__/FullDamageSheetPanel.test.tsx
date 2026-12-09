import React from 'react'
import { afterEach, expect, test } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { getGameNames, type ICachedArtifact } from '@giao/go-bridge'
import { FullDamageSheetPanel } from '../components/optimizer/FullDamageSheetPanel'
afterEach(cleanup)
test('keeps the goblet main-stat value separate and non-shrinking in a narrow card', () => {
  const art: ICachedArtifact = { id: 'pyro-cup', setKey: 'EmblemOfSeveredFate', slotKey: 'goblet', rarity: 5, level: 20, mainStatKey: 'pyro_dmg_', mainStatVal: 46.6, location: '', lock: false, substats: [], unactivatedSubstats: [] }
  render(<FullDamageSheetPanel locale="chs" gameNames={getGameNames()} charKey="Arlecchino" mainElement="pyro" weaponKey="FavoniusLance" weaponLevel={90} refinement={1} equippedArtifacts={[art]} sheet={null} loading={false} critMode="avg" activeTargetIds={new Set()} />)
  const value = screen.getByText('46.6%')
  const line = value.parentElement!
  expect(value).toHaveClass('shrink-0', 'font-mono', 'tabular-nums')
  expect(value).not.toHaveClass('truncate')
  expect(line).toHaveClass('flex', 'items-baseline', 'justify-between')
  expect(line).not.toHaveClass('truncate')
  expect(value.previousElementSibling).toHaveTextContent('火元素伤害加成')
  expect(value.previousElementSibling).toHaveClass('truncate')
})
