import fs from 'node:fs'
import path from 'node:path'
import React from 'react'
import { afterEach, expect, test } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { getCondCatalog, getGameNames, listCharacterFormulas, type InvestmentRequest } from '@giao/go-bridge'
import { InvestmentConditionsSummary } from '../components/optimizer/InvestmentConditionsSummary'
import { rarityTextClass } from '../utils/gameDisplay'

afterEach(cleanup)

const src = path.resolve(__dirname, '..')
const read = (rel: string) => fs.readFileSync(path.resolve(src, rel), 'utf8')

test('stars take their rarity colour; 5★ stays champagne gold', () => {
  expect(rarityTextClass(5)).toBe('text-giao-rarity-5')
  expect(rarityTextClass(4)).toBe('text-giao-rarity-4')
  expect(rarityTextClass(3)).toBe('text-giao-rarity-3')
})

test('warning orange is no longer used to highlight plain data', () => {
  // Every orange use in these files was a highlight (level, stars, main stat, baseline value, entry icon, lock icon).
  for (const rel of [
    'components/optimizer/WeaponCompareModal.tsx',
    'components/optimizer/EquipmentDetailsModal.tsx',
    'components/optimizer/ExtremePanelPanel.tsx',
    'components/optimizer/MainStatCompareModal.tsx',
    'components/optimizer/BuffToggleCard.tsx',
    'pages/ArtifactsPage.tsx',
  ]) {
    expect(read(rel), rel).not.toMatch(/text-giao-warning/)
  }
  // The replacement picker keeps orange only for its notice line.
  expect(read('components/optimizer/ArtifactReplacementPicker.tsx').match(/text-giao-warning/g)).toHaveLength(1)
  // An upgraded artifact in the scan diff is a normal change, not a warning.
  const scanner = read('pages/ScannerPage.tsx')
  expect(scanner).toMatch(/case 'upgraded':\s*return 'bg-giao-silver\/10 text-giao-silver border-giao-silver\/30'/)
})

function request(): InvestmentRequest {
  const live = { character: { key: 'HuTao' as const, level: 90, ascension: 6 as const, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }, weapon: { key: 'StaffOfHoma' as const, level: 90, ascension: 6 as const, refinement: 1 as const, location: '' as const, lock: false }, artifacts: [], targetTag: listCharacterFormulas('HuTao').find((f) => f.name === 'charged')!.tag, critMode: 'avg' as const, reaction: 'vaporize' as const }
  return { mode: 'quick', budget: 4, members: [{ enabled: true, maxConstellation: 6, selectedConstellations: [1] }], live, optimization: { ...live, weapon: { ...live.weapon, id: 'w' }, allArtifacts: [], minLevel: 16 } } as InvestmentRequest
}

test('the investment baseline is plain data, and orange only when no build meets the constraints', () => {
  const { rerender } = render(<InvestmentConditionsSummary request={request()} value={85424} gameNames={getGameNames()} catalog={getCondCatalog()} locale="chs" />)
  const value = screen.getByText('85,424')
  expect(value).toHaveClass('text-giao-text')
  expect(value).not.toHaveClass('text-giao-warning')
  rerender(<InvestmentConditionsSummary request={request()} value={null} gameNames={getGameNames()} catalog={getCondCatalog()} locale="chs" />)
  expect(screen.getByText('无满足当前限制的配装')).toHaveClass('text-giao-warning')
})
