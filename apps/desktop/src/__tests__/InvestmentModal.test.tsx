import React from 'react'
import {createRequire} from 'node:module'
import path from 'node:path'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { getCondCatalog, getGameNames, listCharacterFormulas, registerBetaPack, type InvestmentRequest, type InvestmentResponse } from '@giao/go-bridge'
import { InvestmentModal } from '../components/optimizer/InvestmentModal'

afterEach(()=>{cleanup();registerBetaPack(null)})
function setup(options: Partial<React.ComponentProps<typeof InvestmentModal>> = {}) {
  const compare = vi.fn().mockResolvedValue({ baseline: { id: 'baseline', constellations: [0], weapons: [false], cost: 0, value: 100 }, rows: [], cancelled: false, total: 1 })
  const cancel = vi.fn().mockResolvedValue(undefined), unsubscribe = vi.fn()
  Object.defineProperty(window, 'giao', { configurable: true, value: { compareInvestments: compare, cancelInvestmentComparison: cancel, onInvestmentProgress: vi.fn().mockReturnValue(unsubscribe) } })
  const live: InvestmentRequest['live'] = { character: { key: 'Diluc', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }, weapon: { key: 'FavoniusGreatsword', level: 90, ascension: 6, refinement: 1, location: '', lock: false }, artifacts: [], targetTag: listCharacterFormulas('Diluc').find(f => f.name === 'skill_first')!.tag }
  const base = { live, optimization: { ...live, weapon: { ...live.weapon, id: 'w' }, allArtifacts: [], minLevel: 16, excludeArtifactIds: ['excluded'], statFilters: [{ tag: { qt: 'final' as const, q: 'eleMas' as const }, value: 100, isMax: false }] } }
  const props = { open: true, base, gameNames: getGameNames(), condCatalog:getCondCatalog(), locale: 'chs' as const, inventory: [], onClose: vi.fn(), ...options }
  const view = render(<InvestmentModal {...props} />)
  return { compare, cancel, unsubscribe, base, props, ...view }
}
test('quick ladder sends current target without writing character data', async () => {
  const { compare, base } = setup()
  fireEvent.click(screen.getByText('生成命座表'))
  await waitFor(() => expect(compare).toHaveBeenCalledOnce())
  expect(compare.mock.calls[0]![0]).toMatchObject({ mode: 'quick', live: base.live, optimization: { minLevel: 16, excludeArtifactIds: ['excluded'] } })
  expect(await screen.findByText('当前配装基准：')).toBeTruthy()
})

test('budget enables the free-standard policy and sends the selected refinement ceiling', async () => {
  const { compare } = setup()
  fireEvent.click(screen.getByText('金数分配'))
  expect(screen.getByLabelText('比较追加精炼')).not.toBeChecked()
  fireEvent.click(screen.getByLabelText('比较追加精炼'))
  fireEvent.change(screen.getByLabelText('精炼比较上限'), { target: { value: '5' } })
  fireEvent.click(screen.getByText('开始完整精算'))
  await waitFor(() => expect(compare).toHaveBeenCalledOnce())
  expect(compare.mock.calls[0]![0]).toMatchObject({ mode: 'budget', standardWeaponsFree: true, compareRefinements: true, maxWeaponRefinement: 5 })
})
test('precision automatically sends every higher constellation and preserves current optimizer constraints', async () => {
  const { compare } = setup()
  fireEvent.click(screen.getByLabelText('重新优化圣遗物后比较'))
  expect(screen.queryByLabelText('C1')).toBeNull()
  expect(screen.queryByLabelText('C2')).toBeNull()
  fireEvent.click(screen.getByText('开始完整精算'))
  await waitFor(() => expect(compare).toHaveBeenCalledOnce())
  expect(compare.mock.calls[0]![0]).toMatchObject({ mode: 'constellations', members: [{ selectedConstellations: [1,2,3,4,5,6] }], optimization: { excludeArtifactIds: ['excluded'], statFilters: [{ value: 100 }] } })
})

test('automatic precision skips already owned constellations and a maxed teammate', async () => {
  const {base}=setup()
  cleanup()
  const {compare}=setup({base:{...base,live:{...base.live,character:{...base.live.character,constellation:3},teammates:[{
    character:{key:'Bennett',level:90,ascension:6,constellation:6,talent:{auto:9,skill:9,burst:9}},
    weapon:{key:'FavoniusSword',level:90,ascension:6,refinement:1,location:'',lock:false},
  }]}}})
  fireEvent.click(screen.getByLabelText('重新优化圣遗物后比较'))
  fireEvent.click(screen.getByText('开始完整精算'))
  await waitFor(()=>expect(compare).toHaveBeenCalledOnce())
  expect(compare.mock.calls[0]![0].members.map((m:InvestmentRequest['members'][number])=>m.selectedConstellations)).toEqual([[4,5,6],[]])
})

test('reoptimized constellation matrix retains pending and infeasible results and opens build details', async () => {
  const { compare } = setup()
  compare.mockResolvedValue({ baseline: { id: 'baseline', value: 100 }, rows: [
    { id: 'c2', constellations: [2], weapons: [false], cost: 2, value: 150, build: { setCounts: { GladiatorsFinale: 4 }, artifactIds: { flower: 'piece1', plume: 'piece2', sands: 'piece3', goblet: 'piece4', circlet: 'piece5' } } },
    { id: 'c4', constellations: [4], weapons: [false], cost: 4, value: null },
  ], total: 3, cancelled: false })
  fireEvent.click(screen.getByLabelText('重新优化圣遗物后比较'))
  fireEvent.click(screen.getByText('开始完整精算'))
  await screen.findByText('+50.0%')
  const cells = within(screen.getAllByRole('row')[1]!).getAllByRole('cell')
  expect(cells[1]).toHaveTextContent('待计算')
  expect(cells[2]).toHaveTextContent('+50.0%')
  expect(cells[3]).toHaveTextContent('待计算')
  expect(cells[4]).toHaveTextContent('无方案')
  expect(screen.queryByText('方案（按伤害降序）')).toBeNull()
  fireEvent.click(screen.getByText('+50.0%'))
  const details = screen.getByRole('region', { name: '命座配装详情' })
  expect(details).toHaveTextContent('目标伤害：150')
  for (let i = 1; i <= 5; i++) expect(details).toHaveTextContent(`piece${i}`)
})
test('budget offers only compatible five-star weapons and defaults to 90 R1, one gold', async () => {
  const { compare, base } = setup()
  fireEvent.click(screen.getByText('金数分配'))
  fireEvent.click(screen.getByLabelText('迪卢克候选武器'))
  expect(screen.getByText('选择武器')).toBeTruthy()
  expect(screen.queryByText('天空之刃')).toBeNull()
  expect(screen.queryByText('西风大剑')).toBeNull()
  fireEvent.click(screen.getByText('狼的末路')); fireEvent.click(screen.getByText('确认武器与被动'))
  fireEvent.change(screen.getByLabelText('金数预算'), { target: { value: '3' } })
  fireEvent.click(screen.getByText('开始完整精算'))
  await waitFor(() => expect(compare).toHaveBeenCalledOnce())
  expect(compare.mock.calls[0]![0]).toMatchObject({ mode: 'budget', budget: 3, members: [{ candidate: { cost: 1, weapon: { key: 'WolfsGravestone', level: 90, refinement: 1 } } }] })
  expect(base.live.weapon.key).toBe('FavoniusGreatsword')
})

test('completed budget comparison collapses settings and preserves inputs when reopened', async () => {
  const { compare } = setup()
  compare.mockResolvedValue({ baseline: { id: 'baseline', value: 100 }, rows: [
    { id: 'c3', constellations: [3], weapons: [false], cost: 3, value: 150 },
  ], total: 2, cancelled: false })
  fireEvent.click(screen.getByText('金数分配'))
  fireEvent.change(screen.getByLabelText('金数预算'), { target: { value: '3' } })
  const summary = screen.getByText('比较设置').closest('summary')!
  const settings = summary.parentElement!
  expect(settings).toHaveAttribute('open')
  fireEvent.click(screen.getByText('开始完整精算'))
  await screen.findByText('预算内最高伤害')
  expect(settings).not.toHaveAttribute('open')
  fireEvent.click(summary)
  expect(settings).toHaveAttribute('open')
  expect(screen.getByLabelText('金数预算')).toHaveValue(3)
  fireEvent.click(screen.getByText('开始完整精算'))
  await waitFor(() => expect(compare).toHaveBeenCalledTimes(2))
  expect(compare.mock.calls[1]![0]).toMatchObject({ budget: 3 })
})
test('closing a running comparison cancels work and ignores late completion', async () => {
  const { compare, cancel, rerender, props } = setup()
  let resolve!: (r: InvestmentResponse) => void
  compare.mockImplementation(() => new Promise(r => { resolve = r }))
  fireEvent.click(screen.getByText('生成命座表'))
  rerender(<InvestmentModal {...props} open={false} />)
  await waitFor(() => expect(cancel).toHaveBeenCalled())
  resolve({ baseline: null, rows: [], cancelled: true, total: 0 })
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('renderer receives Spring weapon passive definitions from IPC catalog without loading the Beta plugin', async () => {
  const mod=createRequire(import.meta.url)(path.resolve(__dirname,'../../../../beta/pack.cjs'))
  registerBetaPack(mod?.default?.default??mod?.default??mod)
  const gameNames=getGameNames(),condCatalog=getCondCatalog()
  registerBetaPack(null)
  const {compare}=setup({gameNames,condCatalog})
  fireEvent.click(screen.getByText('金数分配'))
  fireEvent.click(screen.getByLabelText('迪卢克候选武器'))
  fireEvent.change(screen.getByPlaceholderText(/输入武器名称/),{target:{value:'春潮'}})
  fireEvent.click(screen.getByText('春潮'))
  const section=screen.getByText('设置武器被动触发条件，确认后一起应用。').parentElement!
  expect(within(section).getByText(/侍者的律准/)).toBeTruthy()
  expect(within(section).getByText(/触发星超导后强化/)).toBeTruthy()
  for(const button of within(section).getAllByRole('button',{name:'未启用'}))fireEvent.click(button)
  fireEvent.click(screen.getByText('确认武器与被动'))
  fireEvent.click(screen.getByText('开始完整精算'))
  await waitFor(()=>expect(compare).toHaveBeenCalledOnce())
  expect(compare.mock.calls[0]![0].members[0].candidate.conditionals).toEqual(expect.arrayContaining([expect.objectContaining({sheet:'TorrentsOfSpring',name:'lawActive',value:1}),expect.objectContaining({name:'lawEnhanced',value:1})]))
})

test('unreachable exact budget shows the requested gold amount and does not run a cheaper search', () => {
  const {compare}=setup()
  fireEvent.click(screen.getByText('金数分配'))
  fireEvent.change(screen.getByLabelText('金数预算'),{target:{value:'12'}})
  expect(screen.getByRole('status')).toHaveTextContent('当前选择无法达到 12 金')
  expect(screen.getByText('开始完整精算')).toBeDisabled()
  expect(compare).not.toHaveBeenCalled()
})
test('large result tables retain all evaluated data while displaying only the top ten', async () => {
  const {compare}=setup()
  const rows=Array.from({length:120},(_,i)=>({id:`row${i}`,constellations:[1],weapons:[false],cost:1,value:1000-i}))
  compare.mockResolvedValue({baseline:{id:'baseline',constellations:[0],weapons:[false],cost:0,value:100},rows,cancelled:false,total:121})
  fireEvent.click(screen.getByText('金数分配'))
  fireEvent.click(screen.getByText('开始完整精算'))
  await screen.findByText('共完成 120 项，仅展示伤害最高的前 10 项。')
  expect(screen.getAllByRole('row')).toHaveLength(11)
  const table = within(screen.getByRole('table'))
  expect(table.getByText('1,000')).toBeTruthy()
  expect(table.getByText('991')).toBeTruthy()
  expect(table.queryByText('990')).toBeNull()
  expect(screen.queryByRole('navigation',{name:'结果分页'})).toBeNull()
  expect(rows).toHaveLength(120)
})

test('all comparison modes share constellation toggles and stacks in both directions without changing the main team', async () => {
  const condCatalog = { Diluc: {
    comparisonActive: { sheet: 'Diluc', name: 'comparisonActive', kind: 'char' as const, type: 'bool' as const, section: 'constellation', teamBuff: false, minConstellation: 1, label: { chs: '比较命座开关', en: 'Comparison toggle' }, sectionTitle: { chs: '比较命座一', en: 'Comparison C1' } },
    comparisonStacks: { sheet: 'Diluc', name: 'comparisonStacks', kind: 'char' as const, type: 'num' as const, section: 'constellation', teamBuff: false, minConstellation: 2, max: 3, label: { chs: '比较命座层数', en: 'Comparison stacks' }, sectionTitle: { chs: '比较命座二', en: 'Comparison C2' } },
  } }
  const { compare, base, props, rerender, unmount } = setup({ condCatalog })
  const originalLive = JSON.stringify(base.live)
  fireEvent.click(screen.getByText('比较用角色触发条件（含新命座；三种比较共用）'))
  fireEvent.click(screen.getByRole('button', { name: '未启用' }))
  fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '3' } })
  const assertRequest = async (call: number, mode: InvestmentRequest['mode'], active: number, stacks: number) => {
    await waitFor(() => expect(compare).toHaveBeenCalledTimes(call))
    expect(compare.mock.calls[call - 1]![0]).toMatchObject({ mode, live: { conditionals: expect.arrayContaining([
      { src: '0', sheet: 'Diluc', name: 'comparisonActive', value: active },
      { src: '0', sheet: 'Diluc', name: 'comparisonStacks', value: stacks },
    ]) } })
    await waitFor(() => expect(screen.getByText(mode === 'quick' ? '生成命座表' : '开始完整精算')).toBeEnabled())
  }
  fireEvent.click(screen.getByText('生成命座表'))
  await assertRequest(1, 'quick', 1, 3)
  fireEvent.click(screen.getByLabelText('重新优化圣遗物后比较'))
  expect(screen.getByRole('button', { name: '已启用' })).toBeTruthy()
  expect(screen.getByRole('spinbutton')).toHaveValue(3)
  fireEvent.click(screen.getByText('开始完整精算'))
  await assertRequest(2, 'constellations', 1, 3)
  fireEvent.click(screen.getByText('金数分配'))
  fireEvent.click(screen.getByRole('button', { name: '已启用' }))
  const stackInput = screen.getAllByRole('spinbutton').find(el => el !== screen.getByLabelText('金数预算'))!
  fireEvent.change(stackInput, { target: { value: '2' } })
  fireEvent.click(screen.getByText('开始完整精算'))
  await assertRequest(3, 'budget', 0, 2)
  fireEvent.click(screen.getByText('命座收益')); fireEvent.click(screen.getByLabelText('重新优化圣遗物后比较'))
  expect(screen.getByRole('button', { name: '未启用' })).toBeTruthy()
  expect(screen.getByRole('spinbutton')).toHaveValue(2)
  fireEvent.click(screen.getByText('生成命座表'))
  await assertRequest(4, 'quick', 0, 2)
  expect(JSON.stringify(base.live)).toBe(originalLive)

  // Closing and restarting deliberately do not persist comparison-only conditions.
  rerender(<InvestmentModal {...props} open={false} />)
  rerender(<InvestmentModal {...props} />)
  expect(screen.getByRole('spinbutton')).toHaveValue(0)
  unmount()
  setup({ condCatalog })
  expect(screen.getByRole('button', { name: '未启用' })).toBeTruthy()
  expect(screen.getByRole('spinbutton')).toHaveValue(0)
})

test('only the backdrop closes and cancels an active comparison immediately', async()=>{
 const {compare,cancel,props}=setup()
 compare.mockImplementation(()=>new Promise(()=>{}))
 fireEvent.click(screen.getByRole('dialog'))
 expect(props.onClose).not.toHaveBeenCalled()
 fireEvent.click(screen.getByText('生成命座表'))
 fireEvent.click(screen.getByTestId('investment-backdrop'))
 expect(props.onClose).toHaveBeenCalledOnce()
 expect(cancel).toHaveBeenCalledOnce()
})
test('budget displays the best ten results after evaluating all rows', async()=>{
 const {compare}=setup()
 compare.mockResolvedValue({baseline:{id:'baseline',value:100},rows:Array.from({length:15},(_,i)=>({
 id:`row${i}`,constellations:[4],weapons:[false],cost:4,value:1000+i,
 })),total:16,cancelled:false})
 fireEvent.click(screen.getByText('金数分配'))
 fireEvent.click(screen.getByText('开始完整精算'))
 await screen.findByText('预算内最高伤害')
 const table=within(screen.getByRole('table'))
 expect(table.getByText('1,014')).toBeTruthy()
 expect(screen.getAllByRole('row')).toHaveLength(11)
 expect(table.getByText('1,005')).toBeTruthy()
 expect(table.queryByText('1,004')).toBeNull()
 expect(screen.queryByLabelText('结果分页')).toBeNull()
 expect(screen.getByText('共完成 15 项，仅展示伤害最高的前 10 项。')).toBeTruthy()
})

test('renders all three tabs and constellation build details in English with zero Chinese characters and Cost terminology', async () => {
  const { compare, base } = setup({ locale: 'en' })
  cleanup()
  const { compare: compareEn } = setup({
    locale: 'en',
    base: {
      ...base,
      live: {
        ...base.live,
        teammates: [
          {
            character: { key: 'Bennett', level: 90, ascension: 6, constellation: 5, talent: { auto: 1, skill: 9, burst: 9 } },
            weapon: { key: 'FavoniusSword', level: 90, ascension: 6, refinement: 5, location: '', lock: false },
          },
        ],
      },
      optimization: {
        ...base.optimization,
        allArtifacts: [
          { id: 'piece1', setKey: 'GladiatorsFinale', slotKey: 'flower', level: 20, rarity: 5, mainStatKey: 'hp', mainStatVal: 4780, location: '', lock: true, substats: [{ key: 'critRate_', value: 10.5, rolls: [], efficiency: 0, accurateValue: 10.5 }], unactivatedSubstats: [] },
          { id: 'piece2', setKey: 'GladiatorsFinale', slotKey: 'plume', level: 20, rarity: 5, mainStatKey: 'atk', mainStatVal: 311, location: '', lock: false, substats: [{ key: 'critDMG_', value: 21.0, rolls: [], efficiency: 0, accurateValue: 21.0 }], unactivatedSubstats: [] },
          { id: 'piece3', setKey: 'GladiatorsFinale', slotKey: 'sands', level: 20, rarity: 5, mainStatKey: 'atk_', mainStatVal: 46.6, location: '', lock: false, substats: [], unactivatedSubstats: [] },
          { id: 'piece4', setKey: 'GladiatorsFinale', slotKey: 'goblet', level: 20, rarity: 5, mainStatKey: 'pyro_dmg_', mainStatVal: 46.6, location: '', lock: false, substats: [], unactivatedSubstats: [] },
          { id: 'piece5', setKey: 'GladiatorsFinale', slotKey: 'circlet', level: 20, rarity: 5, mainStatKey: 'critRate_', mainStatVal: 31.1, location: '', lock: false, substats: [], unactivatedSubstats: [] },
        ],
      },
    },
    inventory: [],
  })
  void compare
  const dialog = screen.getByRole('dialog')
  expect(screen.getByRole('button', { name: 'Constellations' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Cost Budget' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Teammate Swap' })).toBeTruthy()
  expect(dialog.textContent).not.toMatch(/[\u4e00-\u9fff]/)
  expect(dialog.textContent).not.toMatch(/\bgold\b|\b[01]g\b|expected damage/i)

  compareEn.mockResolvedValue({
    baseline: {
      id: 'baseline',
      constellations: [0, 5],
      weapons: [false, false],
      cost: 0,
      value: 10000,
      stats: { atk: 2000, hp: 18000, def: 800, eleMas: 100, enerRech_: 1.2, critRate_: 0.7, critDMG_: 1.6, dmgBonus_: 0.616 },
    },
    rows: [
      {
        id: 'c2',
        constellations: [2, 5],
        weapons: [false, false],
        cost: 2,
        value: 15000,
        stats: { atk: 2250, hp: 18000, def: 800, eleMas: 120, enerRech_: 1.2, critRate_: 0.78, critDMG_: 1.8, dmgBonus_: 0.766 },
        build: {
          setCounts: { GladiatorsFinale: 4 },
          artifactIds: { flower: 'piece1', plume: 'piece2', sands: 'piece3', goblet: 'piece4', circlet: 'piece5' },
        },
      },
      { id: 'c4', constellations: [4, 5], weapons: [false, false], cost: 4, value: null },
    ],
    total: 3,
    cancelled: false,
  })
  fireEvent.click(screen.getByLabelText('Re-optimize artifacts before comparing'))
  fireEvent.click(screen.getByText('Run Full Calculation'))
  await screen.findByText('+50.0%')
  fireEvent.click(screen.getByText('+50.0%'))
  const details = screen.getByRole('region', { name: 'Constellation build details' })
  expect(details).toHaveTextContent('Target DMG: 15,000')
  expect(details).toHaveTextContent('CRIT Rate')
  expect(dialog.textContent).not.toMatch(/[\u4e00-\u9fff]/)

  // Switch to Cost Budget tab and verify zero Chinese leakage and Cost terminology
  fireEvent.click(screen.getByRole('button', { name: 'Cost Budget' }))
  expect(screen.getByLabelText('Cost budget')).toBeTruthy()
  expect(dialog.textContent).not.toMatch(/[\u4e00-\u9fff]/)
  expect(dialog.textContent).not.toMatch(/\bgold\b|\b[01]g\b|expected damage/i)

  compareEn.mockResolvedValue({
    baseline: { id: 'baseline', constellations: [0, 5], weapons: [false, false], cost: 0, value: 10000 },
    rows: [
      {
        id: 'b1',
        constellations: [2, 5],
        weapons: [false, false],
        cost: 2,
        value: 14500,
        build: { setCounts: { GladiatorsFinale: 4 }, artifactIds: { flower: 'piece1' } },
      },
    ],
    total: 2,
    cancelled: false,
  })
  fireEvent.click(screen.getByText('Run Full Calculation'))
  await screen.findByText('Best DMG Within Budget')
  expect(dialog.textContent).not.toMatch(/[\u4e00-\u9fff]/)
  expect(dialog.textContent).not.toMatch(/\bgold\b|\b[01]g\b|expected damage/i)

  // Switch to Teammate Swap tab and verify zero Chinese leakage
  fireEvent.click(screen.getByRole('button', { name: 'Teammate Swap' }))
  expect(dialog.textContent).not.toMatch(/[\u4e00-\u9fff]/)
  expect(dialog.textContent).not.toMatch(/\bgold\b|\b[01]g\b|expected damage/i)
})
