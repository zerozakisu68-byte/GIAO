import React from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { getCondCatalog, getGameNames, investmentScenarios, listCharacterFormulas, type EvaluatedStats, type ICachedArtifact, type ICachedWeapon, type InvestmentRequest, type InvestmentResponse } from '@giao/go-bridge'
import { InvestmentModal } from '../components/optimizer/InvestmentModal'
import { clampWeaponAscension } from '../components/optimizer/InvestmentReplacementPanel'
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

function makeBase(withTeammate = true): Pick<InvestmentRequest, 'live' | 'optimization'> {
  const mainChar = { key: 'Diluc' as const, level: 90, ascension: 6 as const, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }
  const mainWeapon = { key: 'FavoniusGreatsword' as const, level: 90, ascension: 6 as const, refinement: 1 as const, location: '' as const, lock: false }
  const targetTag = listCharacterFormulas('Diluc').find((f) => f.name === 'skill_first')!.tag
  const teammates = withTeammate
    ? [{
        character: { key: 'Bennett' as const, level: 90, ascension: 6 as const, constellation: 5, talent: { auto: 6, skill: 8, burst: 10 } },
        weapon: { key: 'FavoniusSword' as const, level: 90, ascension: 6 as const, refinement: 5 as const, location: '' as const, lock: false },
      }]
    : []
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

test('standalone teammate replacement tab configures replacement stats/triggers and submits replace request', async () => {
  const response: InvestmentResponse = {
    baseline: { id: 'baseline', constellations: [0, 5], weapons: [false, false], cost: 0, value: 100000 },
    rows: [{ id: 'replace-1-Diona', constellations: [0, 6], weapons: [false, false], cost: 0, replacedSlot: 1, value: 112500 }],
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
      characters={[{ key: 'Diona', level: 80, ascension: 6, constellation: 4, talent: { auto: 1, skill: 8, burst: 8 } }]}
      inventory={[]}
      base={makeBase(true)}
      onClose={() => {}}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: '替换队友' }))
  const runBtn = screen.getByRole('button', { name: '开始替换对比' })
  expect(runBtn).toBeDisabled()

  fireEvent.click(screen.getByLabelText('选择替换角色'))
  const search = screen.getByPlaceholderText(/输入角色中文名/)
  fireEvent.change(search, { target: { value: '迪奥娜' } })
  fireEvent.click(screen.getByText('迪奥娜'))

  // Prefilled from roster (C4, burst Lv.8), then adjusted by user to C6 and burst Lv.10.
  const constSelect = screen.getByLabelText('替换角色命座') as HTMLSelectElement
  expect(constSelect.value).toBe('4')
  fireEvent.change(constSelect, { target: { value: '6' } })
  fireEvent.change(screen.getByLabelText('替换角色爆发 Q'), { target: { value: '10' } })

  // Diona activates Polestar Field availability for the post-replacement team.
  fireEvent.click(screen.getByLabelText('替换后处于星辉领域'))
  fireEvent.change(screen.getByLabelText('替换后星辉领域层数'), { target: { value: '6' } })

  expect(runBtn).not.toBeDisabled()
  fireEvent.click(runBtn)

  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledTimes(1))
  const submitted = compareInvestmentsMock.mock.calls[0]![0] as InvestmentRequest
  expect(submitted.mode).toBe('replace')
  expect(submitted.replacement?.slotIndex).toBe(1)
  expect(submitted.replacement?.teammate.character.key).toBe('Diona')
  expect(submitted.replacement?.teammate.character.constellation).toBe(6)
  expect(submitted.replacement?.teammate.character.talent.burst).toBe(10)
  expect(submitted.replacement?.teamConditionals).toEqual(
    expect.arrayContaining([
      { src: 'all', sheet: 'reaction', name: 'polestarActive', value: 1 },
      { src: 'all', sheet: 'reaction', name: 'polestarStacks', value: 6 },
    ])
  )

  expect(await screen.findByText('+12.5% (+12,500)')).toBeInTheDocument()
  expect(screen.getByText('112,500')).toBeInTheDocument()

  // Enabling re-optimization switches submission mode to replace_opt.
  fireEvent.click(screen.getByLabelText('重新优化圣遗物后比较'))
  fireEvent.click(screen.getByRole('button', { name: '重新优化并对比' }))
  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledTimes(2))
  expect((compareInvestmentsMock.mock.calls[1]![0] as InvestmentRequest).mode).toBe('replace_opt')
})

test('solo team shows clear empty notice in teammate replacement tab', () => {
  render(
    <InvestmentModal
      open
      locale="chs"
      gameNames={getGameNames()}
      condCatalog={getCondCatalog()}
      characters={[]}
      inventory={[]}
      base={makeBase(false)}
      onClose={() => {}}
    />
  )
  fireEvent.click(screen.getByRole('button', { name: '替换队友' }))
  expect(screen.getByText(/当前为单人队伍/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '开始替换对比' })).toBeDisabled()
})

test('multi-write conditional toggles (Kazuha master off, Durin C2 melt, Scroll uncheck) never drop updates', async () => {
  const response: InvestmentResponse = {
    baseline: { id: 'baseline', constellations: [0, 5], weapons: [false, false], cost: 0, value: 100000 },
    rows: [{ id: 'replace-1-test', constellations: [0, 2], weapons: [false, false], cost: 0, replacedSlot: 1, value: 110000 }],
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
      characters={[]}
      inventory={[]}
      base={makeBase(true)}
      onClose={() => {}}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: '替换队友' }))
  // 1) Kazuha: enable Pyro + Hydro swirl, then turn off master switch -> both swirl conditionals cleared.
  fireEvent.click(screen.getByLabelText('选择替换角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '枫原万叶' } })
  fireEvent.click(screen.getByText('枫原万叶'))
  const master = screen.getByLabelText('万叶 · 扩散元素增伤总开关')
  fireEvent.click(master)
  fireEvent.click(screen.getByLabelText('触发火扩散反应'))
  fireEvent.click(screen.getByLabelText('触发水扩散反应'))
  fireEvent.click(master)
  fireEvent.click(screen.getByRole('button', { name: '开始替换对比' }))
  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledTimes(1))
  const kazuhaReq = compareInvestmentsMock.mock.calls[0]![0] as InvestmentRequest
  expect(kazuhaReq.replacement?.conditionals.filter((c) => c.sheet === 'KaedeharaKazuha')).toEqual([])

  // 2) Durin C2: check Melt -> keeps BOTH a1WhiteMelt AND c2AfterBurst.
  fireEvent.click(screen.getByLabelText('选择替换角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '杜林' } })
  fireEvent.click(screen.getByText('杜林'))
  fireEvent.change(screen.getByLabelText('替换角色命座'), { target: { value: '2' } })
  fireEvent.click(screen.getByLabelText('融化'))
  fireEvent.click(screen.getByRole('button', { name: '开始替换对比' }))
  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledTimes(2))
  const durinReq = compareInvestmentsMock.mock.calls[1]![0] as InvestmentRequest
  expect(durinReq.replacement?.conditionals).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ sheet: 'Durin', name: 'c2Cryo', value: 'cryo' }),
      expect.objectContaining({ sheet: 'Durin', name: 'c2AfterBurst', value: 1 }),
    ])
  )

  // 3) Scroll of the Hero of Cinder City: check Pyro then uncheck Pyro -> react_pyro fully removed.
  fireEvent.click(screen.getByLabelText('选择替换角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '希诺宁' } })
  fireEvent.click(screen.getByText('希诺宁'))
  fireEvent.click(screen.getByLabelText('选择替换角色辅助套装'))
  fireEvent.change(screen.getByPlaceholderText(/搜索套装/), { target: { value: '烬城勇者绘卷' } })
  fireEvent.click(screen.getByText('烬城勇者绘卷'))
  const pyroBox = screen.getByLabelText('火')
  fireEvent.click(pyroBox)
  fireEvent.click(pyroBox)
  fireEvent.click(screen.getByRole('button', { name: '开始替换对比' }))
  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledTimes(3))
  const scrollReq = compareInvestmentsMock.mock.calls[2]![0] as InvestmentRequest
  expect(scrollReq.replacement?.conditionals.filter((c) => c.sheet === 'ScrollOfTheHeroOfCinderCity')).toEqual([])
})

test('manual 4pc set preserves equipped artifact stats, allows stat overrides, and preserves ascended weapon milestones', async () => {
  const response: InvestmentResponse = {
    baseline: { id: 'baseline', constellations: [0, 5], weapons: [false, false], cost: 0, value: 100000 },
    rows: [{ id: 'replace-1-Xilonen', constellations: [0, 0], weapons: [false, false], cost: 0, replacedSlot: 1, value: 120000 }],
    cancelled: false,
    total: 2,
  }
  compareInvestmentsMock.mockResolvedValue(response)

  const xilonenArts: ICachedArtifact[] = (['flower', 'plume', 'sands', 'goblet', 'circlet'] as const).map((slot, idx) => ({
    id: `xil_${idx}`,
    setKey: 'ArchaicPetra',
    slotKey: slot,
    rarity: 5,
    level: 20,
    mainStatKey: slot === 'flower' ? 'hp' : slot === 'plume' ? 'atk' : 'def_',
    mainStatVal: slot === 'flower' ? 4780 : slot === 'plume' ? 311 : 58.3,
    location: 'Xilonen',
    lock: true,
    substats: [{ key: 'def_', value: 15, rolls: [15], efficiency: 1, accurateValue: 15 }],
    unactivatedSubstats: [],
  }))
  const inventory: ICachedWeapon[] = [
    { id: 'w_fav', key: 'FavoniusSword', level: 80, ascension: 6, refinement: 5, location: 'Xilonen', lock: true },
  ]
  const base = makeBase(true)
  base.optimization.allArtifacts = xilonenArts

  expect(clampWeaponAscension(80, 6, 6)).toBe(6)
  expect(clampWeaponAscension(70, 5, 6)).toBe(5)
  expect(clampWeaponAscension(20, 1, 6)).toBe(1)
  expect(clampWeaponAscension(70, 5, 4)).toBe(4)

  render(
    <InvestmentModal
      open
      locale="chs"
      gameNames={getGameNames()}
      condCatalog={getCondCatalog()}
      characters={[{ key: 'Xilonen', level: 90, ascension: 6, constellation: 0, talent: { auto: 6, skill: 10, burst: 8 } }]}
      inventory={inventory}
      base={base}
      onClose={() => {}}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: '替换队友' }))
  fireEvent.click(screen.getByLabelText('选择替换角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '希诺宁' } })
  fireEvent.click(screen.getByText('希诺宁'))

  // Ascended 80/90 weapon stays at ascension 6 (80/90), not downgraded to 80/80.
  expect((screen.getByLabelText('替换角色武器等级') as HTMLSelectElement).value).toBe('80/6')

  // Switch to manual 4pc set -> retains all 5 equipped artifacts while setting set4.
  fireEvent.click(screen.getByLabelText('手动指定辅助 4 件套'))
  fireEvent.click(screen.getByLabelText('选择替换角色辅助套装'))
  fireEvent.change(screen.getByPlaceholderText(/搜索套装/), { target: { value: '昔日宗室之仪' } })
  fireEvent.click(screen.getByText('昔日宗室之仪'))

  // Enter manual DEF stat override.
  fireEvent.change(screen.getByLabelText('替换角色面板覆盖 防御力'), { target: { value: '3800' } })

  fireEvent.click(screen.getByRole('button', { name: '开始替换对比' }))
  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledTimes(1))
  const submitted = compareInvestmentsMock.mock.calls[0]![0] as InvestmentRequest
  expect(submitted.replacement?.teammate.weapon.level).toBe(80)
  expect(submitted.replacement?.teammate.weapon.ascension).toBe(6)
  expect(submitted.replacement?.teammate.set4).toBe('NoblesseOblige')
  expect(submitted.replacement?.teammate.artifacts).toHaveLength(5)
  expect(submitted.replacement?.teammate.statOverrides).toEqual({ def: 3800 })
})

test('unequipped replacement character with capped team scaling auto-fills official buff cap by default', async () => {
  const response: InvestmentResponse = {
    baseline: { id: 'baseline', constellations: [0, 5], weapons: [false, false], cost: 0, value: 100000 },
    rows: [{ id: 'replace-1-Chevreuse', constellations: [0, 0], weapons: [false, false], cost: 0, replacedSlot: 1, value: 118000 }],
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
      characters={[]}
      inventory={[]}
      base={makeBase(true)}
      onClose={() => {}}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: '替换队友' }))
  fireEvent.click(screen.getByLabelText('选择替换角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '夏沃蕾' } })
  fireEvent.click(screen.getByText('夏沃蕾'))

  const autoCapBox = screen.getByLabelText('转模属性按上限吃满')
  expect(autoCapBox).toBeChecked()
  expect((screen.getByLabelText('替换角色面板覆盖 生命值') as HTMLInputElement).value).toBe('40000')

  fireEvent.click(screen.getByRole('button', { name: '开始替换对比' }))
  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledTimes(1))
  expect((compareInvestmentsMock.mock.calls[0]![0] as InvestmentRequest).replacement?.teammate.statOverrides).toEqual({ hp: 40000 })

  // Unchecking auto-cap clears the auto-filled stat override.
  fireEvent.click(autoCapBox)
  expect((screen.getByLabelText('替换角色面板覆盖 生命值') as HTMLInputElement).value).toBe('')
})

function makeMockStats(overrides: Partial<EvaluatedStats> = {}): EvaluatedStats {
  return {
    hp: 20000,
    atk: 2500,
    def: 800,
    eleMas: 100,
    enerRech_: 1.2,
    critRate_: 0.75,
    uncappedCritRate_: 0.75,
    critDMG_: 1.8,
    heal_: 0,
    pyro_dmg_: 0.466,
    hydro_dmg_: 0,
    electro_dmg_: 0,
    cryo_dmg_: 0,
    anemo_dmg_: 0,
    geo_dmg_: 0,
    dendro_dmg_: 0,
    physical_dmg_: 0,
    all_dmg_: 0,
    ...overrides,
  }
}

test('single replacement renders 8-stat main DPS delta strip and interactive roster bar switches target slot', async () => {
  const base = makeBase(true)
  base.live.teammates = [
    ...base.live.teammates!,
    {
      character: { key: 'Furina', level: 90, ascension: 6, constellation: 0, talent: { auto: 1, skill: 9, burst: 9 } },
      weapon: { key: 'FavoniusSword', level: 90, ascension: 6, refinement: 5, location: '', lock: false },
    },
  ]
  const response: InvestmentResponse = {
    baseline: {
      id: 'baseline',
      constellations: [0, 5, 0],
      weapons: [false, false, false],
      cost: 0,
      value: 100000,
      stats: makeMockStats({ atk: 2400, eleMas: 100, pyro_dmg_: 0.466 }),
    },
    rows: [
      {
        id: 'replace-2-Diona',
        constellations: [0, 5, 6],
        weapons: [false, false, false],
        cost: 0,
        replacedSlot: 2,
        value: 112000,
        stats: makeMockStats({ atk: 2700, eleMas: 300, pyro_dmg_: 0.466, all_dmg_: 0.2 }),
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
      characters={[{ key: 'Diona', level: 90, ascension: 6, constellation: 6, talent: { auto: 1, skill: 9, burst: 9 } }]}
      inventory={[]}
      base={base}
      onClose={() => {}}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: '替换队友' }))
  // Click slot 2 card (芙宁娜) in visual 4-slot roster bar.
  fireEvent.click(screen.getByRole('button', { name: /队友 2.*芙宁娜/ }))
  fireEvent.click(screen.getByLabelText('选择替换角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '迪奥娜' } })
  fireEvent.click(screen.getByText('迪奥娜'))

  fireEvent.click(screen.getByRole('button', { name: '开始替换对比' }))
  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledTimes(1))
  const submitted = compareInvestmentsMock.mock.calls[0]![0] as InvestmentRequest
  expect(submitted.replacement?.slotIndex).toBe(2)

  const strip = await screen.findByLabelText('主C面板变化对比')
  expect(strip).toBeInTheDocument()
  expect(strip).toHaveTextContent('+300')
  expect(strip).toHaveTextContent('+200')
  expect(strip).toHaveTextContent('+20.0%')
})

test('replacement panel omits constellation ladder toggle and compares C0 vs C2 via duplicate candidate with stat delta strip', async () => {
  const response: InvestmentResponse = {
    baseline: {
      id: 'baseline',
      constellations: [0, 5],
      weapons: [false, false],
      cost: 0,
      value: 100000,
      stats: makeMockStats({ atk: 2400, eleMas: 100 }),
    },
    rows: [
      {
        id: 'replace-0-1-KaedeharaKazuha-c0',
        constellations: [0, 0],
        weapons: [false, false],
        cost: 0,
        replacedSlot: 1,
        replacementIndex: 0,
        value: 105000,
        stats: makeMockStats({ atk: 2400, eleMas: 100, pyro_dmg_: 0.866 }),
      },
      {
        id: 'replace-1-1-KaedeharaKazuha-c2',
        constellations: [0, 2],
        weapons: [false, false],
        cost: 0,
        replacedSlot: 1,
        replacementIndex: 1,
        value: 120000,
        stats: makeMockStats({ atk: 2400, eleMas: 300, pyro_dmg_: 0.866 }),
      },
    ],
    cancelled: false,
    total: 3,
  }
  compareInvestmentsMock.mockResolvedValue(response)

  render(
    <InvestmentModal
      open
      locale="chs"
      gameNames={getGameNames()}
      condCatalog={getCondCatalog()}
      characters={[{ key: 'KaedeharaKazuha', level: 90, ascension: 6, constellation: 0, talent: { auto: 8, skill: 10, burst: 10 } }]}
      inventory={[]}
      base={makeBase(true)}
      onClose={() => {}}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: '替换队友' }))
  fireEvent.click(screen.getByLabelText('选择替换角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '枫原万叶' } })
  fireEvent.click(screen.getByText('枫原万叶'))

  // Constellation ladder toggle is intentionally removed from standalone replacement tab.
  expect(screen.queryByLabelText('同时对比替换角色各命座')).not.toBeInTheDocument()

  // Compare C0 vs C2 by duplicating candidate and setting explicit C2.
  fireEvent.click(screen.getByRole('button', { name: '复制方案' }))
  fireEvent.change(screen.getByLabelText('替换角色命座'), { target: { value: '2' } })

  fireEvent.click(screen.getByRole('button', { name: '开始替换对比' }))
  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledTimes(1))
  const submitted = compareInvestmentsMock.mock.calls[0]![0] as InvestmentRequest
  expect(submitted.replacements?.map((r) => r.teammate.character.constellation)).toEqual([0, 2])

  expect(await screen.findByText(/共 2 组替换方案/)).toBeInTheDocument()
  expect(screen.getByText(/对照 班尼特 C5 R5/)).toBeInTheDocument()
  expect(screen.getByText('+5.0%')).toBeInTheDocument()
  expect(screen.getByText('+20.0%')).toBeInTheDocument()

  // Expand the C2 row (#1 ranked) to inspect its 8-stat delta strip.
  const detailButtons = screen.getAllByRole('button', { name: '面板对比' })
  fireEvent.click(detailButtons[0]!)
  const expanded = await screen.findByLabelText('主C面板变化对比')
  expect(expanded).toHaveTextContent('枫原万叶 C2')
  expect(expanded).toHaveTextContent('对比 班尼特 C5 R5')
  expect(expanded).toHaveTextContent('+200')
})

test('switching replacement weapon from a Lv.70 weapon to a 5-star weapon resets level to Lv.90/6 and R1, while re-selecting same weapon keeps custom level', async () => {
  const response: InvestmentResponse = {
    baseline: { id: 'baseline', constellations: [0, 5], weapons: [false, false], cost: 0, value: 100000 },
    rows: [{ id: 'replace-1-Mona', constellations: [0, 0], weapons: [false, false], cost: 0, replacedSlot: 1, value: 115000 }],
    cancelled: false,
    total: 2,
  }
  compareInvestmentsMock.mockResolvedValue(response)

  const inventory: ICachedWeapon[] = [
    { id: 'w_ttds', key: 'ThrillingTalesOfDragonSlayers', level: 70, ascension: 4, refinement: 5, location: 'Mona', lock: true },
  ]

  render(
    <InvestmentModal
      open
      locale="chs"
      gameNames={getGameNames()}
      condCatalog={getCondCatalog()}
      characters={[{ key: 'Mona', level: 90, ascension: 6, constellation: 0, talent: { auto: 6, skill: 8, burst: 10 } }]}
      inventory={inventory}
      base={makeBase(true)}
      onClose={() => {}}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: '替换队友' }))
  fireEvent.click(screen.getByLabelText('选择替换角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '莫娜' } })
  fireEvent.click(screen.getByText('莫娜'))

  // Starts with equipped Lv.70/70 R5 Thrilling Tales.
  expect((screen.getByLabelText('替换角色武器等级') as HTMLSelectElement).value).toBe('70/4')
  expect((screen.getByLabelText('替换角色武器精炼') as HTMLSelectElement).value).toBe('5')

  // Switch to a 5-star weapon (天空之卷): resets level to Lv.90 (90/6) and refinement to R1.
  fireEvent.click(screen.getByLabelText('选择替换角色武器'))
  fireEvent.change(screen.getByPlaceholderText(/输入武器名称搜索/), { target: { value: '天空之卷' } })
  fireEvent.click(screen.getByText('天空之卷'))
  const confirmWep = screen.queryByRole('button', { name: /确认武器与被动/ })
  if (confirmWep) fireEvent.click(confirmWep)

  expect((screen.getByLabelText('替换角色武器等级') as HTMLSelectElement).value).toBe('90/6')
  expect((screen.getByLabelText('替换角色武器精炼') as HTMLSelectElement).value).toBe('1')

  // Manually lower to Lv.80/90, then re-open picker and confirm the SAME weapon -> keeps Lv.80/90.
  fireEvent.change(screen.getByLabelText('替换角色武器等级'), { target: { value: '80/6' } })
  fireEvent.click(screen.getByLabelText('选择替换角色武器'))
  fireEvent.change(screen.getByPlaceholderText(/输入武器名称搜索/), { target: { value: '天空之卷' } })
  const skywardMatches = screen.getAllByText('天空之卷')
  fireEvent.click(skywardMatches[skywardMatches.length - 1]!)
  const confirmSame = screen.queryByRole('button', { name: /确认武器与被动/ })
  if (confirmSame) fireEvent.click(confirmSame)
  expect((screen.getByLabelText('替换角色武器等级') as HTMLSelectElement).value).toBe('80/6')
})

test('multi-candidate replacement list submits replacements array, renders ranking table with baseline ref, and expands row stats', async () => {
  const response: InvestmentResponse = {
    baseline: {
      id: 'baseline',
      constellations: [0, 5],
      weapons: [false, false],
      cost: 0,
      value: 100000,
      stats: makeMockStats({ atk: 2400, eleMas: 100 }),
    },
    rows: [
      {
        id: 'replace-1-1-KaedeharaKazuha-c0',
        constellations: [0, 0],
        weapons: [false, false],
        cost: 0,
        replacedSlot: 1,
        replacementIndex: 1,
        value: 122000,
        stats: makeMockStats({ atk: 2400, eleMas: 100, pyro_dmg_: 0.866 }),
      },
      {
        id: 'replace-0-1-Diona-c6',
        constellations: [0, 6],
        weapons: [false, false],
        cost: 0,
        replacedSlot: 1,
        replacementIndex: 0,
        value: 112000,
        stats: makeMockStats({ atk: 2400, eleMas: 300 }),
      },
    ],
    cancelled: false,
    total: 3,
  }
  compareInvestmentsMock.mockResolvedValue(response)

  render(
    <InvestmentModal
      open
      locale="chs"
      gameNames={getGameNames()}
      condCatalog={getCondCatalog()}
      characters={[
        { key: 'Diona', level: 90, ascension: 6, constellation: 6, talent: { auto: 1, skill: 9, burst: 9 } },
        { key: 'KaedeharaKazuha', level: 90, ascension: 6, constellation: 0, talent: { auto: 8, skill: 10, burst: 10 } },
      ]}
      inventory={[]}
      base={makeBase(true)}
      onClose={() => {}}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: '替换队友' }))
  // Candidate #1: Diona
  fireEvent.click(screen.getByLabelText('选择替换角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '迪奥娜' } })
  fireEvent.click(screen.getByText('迪奥娜'))

  // Add Candidate #2: Kazuha
  fireEvent.click(screen.getByRole('button', { name: '添加对比方案' }))
  fireEvent.click(screen.getByLabelText('选择替换角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '枫原万叶' } })
  fireEvent.click(screen.getByText('枫原万叶'))

  fireEvent.click(screen.getByRole('button', { name: '开始替换对比' }))
  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledTimes(1))
  const submitted = compareInvestmentsMock.mock.calls[0]![0] as InvestmentRequest
  expect(submitted.replacements).toHaveLength(2)
  expect(submitted.replacements?.map((r) => r.teammate.character.key)).toEqual(['Diona', 'KaedeharaKazuha'])

  expect(await screen.findByText(/共 2 组替换方案/)).toBeInTheDocument()
  expect(screen.getByText(/对照 班尼特 C5 R5/)).toBeInTheDocument()
  expect(screen.getByText('最优')).toBeInTheDocument()
  expect(screen.getByText('+22.0%')).toBeInTheDocument()
  expect(screen.getByText('+12.0%')).toBeInTheDocument()

  // Expand #2 (Diona) row to inspect its stat delta strip.
  const detailBtns = screen.getAllByRole('button', { name: '面板对比' })
  fireEvent.click(detailBtns[1]!)
  const strip = await screen.findByLabelText('主C面板变化对比')
  expect(strip).toHaveTextContent('迪奥娜 C6')
  expect(strip).toHaveTextContent('对比 班尼特 C5 R5')
  expect(strip).toHaveTextContent('+200')
})

test('C6 replacement displays effective C3/C5 +3 talent levels while submitting raw base 1-10 values', async () => {
  const response: InvestmentResponse = {
    baseline: { id: 'baseline', constellations: [0, 5], weapons: [false, false], cost: 0, value: 100000 },
    rows: [{ id: 'replace-1-Faruzan', constellations: [0, 6], weapons: [false, false], cost: 0, replacedSlot: 1, value: 130000 }],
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
      characters={[{ key: 'Faruzan', level: 90, ascension: 6, constellation: 6, talent: { auto: 10, skill: 10, burst: 10 } }]}
      inventory={[]}
      base={makeBase(true)}
      onClose={() => {}}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: '替换队友' }))
  // Original C5 Bennett (base 6/8/10, C3 skill +3, C5 burst +3) displays effective 6/11/13.
  expect(screen.getByText(/Lv\.90 · 6\/11\/13/)).toBeInTheDocument()

  fireEvent.click(screen.getByLabelText('选择替换角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '珐露珊' } })
  fireEvent.click(screen.getByText('珐露珊'))

  const autoSel = screen.getByLabelText('替换角色普攻 A') as HTMLSelectElement
  const skillSel = screen.getByLabelText('替换角色战技 E') as HTMLSelectElement
  const burstSel = screen.getByLabelText('替换角色爆发 Q') as HTMLSelectElement
  // Underlying values stay base 10 so engine applies +3 once, while visible labels show Lv.13 for E/Q.
  expect(autoSel.value).toBe('10')
  expect(skillSel.value).toBe('10')
  expect(burstSel.value).toBe('10')
  expect(autoSel.selectedOptions[0]?.textContent).toBe('Lv.10')
  expect(skillSel.selectedOptions[0]?.textContent).toBe('Lv.13')
  expect(burstSel.selectedOptions[0]?.textContent).toBe('Lv.13')
  expect(screen.getAllByText('+3')).toHaveLength(2)

  fireEvent.click(screen.getByRole('button', { name: '开始替换对比' }))
  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledTimes(1))
  const submitted = compareInvestmentsMock.mock.calls[0]![0] as InvestmentRequest
  expect(submitted.replacement?.teammate.character.talent).toEqual({ auto: 10, skill: 10, burst: 10 })
  expect(await screen.findByText('10/13/13')).toBeInTheDocument()
})

test('auto-cap toggle and weapon switch only update relevant cap stats and preserve other manual overrides', async () => {
  const response: InvestmentResponse = {
    baseline: { id: 'baseline', constellations: [0, 5], weapons: [false, false], cost: 0, value: 100000 },
    rows: [{ id: 'replace-1-Xilonen', constellations: [0, 0], weapons: [false, false], cost: 0, replacedSlot: 1, value: 125000 }],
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
      characters={[{ key: 'Xilonen', level: 90, ascension: 6, constellation: 0, talent: { auto: 6, skill: 10, burst: 8 } }]}
      inventory={[]}
      base={makeBase(true)}
      onClose={() => {}}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: '替换队友' }))
  fireEvent.click(screen.getByLabelText('选择替换角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '希诺宁' } })
  fireEvent.click(screen.getByText('希诺宁'))

  // Enter manual ER & HP overrides first.
  fireEvent.change(screen.getByLabelText('替换角色面板覆盖 充能 (%)'), { target: { value: '220' } })
  fireEvent.change(screen.getByLabelText('替换角色面板覆盖 生命值'), { target: { value: '28000' } })

  // Switch weapon to Peak Patrol Song (岩峰巡歌, cap DEF 3200) -> fills DEF 3200 AND preserves ER 220 & HP 28000.
  fireEvent.click(screen.getByLabelText('选择替换角色武器'))
  fireEvent.change(screen.getByPlaceholderText(/输入武器名称搜索/), { target: { value: '岩峰巡歌' } })
  fireEvent.click(screen.getByText('岩峰巡歌'))
  const confirmWep = screen.queryByRole('button', { name: /确认武器与被动/ })
  if (confirmWep) fireEvent.click(confirmWep)

  expect((screen.getByLabelText('替换角色面板覆盖 防御力') as HTMLInputElement).value).toBe('3200')
  expect((screen.getByLabelText('替换角色面板覆盖 充能 (%)') as HTMLInputElement).value).toBe('220')
  expect((screen.getByLabelText('替换角色面板覆盖 生命值') as HTMLInputElement).value).toBe('28000')

  // Unchecking auto-cap removes only DEF, preserving ER 220 & HP 28000.
  const autoCapBox = screen.getByLabelText('转模属性按上限吃满')
  expect(autoCapBox).toBeChecked()
  fireEvent.click(autoCapBox)
  expect((screen.getByLabelText('替换角色面板覆盖 防御力') as HTMLInputElement).value).toBe('')
  expect((screen.getByLabelText('替换角色面板覆盖 充能 (%)') as HTMLInputElement).value).toBe('220')
  expect((screen.getByLabelText('替换角色面板覆盖 生命值') as HTMLInputElement).value).toBe('28000')

  // Re-checking auto-cap fills DEF 3200 again while keeping ER 220 & HP 28000.
  fireEvent.click(autoCapBox)
  expect((screen.getByLabelText('替换角色面板覆盖 防御力') as HTMLInputElement).value).toBe('3200')
  expect((screen.getByLabelText('替换角色面板覆盖 充能 (%)') as HTMLInputElement).value).toBe('220')
  expect((screen.getByLabelText('替换角色面板覆盖 生命值') as HTMLInputElement).value).toBe('28000')
})

test('DMG% delta cells follow active target elements (ignoring unrelated elements) and separate mixed multi-frame elements', async () => {
  const response: InvestmentResponse = {
    baseline: {
      id: 'baseline',
      constellations: [0, 5],
      weapons: [false, false],
      cost: 0,
      value: 100000,
      stats: makeMockStats({ pyro_dmg_: 0.466, cryo_dmg_: 0.2, physical_dmg_: 0.25, hydro_dmg_: 0 }),
    },
    rows: [
      {
        id: 'replace-1-Diona',
        constellations: [0, 6],
        weapons: [false, false],
        cost: 0,
        replacedSlot: 1,
        value: 108000,
        // Unrelated hydro_dmg_ spiked to +92%, cryo_dmg_ increased by +15%, physical_dmg_ increased by +10%, pyro_dmg_ unchanged.
        stats: makeMockStats({ pyro_dmg_: 0.466, cryo_dmg_: 0.35, physical_dmg_: 0.35, hydro_dmg_: 0.92 }),
      },
    ],
    cancelled: false,
    total: 2,
  }
  compareInvestmentsMock.mockResolvedValue(response)

  const { rerender } = render(
    <InvestmentModal
      open
      locale="chs"
      gameNames={getGameNames()}
      condCatalog={getCondCatalog()}
      characters={[{ key: 'Diona', level: 90, ascension: 6, constellation: 6, talent: { auto: 1, skill: 9, burst: 9 } }]}
      inventory={[]}
      targetElements={['pyro']}
      base={makeBase(true)}
      onClose={() => {}}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: '替换队友' }))
  fireEvent.click(screen.getByLabelText('选择替换角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '迪奥娜' } })
  fireEvent.click(screen.getByText('迪奥娜'))
  fireEvent.click(screen.getByRole('button', { name: '开始替换对比' }))

  const pyroStrip = await screen.findByLabelText('主C面板变化对比')
  expect(pyroStrip).toHaveTextContent('火元素／全伤')
  expect(pyroStrip).toHaveTextContent('46.6%')
  // Unrelated Hydro +92% spike must NOT appear on a Pyro target!
  expect(pyroStrip).not.toHaveTextContent('92.0%')
  expect(pyroStrip).toHaveTextContent('火元素／全伤46.6%—')

  // Multi-frame target with Physical + Cryo renders both distinct cells with exact deltas.
  rerender(
    <InvestmentModal
      open
      locale="chs"
      gameNames={getGameNames()}
      condCatalog={getCondCatalog()}
      characters={[{ key: 'Diona', level: 90, ascension: 6, constellation: 6, talent: { auto: 1, skill: 9, burst: 9 } }]}
      inventory={[]}
      targetElements={['physical', 'cryo']}
      base={makeBase(true)}
      onClose={() => {}}
    />
  )
  const mixedStrip = screen.getByLabelText('主C面板变化对比')
  expect(mixedStrip).toHaveTextContent('物理／全伤')
  expect(mixedStrip).toHaveTextContent('+10.0%')
  expect(mixedStrip).toHaveTextContent('冰元素／全伤')
  expect(mixedStrip).toHaveTextContent('+15.0%')
})

test('Moonsign Ascendant team shows outsider toggle card and manual hint without auto-filling outsider stats', async () => {
  const response: InvestmentResponse = {
    baseline: { id: 'baseline', constellations: [0, 0, 0], weapons: [false, false, false], cost: 0, value: 100000 },
    rows: [{ id: 'replace-2-KaedeharaKazuha', constellations: [0, 0, 0], weapons: [false, false, false], cost: 0, replacedSlot: 2, value: 115000 }],
    cancelled: false,
    total: 2,
  }
  compareInvestmentsMock.mockResolvedValue(response)

  const base = makeBase(true)
  base.live.character = { key: 'Flins', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }
  base.live.weapon = { key: 'FavoniusLance', level: 90, ascension: 6, refinement: 1, location: '', lock: false }
  base.live.targetTag = listCharacterFormulas('Flins')[0]!.tag
  base.live.teammates = [
    {
      character: { key: 'Ineffa', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } },
      weapon: { key: 'FavoniusLance', level: 90, ascension: 6, refinement: 1, location: '', lock: false },
    },
    {
      character: { key: 'Bennett', level: 90, ascension: 6, constellation: 5, talent: { auto: 6, skill: 8, burst: 10 } },
      weapon: { key: 'FavoniusSword', level: 90, ascension: 6, refinement: 5, location: '', lock: false },
    },
  ]

  render(
    <InvestmentModal
      open
      locale="chs"
      gameNames={getGameNames()}
      condCatalog={getCondCatalog()}
      characters={[]}
      inventory={[]}
      base={base}
      onClose={() => {}}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: '替换队友' }))
  fireEvent.click(screen.getByRole('button', { name: /队友 2.*班尼特/ }))
  fireEvent.click(screen.getByLabelText('选择替换角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '枫原万叶' } })
  fireEvent.click(screen.getByText('枫原万叶'))

  // Shows Moonsign Ascendant badge, manual outsider hint, and leaves EM manual (not auto-filled).
  expect(screen.getByText(/月兆 · 满辉/)).toBeInTheDocument()
  expect(screen.getByText(/月兆满辉外地人增伤/)).toBeInTheDocument()
  expect((screen.getByLabelText('替换角色面板覆盖 元素精通') as HTMLInputElement).value).toBe('')

  // Toggle the Moonsign outsider buff card on and submit.
  fireEvent.click(screen.getByText('满辉'))

  fireEvent.click(screen.getByRole('button', { name: '开始替换对比' }))
  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledTimes(1))
  const submitted = compareInvestmentsMock.mock.calls[0]![0] as InvestmentRequest
  expect(submitted.replacement?.conditionals).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ src: '2', sheet: 'moonsign', name: 'moonsignAfterSkillBurst', value: 1 }),
    ])
  )
})

test('non-milestone roster level (Lv.81/90) is preserved in replacement level dropdown', () => {
  render(
    <InvestmentModal
      open
      locale="chs"
      gameNames={getGameNames()}
      condCatalog={getCondCatalog()}
      characters={[{ key: 'Diona', level: 81, ascension: 6, constellation: 4, talent: { auto: 1, skill: 8, burst: 8 } }]}
      inventory={[]}
      base={makeBase(true)}
      onClose={() => {}}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: '替换队友' }))
  fireEvent.click(screen.getByLabelText('选择替换角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '迪奥娜' } })
  fireEvent.click(screen.getByText('迪奥娜'))

  const lvSel = screen.getByLabelText('替换角色等级突破') as HTMLSelectElement
  expect(lvSel.value).toBe('81/6')
  expect(lvSel.selectedOptions[0]?.textContent).toBe('Lv.81/90')
})

test('switching from equipped 4pc Noblesse to manual 4pc Viridescent clears stale Noblesse conditional', async () => {
  const response: InvestmentResponse = {
    baseline: { id: 'baseline', constellations: [0, 5], weapons: [false, false], cost: 0, value: 100000 },
    rows: [{ id: 'replace-1-Diona', constellations: [0, 6], weapons: [false, false], cost: 0, replacedSlot: 1, value: 112000 }],
    cancelled: false,
    total: 2,
  }
  compareInvestmentsMock.mockResolvedValue(response)

  const makeArt = (id: string, slotKey: ICachedArtifact['slotKey']): ICachedArtifact => ({
    id,
    setKey: 'NoblesseOblige',
    slotKey,
    level: 20,
    rarity: 5,
    mainStatKey: slotKey === 'flower' ? 'hp' : slotKey === 'plume' ? 'atk' : 'hp_',
    mainStatVal: slotKey === 'flower' ? 4780 : slotKey === 'plume' ? 311 : 46.6,
    location: 'Diona',
    lock: true,
    substats: [],
    unactivatedSubstats: [],
  })
  const base = makeBase(true)
  base.optimization.allArtifacts = [
    makeArt('a1', 'flower'),
    makeArt('a2', 'plume'),
    makeArt('a3', 'sands'),
    makeArt('a4', 'goblet'),
  ]

  render(
    <InvestmentModal
      open
      locale="chs"
      gameNames={getGameNames()}
      condCatalog={getCondCatalog()}
      characters={[{ key: 'Diona', level: 90, ascension: 6, constellation: 6, talent: { auto: 1, skill: 9, burst: 9 } }]}
      inventory={[]}
      base={base}
      onClose={() => {}}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: '替换队友' }))
  fireEvent.click(screen.getByLabelText('选择替换角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '迪奥娜' } })
  fireEvent.click(screen.getByText('迪奥娜'))

  // Switch to manual mode, clear explicit set4 so set4 === '' while equipped 4pc Noblesse still provides its buff card,
  // toggle Noblesse ON, then pick manual 4pc Viridescent Venerer.
  fireEvent.click(screen.getByLabelText('手动指定辅助 4 件套'))
  fireEvent.click(screen.getByRole('button', { name: '清除' }))
  fireEvent.click(screen.getByText('昔日宗室之仪'))

  fireEvent.click(screen.getByLabelText('选择替换角色辅助套装'))
  fireEvent.change(screen.getByPlaceholderText(/搜索套装名称/), { target: { value: '翠绿之影' } })
  fireEvent.click(screen.getByText('翠绿之影'))

  fireEvent.click(screen.getByRole('button', { name: '开始替换对比' }))
  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledTimes(1))
  const submitted = compareInvestmentsMock.mock.calls[0]![0] as InvestmentRequest
  expect(submitted.replacement?.teammate.set4).toBe('ViridescentVenerer')
  expect(submitted.replacement?.conditionals.some((c) => c.sheet === 'NoblesseOblige')).toBe(false)
})

test('adjusting C0 replacement character to C5 renders C5 and effective C3/C5 talents in result card', async () => {
  const response: InvestmentResponse = {
    baseline: { id: 'baseline', constellations: [0, 5], weapons: [false, false], cost: 0, value: 100000 },
    rows: [{ id: 'replace-1-Faruzan', constellations: [0, 5], weapons: [false, false], cost: 0, replacedSlot: 1, value: 128000 }],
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
      characters={[{ key: 'Faruzan', level: 90, ascension: 6, constellation: 0, talent: { auto: 10, skill: 10, burst: 10 } }]}
      inventory={[]}
      base={makeBase(true)}
      onClose={() => {}}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: '替换队友' }))
  fireEvent.click(screen.getByLabelText('选择替换角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '珐露珊' } })
  fireEvent.click(screen.getByText('珐露珊'))

  // Set constellation directly to C5 via dropdown.
  fireEvent.change(screen.getByLabelText('替换角色命座'), { target: { value: '5' } })

  fireEvent.click(screen.getByRole('button', { name: '开始替换对比' }))
  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledTimes(1))

  const resultSection = await screen.findByLabelText('替换队友对比结果')
  expect(resultSection).toHaveTextContent('珐露珊 · C5 · Lv.90')
  expect(resultSection).toHaveTextContent('10/13/13')
})

test('switching target slot out of Moonsign Ascendant strips stale moonsign outsider conditional', async () => {
  const response: InvestmentResponse = {
    baseline: { id: 'baseline', constellations: [0, 0, 0], weapons: [false, false, false], cost: 0, value: 100000 },
    rows: [{ id: 'replace-1-KaedeharaKazuha', constellations: [0, 0, 0], weapons: [false, false, false], cost: 0, replacedSlot: 1, value: 105000 }],
    cancelled: false,
    total: 2,
  }
  compareInvestmentsMock.mockResolvedValue(response)

  const base = makeBase(true)
  base.live.character = { key: 'Flins', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }
  base.live.weapon = { key: 'FavoniusLance', level: 90, ascension: 6, refinement: 1, location: '', lock: false }
  base.live.targetTag = listCharacterFormulas('Flins')[0]!.tag
  base.live.teammates = [
    {
      character: { key: 'Ineffa', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } },
      weapon: { key: 'FavoniusLance', level: 90, ascension: 6, refinement: 1, location: '', lock: false },
    },
    {
      character: { key: 'Bennett', level: 90, ascension: 6, constellation: 5, talent: { auto: 6, skill: 8, burst: 10 } },
      weapon: { key: 'FavoniusSword', level: 90, ascension: 6, refinement: 5, location: '', lock: false },
    },
  ]

  render(
    <InvestmentModal
      open
      locale="chs"
      gameNames={getGameNames()}
      condCatalog={getCondCatalog()}
      characters={[]}
      inventory={[]}
      base={base}
      onClose={() => {}}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: '替换队友' }))
  fireEvent.click(screen.getByRole('button', { name: /队友 2.*班尼特/ }))
  fireEvent.click(screen.getByLabelText('选择替换角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '枫原万叶' } })
  fireEvent.click(screen.getByText('枫原万叶'))

  // Enable Moonsign Ascendant outsider buff while replacing Bennett (2 Moonsign active).
  fireEvent.click(screen.getByText('满辉'))

  // Now switch target slot to Slot 1 (Ineffa), dropping team to 1 Moonsign (no longer Ascendant).
  fireEvent.click(screen.getByRole('button', { name: /队友 1/ }))
  expect(screen.queryByText(/月兆 · 满辉/)).not.toBeInTheDocument()

  fireEvent.click(screen.getByRole('button', { name: '开始替换对比' }))
  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledTimes(1))
  const submitted = compareInvestmentsMock.mock.calls[0]![0] as InvestmentRequest
  expect(submitted.replacement?.slotIndex).toBe(1)
  expect(submitted.replacement?.conditionals.some((c) => c.sheet === 'moonsign')).toBe(false)
})

test('nested CharacterPickerModal and ArtifactSetFilterModal portal to document.body outside outer InvestmentModal panel', () => {
  render(
    <InvestmentModal
      open
      locale="chs"
      gameNames={getGameNames()}
      condCatalog={getCondCatalog()}
      characters={[]}
      inventory={[]}
      base={makeBase(true)}
      onClose={() => {}}
    />
  )

  const dialog = screen.getByRole('dialog', { name: '命座与武器投资对比' })
  fireEvent.click(screen.getByRole('button', { name: '替换队友' }))
  fireEvent.click(screen.getByLabelText('选择替换角色'))

  const charSearch = screen.getByPlaceholderText(/输入角色中文名/)
  expect(dialog.contains(charSearch)).toBe(false)
  expect(document.body.contains(charSearch)).toBe(true)

  fireEvent.change(charSearch, { target: { value: '迪奥娜' } })
  fireEvent.click(screen.getByText('迪奥娜'))

  fireEvent.click(screen.getByLabelText('选择替换角色辅助套装'))
  const setSearch = screen.getByPlaceholderText(/搜索套装/)
  expect(dialog.contains(setSearch)).toBe(false)
  expect(document.body.contains(setSearch)).toBe(true)
})

test('replace mode allows 4 candidates, runs C(5,3) with 2 candidates and C(7,3) with 4 under 全替换, and supports 换1人 with 4 candidates', async () => {
  compareInvestmentsMock.mockResolvedValue({
    baseline: { id: 'baseline', constellations: [0, 5, 0, 0], weapons: [false, false, false, false], cost: 0, value: 100000 },
    rows: [],
    cancelled: false,
    total: 35,
  })

  const base = makeBase(true)
  base.live.teammates = [
    base.live.teammates![0]!,
    {
      character: { key: 'Furina', level: 90, ascension: 6, constellation: 0, talent: { auto: 6, skill: 9, burst: 9 } },
      weapon: { key: 'FavoniusSword', level: 90, ascension: 6, refinement: 5, location: '', lock: false },
    },
    {
      character: { key: 'Nahida', level: 90, ascension: 6, constellation: 0, talent: { auto: 6, skill: 9, burst: 9 } },
      weapon: { key: 'FavoniusCodex', level: 90, ascension: 6, refinement: 5, location: '', lock: false },
    },
  ]

  render(
    <InvestmentModal
      open
      locale="chs"
      gameNames={getGameNames()}
      condCatalog={getCondCatalog()}
      characters={[]}
      inventory={[]}
      base={base}
      onClose={() => {}}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: '替换队友' }))
  fireEvent.click(screen.getByRole('button', { name: '全替换' }))

  const pickCandidate = (name: string) => {
    fireEvent.click(screen.getByLabelText('选择替换角色'))
    fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: name } })
    fireEvent.click(screen.getByText(name))
  }

  // Add 2 candidates under 全替换 -> 9 replacement teams + 1 baseline = 10 = C(5,3), runnable!
  pickCandidate('枫原万叶')
  fireEvent.click(screen.getByRole('button', { name: '添加对比方案' }))
  pickCandidate('希诺宁')
  expect(screen.getByText(/9 支队伍 · 评估 10 项（含基准）/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '开始替换对比' })).toBeEnabled()

  // Add 3rd and 4th candidates -> 34 replacement teams + 1 baseline = 35 = C(7,3)!
  fireEvent.click(screen.getByRole('button', { name: '添加对比方案' }))
  pickCandidate('闲云')
  fireEvent.click(screen.getByRole('button', { name: '添加对比方案' }))
  pickCandidate('迪奥娜')
  expect(screen.getByText(/34 支队伍 · 评估 35 项（含基准）/)).toBeInTheDocument()

  // Adding a 5th candidate draft only allows choosing among the 4 already-selected characters (not a 5th distinct character).
  fireEvent.click(screen.getByRole('button', { name: '添加对比方案' }))
  fireEvent.click(screen.getByLabelText('选择替换角色'))
  fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: '钟离' } })
  expect(screen.queryByText('钟离')).not.toBeInTheDocument()
  const closeBtns = screen.getAllByRole('button', { name: '关闭' })
  fireEvent.click(closeBtns[closeBtns.length - 1]!)
  fireEvent.click(screen.getByRole('button', { name: '删除对比方案 5' }))

  // Switch to 换1人 while keeping all 4 candidates -> 12 teams (13 evals) in auto-position, 4 teams (5 evals) on fixed slot.
  fireEvent.click(screen.getByRole('button', { name: '换1人' }))
  expect(screen.getByText(/12 支队伍 · 评估 13 项（含基准）/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /队友 2.*芙宁娜/ }))
  expect(screen.getByText(/4 支队伍 · 评估 5 项（含基准）/)).toBeInTheDocument()

  // Switch back to 全替换 and submit -> sends replacementScope: 'auto' with 4 replacements.
  fireEvent.click(screen.getByRole('button', { name: '全替换' }))
  fireEvent.click(screen.getByRole('button', { name: '开始替换对比' }))
  await waitFor(() => expect(compareInvestmentsMock).toHaveBeenCalledTimes(1))
  const submitted = compareInvestmentsMock.mock.calls[0]![0] as InvestmentRequest
  expect(submitted.replacementScope).toBe('auto')
  expect(submitted.replacements).toHaveLength(4)
})

test('combination results show original team rank and allow inspecting original optimal 5pc build, and switching 4 candidates to 金数分配 shows clear limit notice', async () => {
  const buildArts = ['flower', 'plume', 'sands', 'goblet', 'circlet'].map((slotKey, i) => ({
    id: `art-${i}`,
    setKey: 'CrimsonWitchOfFlames' as const,
    slotKey: slotKey as ICachedArtifact['slotKey'],
    level: 20,
    rarity: 5 as const,
    mainStatKey: (slotKey === 'flower' ? 'hp' : slotKey === 'plume' ? 'atk' : slotKey === 'sands' ? 'atk_' : slotKey === 'goblet' ? 'pyro_dmg_' : 'critRate_') as ICachedArtifact['mainStatKey'],
    mainStatVal: slotKey === 'flower' ? 4780 : slotKey === 'plume' ? 311 : 46.6,
    location: 'Diluc' as const,
    lock: true,
    substats: [],
    unactivatedSubstats: [],
  }))
  const base = makeBase(true)
  base.live.teammates = [
    base.live.teammates![0]!,
    {
      character: { key: 'Furina', level: 90, ascension: 6, constellation: 0, talent: { auto: 6, skill: 9, burst: 9 } },
      weapon: { key: 'FavoniusSword', level: 90, ascension: 6, refinement: 5, location: '', lock: false },
    },
    {
      character: { key: 'Nahida', level: 90, ascension: 6, constellation: 0, talent: { auto: 6, skill: 9, burst: 9 } },
      weapon: { key: 'FavoniusCodex', level: 90, ascension: 6, refinement: 5, location: '', lock: false },
    },
  ]
  base.optimization.allArtifacts = buildArts

  compareInvestmentsMock.mockImplementation(async (req: InvestmentRequest) => {
    const scenarios = investmentScenarios(req, getGameNames())
    const rows = scenarios.map((s, idx) => ({
      ...s,
      // Make first replacement beat baseline (112k > 100k) and second trail baseline (88k < 100k).
      value: idx === 0 ? 112000 : 88000,
    }))
    return {
      baseline: {
        id: 'baseline',
        constellations: [0, 5, 0, 0],
        weapons: [false, false, false, false],
        cost: 0,
        value: 100000,
        build: {
          artifactIds: {
            flower: 'art-0',
            plume: 'art-1',
            sands: 'art-2',
            goblet: 'art-3',
            circlet: 'art-4',
          },
          setCounts: { CrimsonWitchOfFlames: 4 },
          value: 100000,
        },
      },
      rows,
      cancelled: false,
      total: rows.length + 1,
    }
  })

  render(
    <InvestmentModal
      open
      locale="chs"
      gameNames={getGameNames()}
      condCatalog={getCondCatalog()}
      characters={[]}
      inventory={[]}
      base={base}
      onClose={() => {}}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: '替换队友' }))
  fireEvent.click(screen.getByRole('button', { name: '全替换' }))

  const pickCandidate = (name: string) => {
    fireEvent.click(screen.getByLabelText('选择替换角色'))
    fireEvent.change(screen.getByPlaceholderText(/输入角色中文名/), { target: { value: name } })
    fireEvent.click(screen.getByText(name))
  }

  pickCandidate('枫原万叶')
  fireEvent.click(screen.getByRole('button', { name: '开始替换对比' }))

  const comboSection = await screen.findByLabelText('替换队友组合结果')
  expect(comboSection).toHaveTextContent('当前排名 第 2 / 4 名')
  expect(comboSection).toHaveTextContent('原队当前配置（未替换）')
  expect(comboSection).toHaveTextContent('#2')

  // Inspect original optimal 5-piece build from summary toggle.
  fireEvent.click(screen.getByRole('button', { name: '查看原队最优 5 件套' }))
  expect(comboSection).toHaveTextContent('原队主C最优配装')
  expect(comboSection).toHaveTextContent('4×炽烈的炎之魔女')

  // Expand inline baseline row (#2) too, then add up to 4 candidates and switch to 金数分配.
  const rowExpandBtns = Array.from(comboSection.querySelectorAll('tbody button'))
  fireEvent.click(rowExpandBtns[1]!)
  expect(comboSection.querySelectorAll('tbody tr').length).toBe(5)
  fireEvent.click(screen.getByText(/展开调整条件/).closest('summary')!)
  for (const name of ['希诺宁', '闲云', '迪奥娜']) {
    fireEvent.click(screen.getByRole('button', { name: '添加对比方案' }))
    pickCandidate(name)
  }

  fireEvent.click(screen.getByRole('button', { name: '金数分配' }))
  expect(screen.getByText(/从「替换队友」带入了 4 名备选角色；「金数分配」最多支持 3 名/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '删除备选五星 4' }))
  expect(screen.queryByText(/从「替换队友」带入了 4 名备选角色/)).not.toBeInTheDocument()
})
