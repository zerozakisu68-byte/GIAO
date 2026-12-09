// @vitest-environment node
import { expect, test } from 'vitest'
import type { InvestmentRow } from '@giao/go-bridge'
import { compareInvestmentRows, leadingRows } from '../investmentLeaders'

function rows(count: number): InvestmentRow[] {
  let seed = 7
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  return Array.from({ length: count }, (_, i) => {
    const kind = i % 4
    const replacementIndex = kind === 0 ? undefined : kind - 1
    return {
      id: `r${(i * 7919) % count}`,
      constellations: [0, 0, 0, 0], weapons: [false, false, false, false],
      cost: Math.floor(rand() * 3),
      // Coarse values force many ties, so cost and id ordering matter.
      value: rand() < 0.05 ? null : Math.floor(rand() * 20),
      ...(replacementIndex === undefined ? {} : rand() < 0.5
        ? { replacedSlot: 1 as const, replacementIndex }
        : { teamSelections: [{ slotIndex: 2 as const, replacementIndex }, { slotIndex: 3 as const, replacementIndex: (replacementIndex + 1) % 3 }] }),
    }
  })
}

test('incremental leading rows equal the full sort of every view', () => {
  const all = rows(2000)
  const leaders = leadingRows(10)
  for (const row of all) leaders.offer(row)
  const sorted = [...all].sort(compareInvestmentRows)
  const expected = new Set(sorted.slice(0, 10).map(r => r.id))
  for (const keep of [
    (r: InvestmentRow) => !r.teamSelections?.length && r.replacedSlot === undefined,
    ...[0, 1, 2].map(i => (r: InvestmentRow) => r.replacementIndex === i || !!r.teamSelections?.some(s => s.replacementIndex === i)),
  ]) for (const r of sorted.filter(keep).slice(0, 10)) expected.add(r.id)
  expect(new Set(leaders.rows().map(r => r.id))).toEqual(expected)
})
