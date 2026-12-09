import React from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import {
  getCondCatalog,
  getGameNames,
  investmentScenarios,
  listCharacterFormulas,
  type EvaluatedStats,
  type ICachedWeapon,
  type InvestmentRequest,
  type InvestmentResponse,
} from '@giao/go-bridge'
import { InvestmentModal } from '../components/optimizer/InvestmentModal'
import { useAppStore } from '../stores/appStore'
import type { GiaoApi } from '../../electron/types'

const compareInvestmentsMock = vi.fn()
const cancelInvestmentMock = vi.fn()

beforeEach(() => {
  compareInvestmentsMock.mockReset()
  cancelInvestmentMock.mockReset()
  useAppStore.setState({
    locale: 'chs',
    appInfo: {
      appVersion: '0.6.4',
      goVersion: '7.2',
      dataDir: 'D:/tmp',
      defaultLocale: 'chs',
      platform: 'win32',
    },
  })
  window.giao = {
    compareInvestments: compareInvestmentsMock,
    cancelInvestmentComparison: cancelInvestmentMock,
    onInvestmentProgress: vi.fn().mockReturnValue(() => {}),
  } as unknown as GiaoApi
})

afterEach(() => cleanup())

test('compact tabs omit automatic comparison and replacement tab cannot remain in keep-team mode', () => {
  render(<InvestmentModal open locale="chs" gameNames={getGameNames()} condCatalog={getCondCatalog()} characters={[]} inventory={[]} base={makeBase()} onClose={() => {}} />)
  fireEvent.click(screen.getByText('金数分配'))
  expect(screen.queryByRole('button', { name: '自动比较' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: '不替换' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('button', { name: '换1人' }))
  fireEvent.click(screen.getByRole('button', { name: '不替换' }))
  fireEvent.click(screen.getByText('替换队友'))
  expect(screen.queryByRole('button', { name: '不替换' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: '自动比较' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: '换1人' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByLabelText('选择替换角色')).toBeInTheDocument()
})

test('replacement and budget tabs share owned four-star configuration, triggers and manual constellation', async () => {
  compareInvestmentsMock.mockResolvedValue({ baseline: { id: 'baseline', constellations: [0,5], weapons: [false,false], cost: 0, value: 100 }, rows: [], total: 1, cancelled: false })
  render(<InvestmentModal open locale="chs" gameNames={getGameNames()} condCatalog={getCondCatalog()} characters={[{ key: 'Diona', level: 90, ascension: 6, constellation: 4, talent: { auto: 6, skill: 9, burst: 9 } }]} inventory={[]} base={makeBase()} onClose={() => {}} />)
  fireEvent.click(screen.getByText('替换队友'))
  expect(screen.getByLabelText('仅显示已有替换角色')).toBeChecked()
  fireEvent.click(screen.getByLabelText('选择替换角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '迪奥娜' } })
  fireEvent.click(screen.getByText('迪奥娜'))
  fireEvent.change(screen.getByLabelText('替换角色命座'), { target: { value: '6' } })
  fireEvent.click(screen.getByLabelText('替换后处于星辉领域'))
  fireEvent.change(screen.getByLabelText('替换后星辉领域层数'), { target: { value: '6' } })
  fireEvent.click(screen.getByText('金数分配'))
  expect(screen.getByRole('button', { name: '换1人' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText('模拟命座（0 金）')).toBeInTheDocument()
  expect(screen.getByLabelText('备选角色最多抽至')).toHaveValue('6')
  fireEvent.change(screen.getByLabelText('金数预算'), { target: { value: '0' } })
  fireEvent.click(screen.getByText('开始完整精算'))
  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledOnce())
  const submitted = compareInvestmentsMock.mock.calls[0]![0] as InvestmentRequest
  expect(submitted.replacementScope).toBe('one')
  expect(submitted.budgetReplacements![0]!.teammate.character.constellation).toBe(6)
  expect(submitted.budgetReplacements![0]!.teamConditionals).toEqual(expect.arrayContaining([{ src: 'all', sheet: 'reaction', name: 'polestarActive', value: 1 }, { src: 'all', sheet: 'reaction', name: 'polestarStacks', value: 6 }]))
  expect(investmentScenarios(submitted, getGameNames()).every(r => r.cost === 0)).toBe(true)
  fireEvent.change(screen.getByLabelText('备选角色最多抽至'), { target: { value: '4' } })
  fireEvent.click(screen.getByText('替换队友'))
  expect(screen.getByLabelText('替换角色命座')).toHaveValue('4')
})

test('two fixed target slots persist across tabs and suppress unrelated team combinations', async () => {
  const base = makeBase()
  const extra = ['Furina', 'Nahida'].map(key => ({ character: { ...base.live.character, key: key as 'Furina' | 'Nahida' }, weapon: { ...base.live.weapon, key: key === 'Nahida' ? 'FavoniusCodex' as const : 'FavoniusSword' as const } }))
  base.live.teammates = [...base.live.teammates!, ...extra]
  compareInvestmentsMock.mockImplementation(async (request: InvestmentRequest) => ({ baseline: { id: 'baseline', value: 100 }, rows: investmentScenarios(request, getGameNames()).map(r => ({ ...r, value: 120 })), total: 4, cancelled: false }))
  render(<InvestmentModal open locale="chs" gameNames={getGameNames()} condCatalog={getCondCatalog()} characters={['KaedeharaKazuha','Xilonen','Xianyun'].map(key => ({ ...base.live.character, key: key as 'KaedeharaKazuha' | 'Xilonen' | 'Xianyun' }))} inventory={[]} base={base} onClose={() => {}} />)
  fireEvent.click(screen.getByText('金数分配'))
  fireEvent.click(screen.getByRole('button', { name: '换2人' }))
  fireEvent.click(screen.getByRole('button', { name: /队友 1.*班尼特/ }))
  expect(screen.getByRole('button', { name: '开始完整精算' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: /队友 3.*纳西妲/ }))
  for (const [i, name] of ['枫原万叶', '希诺宁', '闲云'].entries()) {
    if (i) fireEvent.click(screen.getByRole('button', { name: /添加备选角色/ }))
    fireEvent.click(screen.getByLabelText('选择备选角色'))
    fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: name } })
    fireEvent.click(screen.getByText(name))
  }
  fireEvent.change(screen.getByLabelText('金数预算'), { target: { value: '0' } })
  fireEvent.click(screen.getByText('开始完整精算'))
  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledOnce())
  const submitted = compareInvestmentsMock.mock.calls[0]![0] as InvestmentRequest
  expect(submitted.replacementSlots).toEqual([1, 3])
  expect(investmentScenarios(submitted, getGameNames())).toHaveLength(3)
  fireEvent.click(screen.getByText('替换队友'))
  expect(screen.getByRole('button', { name: '换2人' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: /队友 2.*芙宁娜/ })).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(screen.getByText('开始替换对比'))
  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledTimes(2))
  expect(screen.getByLabelText('替换队友组合结果')).toHaveTextContent('共 3 项')
})

test('automatic team results render the final members and their actual constellation changes', async () => {
  compareInvestmentsMock.mockImplementation(async (request: InvestmentRequest) => {
    const row = investmentScenarios(request, getGameNames()).find(r => r.teamSelections?.length === 1)!
    expect(row).toBeTruthy(); expect(row.cost).toBe(2)
    return { baseline: { id: 'baseline', constellations: [6, 6], weapons: [false, false], cost: 0, value: 100000 }, rows: [{ ...row, value: 125000 }], total: 2, cancelled: false }
  })
  render(<InvestmentModal open locale="chs" gameNames={getGameNames()} condCatalog={getCondCatalog()} characters={[]} inventory={[]} base={makeBase(6)} onClose={() => {}} />)
  fireEvent.click(screen.getByText('金数分配'))
  fireEvent.change(screen.getByLabelText('金数预算'), { target: { value: '2' } })
  fireEvent.click(screen.getByRole('button', { name: '换1人' }))
  expect(screen.getByRole('button', { name: '换1人' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByLabelText('选择备选角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '希诺宁' } })
  fireEvent.click(screen.getByText('希诺宁'))
  fireEvent.click(screen.getByText('开始完整精算'))
  expect(await screen.findByText('希诺宁 C1（替班尼特）')).toBeInTheDocument()
  expect(screen.getByText('希诺宁 C1（替班尼特）').closest('tr')).toHaveTextContent('+25.0%')
})

test('budget input shows the most gold the settings can spend and flags a fully maxed budget', () => {
  render(<InvestmentModal open locale="chs" gameNames={getGameNames()} condCatalog={getCondCatalog()} characters={[]} inventory={[]} base={makeBase(6)} onClose={() => {}} />)
  fireEvent.click(screen.getByText('金数分配'))
  fireEvent.click(screen.getByRole('button', { name: '换1人' }))
  fireEvent.click(screen.getByLabelText('选择备选角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '希诺宁' } })
  fireEvent.click(screen.getByText('希诺宁'))
  const max = Number(/最多可投入 (\d+) 金/.exec(screen.getByText(/当前设置最多可投入 \d+ 金/).textContent ?? '')?.[1])
  expect(max).toBeGreaterThan(0)
  fireEvent.change(screen.getByLabelText('金数预算'), { target: { value: String(max) } })
  expect(screen.getByText(/^已全部拉满/)).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('金数预算'), { target: { value: String(max + 1) } })
  expect(screen.getByText(`当前设置最多可投入 ${max} 金`)).toBeInTheDocument()
  expect(screen.getByText(/当前选择无法达到/)).toBeInTheDocument()
})

function makeBase(mainConst = 0): Pick<InvestmentRequest, 'live' | 'optimization'> {
  const mainChar = {
    key: 'Diluc' as const,
    level: 90,
    ascension: 6 as const,
    constellation: mainConst,
    talent: { auto: 9, skill: 9, burst: 9 },
  }
  const mainWeapon = {
    key: 'FavoniusGreatsword' as const,
    level: 90,
    ascension: 6 as const,
    refinement: 1 as const,
    location: '' as const,
    lock: false,
  }
  const targetTag = listCharacterFormulas('Diluc').find((f) => f.name === 'skill_first')!.tag
  const teammates = [
    {
      character: {
        key: 'Bennett' as const,
        level: 90,
        ascension: 6 as const,
        constellation: 6,
        talent: { auto: 6, skill: 8, burst: 10 },
      },
      weapon: {
        key: 'FavoniusSword' as const,
        level: 90,
        ascension: 6 as const,
        refinement: 5 as const,
        location: '' as const,
        lock: false,
      },
    },
  ]
  const live = {
    character: mainChar,
    weapon: mainWeapon,
    artifacts: [],
    targetTag,
    teammates,
    conditionals: [{ src: '1' as const, sheet: 'Bennett', name: 'burst', value: 1 }],
  }
  return {
    live,
    optimization: { ...live, weapon: { ...mainWeapon, id: 'w0' }, allArtifacts: [] },
  }
}

function makeStats(overrides: Partial<EvaluatedStats> = {}): EvaluatedStats {
  return {
    hp: 20000,
    atk: 2400,
    def: 800,
    eleMas: 100,
    enerRech_: 1.2,
    critRate_: 0.75,
    uncappedCritRate_: 0.75,
    critDMG_: 1.8,
    pyro_dmg_: 0.466,
    hydro_dmg_: 0,
    electro_dmg_: 0,
    cryo_dmg_: 0,
    anemo_dmg_: 0,
    geo_dmg_: 0,
    dendro_dmg_: 0,
    physical_dmg_: 0,
    all_dmg_: 0,
    heal_: 0,
    ...overrides,
  }
}

test('budget tab keeps all tabs, admits new five-stars and owned four-stars, and enforces max 3 candidates', () => {
  render(
    <InvestmentModal
      open
      locale="chs"
      gameNames={getGameNames()}
      condCatalog={getCondCatalog()}
      characters={[]}
      inventory={[]}
      base={makeBase(0)}
      onClose={() => {}}
    />
  )

  // All three tabs stay present.
  expect(screen.getByRole('button', { name: '命座收益' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '金数分配' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '替换队友' })).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: '金数分配' }))
  fireEvent.click(screen.getByRole('button', { name: '换1人' }))

  // Open picker -> only pullable 5-star characters shown (4-star Diona, Aloy, and Traveler excluded; 5-star Kazuha shown).
  fireEvent.click(screen.getByLabelText('选择备选角色'))
  expect(screen.getByLabelText('仅显示已有备选角色')).not.toBeChecked()
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '迪奥娜' } })
  expect(screen.queryByText('迪奥娜')).not.toBeInTheDocument()
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '埃洛伊' } })
  expect(screen.queryByText('埃洛伊')).not.toBeInTheDocument()
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '荧' } })
  expect(screen.queryByText(/荧/)).not.toBeInTheDocument()
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '枫原万叶' } })
  fireEvent.click(screen.getByText('枫原万叶'))

  // Add candidate #2 and #3 -> add button disables at 3/3.
  const addBtn = screen.getByRole('button', { name: /添加备选角色/ })
  fireEvent.click(addBtn)
  fireEvent.click(screen.getByLabelText('选择备选角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '希诺宁' } })
  fireEvent.click(screen.getByText('希诺宁'))

  fireEvent.click(addBtn)
  fireEvent.click(screen.getByLabelText('选择备选角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '芙宁娜' } })
  fireEvent.click(screen.getByText('芙宁娜'))

  expect(screen.getByRole('button', { name: /添加备选角色 \(3\/3\)/ })).toBeDisabled()
})

test('owned 5-star defaults to 0-gold roster cost with manual switch to unowned (C0=1 gold)', async () => {
  const response: InvestmentResponse = {
    baseline: { id: 'baseline', constellations: [6, 6], weapons: [false, false], cost: 0, value: 100000 },
    rows: [
      {
        id: 'r0@1:6-0/00',
        constellations: [6, 0],
        weapons: [false, false],
        cost: 1,
        replacedSlot: 1,
        replacementIndex: 0,
        value: 112000,
      },
    ],
    cancelled: false,
    total: 2,
  }
  compareInvestmentsMock.mockResolvedValue(response)

  render(
    <InvestmentModal
      open
      locale="chs"
      gameNames={getGameNames()}
      condCatalog={getCondCatalog()}
      characters={[{ key: 'KaedeharaKazuha', level: 90, ascension: 6, constellation: 1, talent: { auto: 8, skill: 10, burst: 10 } }]}
      inventory={[]}
      base={makeBase(6)}
      onClose={() => {}}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: '金数分配' }))
  fireEvent.change(screen.getByLabelText('金数预算'), { target: { value: '1' } })
  fireEvent.click(screen.getByRole('button', { name: '换1人' }))

  fireEvent.click(screen.getByLabelText('选择备选角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '枫原万叶' } })
  fireEvent.click(screen.getByText('枫原万叶'))

  // Defaults to owned C1 (0 gold to swap, C2 = 1 gold).
  const acqSel = screen.getByLabelText('备选角色获取方式') as HTMLSelectElement
  expect(acqSel.value).toBe('owned')
  const maxSel = screen.getByLabelText('备选角色最多抽至') as HTMLSelectElement
  expect(Array.from(maxSel.options).map((o) => o.textContent)).toContain('C1 (0金)')
  expect(Array.from(maxSel.options).map((o) => o.textContent)).toContain('C2 (1金)')

  // Manually switch to unowned / new pull -> C0 = 1 gold!
  fireEvent.change(acqSel, { target: { value: 'new' } })
  expect(Array.from(maxSel.options).map((o) => o.textContent)).toContain('C0 (1金)')
  expect(Array.from(maxSel.options).map((o) => o.textContent)).toContain('C1 (2金)')

  fireEvent.click(screen.getByRole('button', { name: '开始完整精算' }))
  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledTimes(1))
  const submitted = compareInvestmentsMock.mock.calls[0]![0] as InvestmentRequest
  expect(submitted.mode).toBe('budget')
  expect(submitted.budgetReplacements).toHaveLength(1)
  expect(submitted.budgetReplacements![0]).toMatchObject({
    slotIndex: 1,
    owned: false,
    teammate: { character: { key: 'KaedeharaKazuha', constellation: 0 } },
  })
})

test('unowned 5-star with candidate 5-star weapon submits budgetReplacements, unlocks C6 team budget, and renders route summary cards', async () => {
  const response: InvestmentResponse = {
    baseline: {
      id: 'baseline',
      constellations: [6, 6],
      weapons: [false, false],
      cost: 0,
      value: 100000,
      stats: makeStats({ atk: 2400 }),
    },
    rows: [
      {
        id: 'r0@1:6-0/01',
        constellations: [6, 0],
        weapons: [false, true],
        cost: 2,
        replacedSlot: 1,
        replacementIndex: 0,
        value: 132000,
        stats: makeStats({ atk: 2400, pyro_dmg_: 0.722 }),
      },
      {
        id: 'r0@1:6-1/00',
        constellations: [6, 1],
        weapons: [false, false],
        cost: 2,
        replacedSlot: 1,
        replacementIndex: 0,
        value: 118000,
        stats: makeStats({ atk: 2400 }),
      },
    ],
    cancelled: false,
    total: 3,
  }
  compareInvestmentsMock.mockResolvedValue(response)

  const inventory: ICachedWeapon[] = []
  render(
    <InvestmentModal
      open
      locale="chs"
      gameNames={getGameNames()}
      condCatalog={getCondCatalog()}
      characters={[]}
      inventory={inventory}
      base={makeBase(6)}
      onClose={() => {}}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: '金数分配' }))
  fireEvent.change(screen.getByLabelText('金数预算'), { target: { value: '2' } })
  // All original members are C6 so budget=2 is initially unreachable.
  expect(screen.getByRole('button', { name: '开始完整精算' })).toBeDisabled()

  fireEvent.click(screen.getByRole('button', { name: '换1人' }))
  fireEvent.click(screen.getByLabelText('选择备选角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '希诺宁' } })
  fireEvent.click(screen.getByText('希诺宁'))

  // Add Peak Patrol Song (岩峰巡歌, 1 gold) as candidate 5-star weapon.
  fireEvent.click(screen.getByLabelText('备选角色候选五星武器'))
  fireEvent.change(screen.getByPlaceholderText(/输入武器名称搜索/), { target: { value: '岩峰巡歌' } })
  fireEvent.click(screen.getByText('岩峰巡歌'))
  const confirmWep = screen.queryByRole('button', { name: /确认武器与被动/ })
  if (confirmWep) fireEvent.click(confirmWep)

  // Now budget=2 is reachable via Xilonen C1 (2g) or Xilonen C0+R1 (1g+1g=2g)!
  const runBtn = screen.getByRole('button', { name: '开始完整精算' })
  expect(runBtn).toBeEnabled()
  fireEvent.click(runBtn)

  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledTimes(1))
  const submitted = compareInvestmentsMock.mock.calls[0]![0] as InvestmentRequest
  expect(submitted.budgetReplacements?.[0]).toMatchObject({
    slotIndex: 1,
    owned: false,
    candidate: { cost: 1, weapon: { key: 'PeakPatrolSong', level: 90, refinement: 1 } },
  })

  // Route summary strip + replacement label + delta rendered cleanly.
  const routeStrip = await screen.findByLabelText('各路线最优对比')
  expect(routeStrip).toHaveTextContent('原队路线最优')
  expect(routeStrip).toHaveTextContent('含 希诺宁 最优')
  expect((compareInvestmentsMock.mock.calls[0]![0] as InvestmentRequest).replacementScope).toBe('one')
  expect((compareInvestmentsMock.mock.calls[0]![0] as InvestmentRequest).standardWeaponsFree).toBe(true)
  expect(screen.getByText(/换 希诺宁 C0（替班尼特·新抽1金）；希诺宁：岩峰巡歌/)).toBeInTheDocument()
  expect(screen.getByText(/换 希诺宁 C1（替班尼特·新抽2金）/)).toBeInTheDocument()
})

test('0-gold base weapon hides unowned 5-star weapons when inventory is empty, allows owned 5-star copies with inventory binding, and locks Aloy/Traveler constellations', async () => {
  const response: InvestmentResponse = {
    baseline: { id: 'baseline', constellations: [0, 0], weapons: [false, false], cost: 0, value: 100000 },
    rows: [
      { id: 'r0@1:0-0/00', constellations: [0, 0], weapons: [false, false], cost: 1, replacedSlot: 1, replacementIndex: 0, value: 120000 },
    ],
    cancelled: false,
    total: 2,
  }
  compareInvestmentsMock.mockResolvedValue(response)

  // Case 1: Empty inventory + Aloy in original team -> Aloy constellation locked as non-pullable 5★;
  // Freedom-Sworn hidden from 0-gold base weapon picker (only available in candidate 5★ weapon picker).
  const baseWithAloy = makeBase(0)
  baseWithAloy.live.character = { key: 'Aloy', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }
  baseWithAloy.live.weapon = { key: 'FavoniusWarbow', level: 90, ascension: 6, refinement: 1, location: '', lock: false }
  baseWithAloy.live.targetTag = listCharacterFormulas('Aloy')[0]!.tag

  const { unmount } = render(
    <InvestmentModal
      open
      locale="chs"
      gameNames={getGameNames()}
      condCatalog={getCondCatalog()}
      characters={[]}
      inventory={[]}
      base={baseWithAloy}
      onClose={() => {}}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: '金数分配' }))
  expect(screen.getByText('非抽卡五星命座固定为当前 C0')).toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: '换1人' }))
  fireEvent.click(screen.getByLabelText('选择备选角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '枫原万叶' } })
  fireEvent.click(screen.getByText('枫原万叶'))

  // Open 0-gold base weapon picker with empty inventory -> Freedom-Sworn (苍古自由之誓) MUST NOT appear; 4★ Favonius Sword DOES appear.
  fireEvent.click(screen.getByLabelText('选择备选角色初始武器'))
  fireEvent.change(screen.getByPlaceholderText(/输入武器名称搜索/), { target: { value: '苍古自由之誓' } })
  expect(screen.queryByText('苍古自由之誓')).not.toBeInTheDocument()
  fireEvent.change(screen.getByPlaceholderText(/输入武器名称搜索/), { target: { value: '西风剑' } })
  expect(screen.getAllByText('西风剑').length).toBeGreaterThan(0)
  unmount()

  // Case 2: Inventory has an idle Freedom-Sworn -> selectable as 0-gold base weapon, locked to owned copy id & Lv/R.
  const ownedInventory: ICachedWeapon[] = [
    { id: 'w_fs_owned', key: 'FreedomSworn', level: 90, ascension: 6, refinement: 2, location: '', lock: true },
  ]
  render(
    <InvestmentModal
      open
      locale="chs"
      gameNames={getGameNames()}
      condCatalog={getCondCatalog()}
      characters={[]}
      inventory={ownedInventory}
      base={makeBase(6)}
      onClose={() => {}}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: '金数分配' }))
  fireEvent.change(screen.getByLabelText('金数预算'), { target: { value: '1' } })
  fireEvent.click(screen.getByRole('button', { name: '换1人' }))
  fireEvent.click(screen.getByLabelText('选择备选角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '枫原万叶' } })
  fireEvent.click(screen.getByText('枫原万叶'))

  fireEvent.click(screen.getByLabelText('选择备选角色初始武器'))
  fireEvent.change(screen.getByPlaceholderText(/输入武器名称搜索/), { target: { value: '苍古自由之誓' } })
  fireEvent.click(screen.getByText('苍古自由之誓'))
  const confirmWep = screen.queryByRole('button', { name: /确认武器与被动/ })
  if (confirmWep) fireEvent.click(confirmWep)

  const copySelect = screen.getByLabelText('备选角色初始库存五星副本') as HTMLSelectElement
  expect(copySelect.value).toBe('w_fs_owned')
  expect(copySelect.selectedOptions[0]?.textContent).toContain('Lv.90 R2 · 0金')

  // Candidate 5-star weapon dropdown must NOT offer the same inventory copy already equipped as base weapon.
  fireEvent.click(screen.getByLabelText('备选角色候选五星武器'))
  fireEvent.change(screen.getByPlaceholderText(/输入武器名称搜索/), { target: { value: '苍古自由之誓' } })
  const fsMatches = screen.getAllByText('苍古自由之誓')
  fireEvent.click(fsMatches[fsMatches.length - 1]!)
  const confirmCandWep = screen.queryByRole('button', { name: /确认武器与被动/ })
  if (confirmCandWep) fireEvent.click(confirmCandWep)
  const candSourceSel = screen.getByLabelText('备选角色候选武器获取方式') as HTMLSelectElement
  expect(Array.from(candSourceSel.options).map((o) => o.value)).toEqual(['new'])
  // Remove candidate weapon before verifying base-weapon-only submit.
  fireEvent.click(screen.getByRole('button', { name: '移除' }))

  fireEvent.click(screen.getByRole('button', { name: '开始完整精算' }))
  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledTimes(1))
  const submitted = compareInvestmentsMock.mock.calls[0]![0] as InvestmentRequest
  expect(submitted.budgetReplacements?.[0]).toMatchObject({
    baseWeaponOwnedId: 'w_fs_owned',
    teammate: { weapon: { key: 'FreedomSworn', level: 90, refinement: 2 } },
  })
})

test('budget mode 全替换 mixes current teammates with up to 3 candidates via replacementScope auto', async () => {
  compareInvestmentsMock.mockResolvedValue({
    baseline: { id: 'baseline', constellations: [0, 0, 0, 0], weapons: [false, false, false, false], cost: 0, value: 100000 },
    rows: [],
    cancelled: false,
    total: 1,
  })
  const base = makeBase(1)
  base.live.teammates = [
    base.live.teammates![0]!,
    { character: { key: 'Furina', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }, weapon: { key: 'FavoniusSword', level: 90, ascension: 6, refinement: 1, location: '', lock: false } },
    { character: { key: 'KukiShinobu', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }, weapon: { key: 'FavoniusSword', level: 90, ascension: 6, refinement: 1, location: '', lock: false } },
  ]
  render(
    <InvestmentModal
      open
      locale="chs"
      gameNames={getGameNames()}
      condCatalog={getCondCatalog()}
      characters={[
        { key: 'Diluc', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } },
        { key: 'Xilonen', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } },
      ]}
      inventory={[]}
      base={base}
      onClose={() => {}}
    />
  )
  fireEvent.click(screen.getByRole('button', { name: '金数分配' }))
  fireEvent.click(screen.getByRole('button', { name: '全替换' }))
  expect(screen.getByText(/从原队 3 名队友与最多 3 名备选角色中混选最优 3 人/)).toBeInTheDocument()

  fireEvent.click(screen.getByLabelText('选择备选角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '希诺宁' } })
  fireEvent.click(screen.getByText('希诺宁'))

  const runBtn = screen.getByRole('button', { name: '开始完整精算' })
  expect(runBtn).toBeEnabled()
  fireEvent.click(runBtn)
  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledTimes(1))
  const submitted = compareInvestmentsMock.mock.calls[0]![0] as InvestmentRequest
  expect(submitted.replacementScope).toBe('auto')
})
