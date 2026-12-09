import React from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { getCondCatalog, type FormulaTargetOption, type LocalizedConditionalDef } from '@giao/go-bridge'
import { FormulaPickerModal, formatFormulaDisplayName, formulaScopeLabel } from '../components/pickers/FormulaPickerModal'
import { BuffToggleCard } from '../components/optimizer/BuffToggleCard'
import { groupCharacterBuffs } from '../components/optimizer/BuffConditionSection'

afterEach(cleanup)

const def: LocalizedConditionalDef = {
  sheet: 'HuTao', name: 'testStacks', kind: 'char', type: 'list', section: 'skill', teamBuff: false,
  label: { chs: '测试触发层数', en: 'Test stacks' }, sectionTitle: { chs: '战技', en: 'Skill' },
  list: Array.from({ length: 10 }, (_, n) => `stack${n + 1}`),
}
const formula: FormulaTargetOption = { id: 'HuTao:charged:dmg', sheet: 'HuTao', name: 'charged', dim: 'dmg', category: 'character', group: 'charged', tag: {} }

test('long conditional lists preserve every original string value and the off value', () => {
  const change = vi.fn()
  render(<BuffToggleCard def={def} value="stack9" onChange={change} locale="chs" />)
  const select = screen.getByRole('combobox', { name: '测试触发层数' })
  expect(select).toHaveValue('stack9')
  expect(within(select).getAllByRole('option')).toHaveLength(11)
  fireEvent.change(select, { target: { value: 'stack10' } })
  expect(change).toHaveBeenLastCalledWith('stack10')
  fireEvent.change(select, { target: { value: '0' } })
  expect(change).toHaveBeenLastCalledWith(0)
})

test('pending buff preview updates reuse the effect row and retain the previous numeric tags', () => {
  const impact = { key: 'test', active: false, targetDelta: 0, targetDeltaPct: 0, statDeltas: [{ stat: 'atk' as const, delta: 123 }] }
  const props = { def: { ...def, type: 'bool' as const }, onChange: vi.fn(), locale: 'chs' as const, impact }
  const { container, rerender } = render(<BuffToggleCard {...props} value={0} />)
  const row = container.querySelector('.buff-effect-summary')!
  rerender(<BuffToggleCard {...props} value={1} />)
  expect(container.querySelector('.buff-effect-summary')).toBe(row)
  expect(within(row as HTMLElement).getByRole('status')).toHaveTextContent('效果更新中…')
  expect(row).toHaveTextContent('攻击 +123')
  expect(row.querySelector('p')).toBeNull()
})

test('character condition groups keep catalogue order and constellation unlock metadata', () => {
  const c2 = { ...def, name: 'c2', section: 'constellation2', minConstellation: 2 }
  const groups = groupCharacterBuffs([c2, def], 'chs')
  expect(groups.map(g => g.title)).toEqual(['天赋与技能', '命座'])
  expect(groups[1]!.defs[0]).toBe(c2)
  expect(groups[1]!.defs[0]!.minConstellation).toBe(2)
})

test('target picker shows infusion and explicit elements, recovers from empty search and applies the original target', () => {
  const fixed: FormulaTargetOption = { ...formula, id: 'Diluc:skill_first:dmg', sheet: 'Diluc', name: 'skill_first', group: 'skill', element: 'cryo' }
  const select = vi.fn(), close = vi.fn()
  render(<FormulaPickerModal open locale="chs" gameNames={null} characterLabel="胡桃" activeInfusion="pyro" formulas={[formula, fixed]} selectedId={formula.id} onSelect={select} onClose={close} />)
  const dialog = screen.getByRole('dialog', { name: '选择优化目标' })
  expect(within(dialog).getAllByText('火').length).toBeGreaterThan(0)
  expect(within(dialog).getByText('冰')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('搜索技能或属性'), { target: { value: '不存在的技能' } })
  expect(screen.getByText('没有找到匹配的项目')).toBeInTheDocument()
  fireEvent.click(screen.getByText('清除搜索与分类'))
  fireEvent.change(screen.getByLabelText('搜索技能或属性'), { target: { value: '战技' } })
  fireEvent.click(screen.getByText(formatFormulaDisplayName(fixed, null, 'chs')).closest('button')!)
  expect(select).toHaveBeenCalledWith(fixed)
  expect(close).toHaveBeenCalledOnce()
})

test('target scope only identifies explicitly named totals and never labels an unknown multi-hit skill as a single hit', () => {
  expect(formulaScopeLabel({ ...formula, sheet: 'Unknown', name: 'burstTotalDamage' }, null, 'chs')).toBe('合计项目 ×1')
  expect(formulaScopeLabel(formula, null, 'chs')).toBe('所选项目 ×1')
  expect(formulaScopeLabel({ ...formula, category: 'stat', name: 'atk' }, null, 'chs')).toBe('面板数值')
})

test('Mona reaction badges are complete, localized and appear once after expanding the description',()=>{
 const d=getCondCatalog().Mona!.ProphecyOfSubmersion!
 const impact={key:'mona',active:true,targetDelta:15,targetDeltaPct:15,statDeltas:[
  {stat:'vaporize_dmg_' as const,delta:.15},{stat:'electrocharged_dmg_' as const,delta:.15},
  {stat:'swirl_hydro_dmg_' as const,delta:.15},{stat:'lunarcharged_dmg_' as const,delta:.15},
  {stat:'lunarcrystallize_dmg_' as const,delta:.15},
 ]}
 const {rerender}=render(<BuffToggleCard def={d} value={1} impact={impact} onChange={vi.fn()} locale="chs" />)
 fireEvent.click(screen.getByRole('button',{name:`查看说明：${d.label.chs}`}))
 for(const name of ['蒸发增伤','感电增伤','水扩散增伤','月感电增伤','月结晶增伤'])expect(screen.getAllByText(`${name} +15.0%`)).toHaveLength(1)
 expect(screen.queryByText('已开启的条件:')).toBeNull()
 expect(screen.getByText(/冻结反应的持续时间延长15%/)).toBeTruthy()
 rerender(<BuffToggleCard def={d} value={1} impact={impact} onChange={vi.fn()} locale="en" />)
 expect(screen.getByText('Vaporize bonus +15.0%')).toBeInTheDocument()
 expect(screen.getByText('Hydro Swirl bonus +15.0%')).toBeInTheDocument()
})

test('Skirk zero-rift selection remains separate from Off; Faruzan trigger labels identify effects',()=>{
 const d=getCondCatalog().Skirk!.burstVoidAbsorb!,change=vi.fn()
 render(<BuffToggleCard def={d} value={0} onChange={change} locale="chs" />)
 fireEvent.click(screen.getByRole('button',{name:'0 枚'}))
 expect(change).toHaveBeenLastCalledWith('zero')
 expect(getCondCatalog().Faruzan!.burstBenefit!.label.chs).toContain('祈风之赐')
 expect(getCondCatalog().Faruzan!.c6Crit!.label.chs).toContain('暴伤')
})
