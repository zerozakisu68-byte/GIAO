import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { getGameNames, type CondCatalogMap, type ConditionalInput } from '@giao/go-bridge'
import { WeaponPickerModal } from '../components/pickers/WeaponPickerModal'

afterEach(cleanup)
const catalog: CondCatalogMap = { WolfsGravestone: { testPassive: {
  sheet: 'WolfsGravestone', name: 'testPassive', kind: 'weapon', type: 'bool', section: 'weapon', teamBuff: true,
  sectionTitle: { chs: '武器被动', en: 'Weapon passive' }, label: { chs: '武器触发', en: 'Passive active' },
} } }

test('weapon passives are edited before confirmation and existing conditions are restored on reopening', () => {
  const onSelect = vi.fn(), onClose = vi.fn()
  const existing: ConditionalInput[] = [{ src: '0', sheet: 'WolfsGravestone', name: 'testPassive', value: 1 }]
  const props = { open: true, locale: 'chs' as const, gameNames: getGameNames(), weaponType: 'claymore' as const, selectedKey: 'WolfsGravestone' as const, condCatalog: catalog, getConditions: () => existing, onSelect, onClose }
  const { rerender } = render(<WeaponPickerModal {...props} />)
  fireEvent.click(screen.getByText('狼的末路'))
  expect(onSelect).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '已启用' }))
  fireEvent.click(screen.getByText('确认武器与被动'))
  expect(onSelect).toHaveBeenCalledWith('WolfsGravestone', [{ ...existing[0], value: 0 }])
  expect(existing[0]!.value).toBe(1)
  expect(onClose).toHaveBeenCalledOnce()
  rerender(<WeaponPickerModal {...props} open={false} />)
  rerender(<WeaponPickerModal {...props} getConditions={() => [{ ...existing[0]!, value: 0 }]} />)
  fireEvent.click(screen.getByText('狼的末路'))
  expect(screen.getByRole('button', { name: '未启用' })).toBeTruthy()
})

test('backing out of passive settings does not apply a weapon; weapons without conditions select directly', () => {
  const onSelect = vi.fn(), onClose = vi.fn()
  render(<WeaponPickerModal open locale="chs" gameNames={getGameNames()} weaponType="claymore" selectedKey="WolfsGravestone" condCatalog={catalog} onSelect={onSelect} onClose={onClose} />)
  fireEvent.click(screen.getByText('狼的末路'))
  fireEvent.click(screen.getByText('返回武器列表'))
  expect(onSelect).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('训练大剑'))
  expect(onSelect).toHaveBeenCalledWith('WasterGreatsword', [])
  expect(onClose).toHaveBeenCalledOnce()
})

test('a picker opened inside a transformed clipped comparison panel portals to the viewport', () => {
  const onClose=vi.fn()
  render(<section data-testid="clipped-parent" style={{transform:'translateY(0)',overflow:'hidden',height:200}}>
    <WeaponPickerModal open locale="chs" gameNames={getGameNames()} weaponType="polearm" selectedKey="StaffOfHoma" onSelect={()=>{}} onClose={onClose}/>
  </section>)
  const dialog=screen.getByRole('dialog',{name:'选择武器'})
  expect(screen.getByTestId('clipped-parent').contains(dialog)).toBe(false)
  expect(dialog.parentElement?.parentElement).toBe(document.body)
  expect(dialog).toHaveClass('max-h-[82vh]','min-h-0')
  expect(screen.getByText('护摩之杖')).toBeInTheDocument()
  fireEvent.keyDown(window,{key:'Escape'})
  expect(onClose).toHaveBeenCalledOnce()
})
