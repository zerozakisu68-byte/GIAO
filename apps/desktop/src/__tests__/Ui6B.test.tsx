import React, { useState } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { getGameNames, type FormulaTargetOption } from '@giao/go-bridge'
import { TeamBuffStudio, type TeamMemberState } from '../components/optimizer/TeamBuffStudio'
import { formatFormulaDisplayName } from '../components/pickers/FormulaPickerModal'
import { getShortStatName } from '../utils/gameDisplay'

afterEach(cleanup)

test('teammate configuration folds without resetting edited talents or remounting controls', () => {
  const viewEquipment = vi.fn()
  const initial: TeamMemberState = { charKey: 'Bennett', level: 90, ascension: 6, constellation: 6, talentAuto: 6, talentSkill: 9, talentBurst: 10, weaponKey: 'FavoniusSword', weaponLevel: 90, refinement: 5, set4: '', useDbEquipment: true }
  function Harness() {
    const [mate, setMate] = useState(initial)
    return <TeamBuffStudio locale="chs" gameNames={getGameNames()} condCatalog={null} focusedSlot={0} focusedMember={{ ...initial, charKey: 'Diluc' }} activeMainSets={[]} teammateSlots={[{ slotIdx: 1, displayNumber: 1, member: mate, dbArtCount: 5 }]} condValues={{}} buffImpacts={{}} customBuffs={{}} onCondChange={vi.fn()} onCustomBuffChange={vi.fn()} onFocusSlot={vi.fn()} onPickSlotChar={vi.fn()} onRemoveSlot={vi.fn()} onUpdateSlot={(_, patch) => setMate(prev => ({ ...prev, ...patch }))} onPickSlotWeapon={vi.fn()} onViewEquipment={viewEquipment} onSyncSlotFromDb={vi.fn()} />
  }
  const { container } = render(<Harness />)
  const details = container.querySelector('details[data-teammate-config]') as HTMLDetailsElement
  const summary = details.querySelector('summary')!
  expect(details.open).toBe(false)
  expect(container.querySelector('.team-member-identity')).toHaveTextContent('C6')
  expect(container.querySelector('.team-member-identity')).toHaveTextContent('Lv.90')
  expect(summary).toHaveTextContent('A/E/Q 6/12/13')
  fireEvent.click(screen.getByText('查看圣遗物'))
  expect(viewEquipment).toHaveBeenCalledWith(1)
  fireEvent.click(summary)
  expect(details.open).toBe(true)
  const talent = screen.getByLabelText('班尼特 E')
  fireEvent.change(talent, { target: { value: '8' } })
  expect(summary).toHaveTextContent('A/E/Q 6/11/13')
  fireEvent.click(summary)
  expect(details.open).toBe(false)
  fireEvent.click(summary)
  expect(screen.getByLabelText('班尼特 E')).toBe(talent)
  expect(talent).toHaveValue('8')
})

test('generic damage fallbacks and compact element labels are localized without changing formula identity', () => {
  const formula = { sheet: 'UnknownSheet', name: 'burst_dmg', category: 'character', group: 'burst', dim: 'dmg' } as FormulaTargetOption
  expect(formatFormulaDisplayName(formula, null, 'chs')).toBe('元素爆发伤害')
  expect(formula.name).toBe('burst_dmg')
  expect(getShortStatName(getGameNames(), 'pyro_dmg_', 'chs')).toBe('火伤')
  expect(getShortStatName(getGameNames(), 'pyro_dmg_', 'en')).toBe('Pyro DMG')
})
