import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { getGameNames, type ICachedArtifact } from '@giao/go-bridge'
import { computeStripCells, type StripStats } from '../components/optimizer/ResultStatsStrip'
import { ResultAlternativesList, formatGapToBest } from '../components/optimizer/ResultAlternativesList'
import { ResultGainBar } from '../components/optimizer/ResultBuildSummary'

const base = {
  hp: 20000, atk: 1500, def: 800, eleMas: 100, enerRech_: 1.2, critRate_: 0.6, uncappedCritRate_: 0.6, critDMG_: 1.5, hydro_dmg_: 0.466,
} as unknown as StripStats

test('098 stats strip: flat stats compare at whole units, percents at 0.1 pp, sub-precision changes read as a dash', () => {
  const next = { ...base, hp: 20000.4, atk: 1720, enerRech_: 1.1, critRate_: 1, uncappedCritRate_: 1.05, hydro_dmg_: 0.4664 } as unknown as StripStats
  const cells = Object.fromEntries(computeStripCells(next, base, 'hydro', 'chs').map((c) => [c.key, c]))
  expect(cells.hp).toMatchObject({ value: '20,000', delta: '—', tone: 'flat' })
  expect(cells.atk).toMatchObject({ value: '1,720', delta: '+220', tone: 'up' })
  expect(cells.enerRech_).toMatchObject({ value: '110.0%', delta: '−10.0', tone: 'down' })
  // Uncapped crit is what the build actually carries.
  expect(cells.critRate_).toMatchObject({ value: '105.0%', delta: '+45.0', tone: 'up' })
  expect(cells.hydro_dmg_).toMatchObject({ label: '水元素伤害', delta: '—' })
  expect(computeStripCells(next, null, 'hydro', 'en').every((c) => c.delta === null && c.tone === null)).toBe(true)
})

test('098 alternatives: the hero build is left out, shared pieces are greyed and a row selects its build', () => {
  const art = (id: string, slotKey: string): ICachedArtifact => ({ id, setKey: 'GoldenTroupe', slotKey, rarity: 5, level: 20, mainStatKey: 'hp', substats: [] } as unknown as ICachedArtifact)
  const arts = [art('a1', 'flower'), art('a2', 'plume'), art('a3', 'sands'), art('a4', 'goblet'), art('a5', 'circlet'), art('b5', 'circlet')]
  const ids = { flower: 'a1', plume: 'a2', sands: 'a3', goblet: 'a4', circlet: 'a5' }
  const builds = [
    { rank: 1, targetValue: 2000, artifactIds: ids, setCounts: { GoldenTroupe: 5 } },
    { rank: 2, targetValue: 1990, artifactIds: { ...ids, circlet: 'b5' }, setCounts: { GoldenTroupe: 5 } },
  ]
  const onSelect = vi.fn()
  render(
    <ResultAlternativesList
      builds={builds}
      selectedRank={1}
      onSelect={onSelect}
      artById={new Map(arts.map((a) => [a.id, a]))}
      gameNames={getGameNames()}
      locale="chs"
      renderApply={() => <button type="button">应用</button>}
    />,
  )
  expect(screen.queryByRole('button', { name: '查看方案 #1' })).toBeNull()
  const row = screen.getByRole('button', { name: '查看方案 #2' })
  expect(row.querySelectorAll('img[data-same="true"]')).toHaveLength(4)
  expect(screen.getByText('−0.5%')).toBeInTheDocument()
  fireEvent.click(row)
  expect(onSelect).toHaveBeenCalledWith(2)
  expect(formatGapToBest(2000, 2000)).toBe('±0.0%')
})

test('098 gain bar hides without a current build and scales both bars to the larger value', () => {
  const { container, rerender } = render(<ResultGainBar value={2000} baselineValue={null} locale="chs" />)
  expect(container.firstChild).toBeNull()
  rerender(<ResultGainBar value={2000} baselineValue={1000} locale="chs" />)
  expect(container.querySelector<HTMLElement>('.result-gain-bar-result')!.style.width).toBe('100%')
  expect(container.querySelector<HTMLElement>('.result-gain-bar-current')!.style.width).toBe('50%')
})
