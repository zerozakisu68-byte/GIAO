import { BonusStatsBar } from '../components/optimizer/BonusStatsBar'
import { ArtifactConditionsModal } from '../components/optimizer/ArtifactConditionsModal'
import { DurinReactionSelector } from '../components/optimizer/DurinReactionSelector'
import { ScrollReactionSelector } from '../components/optimizer/ScrollReactionSelector'
import React from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { getCondCatalog, getGameNames, listCharacterFormulas, syncTeamCharacter, charKeyToLocCharKey, type SavedTeamPreset, type ICachedArtifact } from '@giao/go-bridge'
import type { GiaoApi, SlotOverviewPayload } from '../../electron/types'
import { App } from '../App'
import { BuffToggleCard, formatImpactSummary } from '../components/optimizer/BuffToggleCard'
import { SetSwapCompareModal } from '../components/optimizer/SetSwapCompareModal'
import { CharacterPickerModal } from '../components/pickers/CharacterPickerModal'
import { ResultArtifactModal } from '../components/optimizer/ResultArtifactModal'
import { WeaponCompareModal } from '../components/optimizer/WeaponCompareModal'
import { EquipmentDetailsModal } from '../components/optimizer/EquipmentDetailsModal'
import { FormulaDebugModal } from '../components/optimizer/FormulaDebugModal'
import { safeCharIcon } from '../utils/gameDisplay'
import { WeaponPickerModal } from '../components/pickers/WeaponPickerModal'
import { useAppStore } from '../stores/appStore'
import { clearOptimizerResultsCache } from '../pages/OptimizerPage'

// 098: the optimizer steps and team actions live in the page toolbar.
type OptimizerStepName = '队伍' | '目标' | '结果' | '伤害面板'
const optimizerStep = (name: OptimizerStepName) =>
  within(screen.getByRole('group', { name: '优化工作流阶段' })).getByText(name)
const findOptimizerStep = async (name: OptimizerStepName) =>
  within(await screen.findByRole('group', { name: '优化工作流阶段' })).getByText(name)
const openTeamMenu = async () => fireEvent.click(await screen.findByRole('button', { name: /^队伍：/ }))

const sampleCachedArtifact: ICachedArtifact = {
  id: 'art_1',
  setKey: 'EmblemOfSeveredFate',
  slotKey: 'flower',
  rarity: 5,
  level: 20,
  mainStatKey: 'hp',
  mainStatVal: 4780,
  location: 'RaidenShogun',
  lock: true,
  astralMark: true,
  substats: [
    { key: 'critRate_', value: 10.5, accurateValue: 10.5, rolls: [3.5, 3.5, 3.5], efficiency: 2.7 },
    { key: 'critDMG_', value: 21.0, accurateValue: 21.0, rolls: [7.0, 7.0, 7.0], efficiency: 2.7 },
    { key: 'enerRech_', value: 11.7, accurateValue: 11.7, rolls: [5.8, 5.8], efficiency: 1.8 },
    { key: 'atk_', value: 5.3, accurateValue: 5.3, rolls: [5.3], efficiency: 0.9 },
  ],
  unactivatedSubstats: undefined,
}

function makeMockApi(): GiaoApi {
  const overview: SlotOverviewPayload = {
    activeSlotId: 'default',
    slots: [
      {
        id: 'default',
        name: '主账号存档',
        createdAt: '2026-11-26T00:00:00.000Z',
        updatedAt: '2026-11-26T00:00:00.000Z',
        artifactCount: 1,
        characterCount: 1,
        weaponCount: 0,
        sizeBytes: 128000,
      },
    ],
    snapshots: [],
    artifacts: [sampleCachedArtifact],
    characters: [],
    weapons: [],
    teams: [],
    builds: [],
  }

  return {
    captureStatus:vi.fn().mockResolvedValue({available:true,running:false}),
    filterCapture: vi.fn(),
    startCapture:vi.fn(),
    stopCapture:vi.fn().mockResolvedValue(undefined),
    onCaptureProgress:vi.fn().mockReturnValue(()=>{}),
    getAppInfo: vi.fn().mockResolvedValue({
      appVersion: '0.1.0',
      goVersion: '10.40.0',
      dataDir: 'C:\\Users\\test\\AppData\\Roaming\\GIAO\\giao-data',
      defaultLocale: 'chs',
      platform: 'win32',
    }),
    getGameNames: vi.fn().mockResolvedValue(getGameNames()),
    getCondCatalog: vi.fn().mockResolvedValue(getCondCatalog()),
    getCurrentState: vi.fn().mockResolvedValue(overview),
    createSlot: vi.fn().mockResolvedValue(overview),
    renameSlot: vi.fn().mockResolvedValue(overview),
    deleteSlot: vi.fn().mockResolvedValue(overview),
    switchSlot: vi.fn().mockResolvedValue(overview),
    clearBetaData: vi.fn().mockResolvedValue(overview),
    createSnapshot: vi.fn().mockResolvedValue({
      snapshot: {
        id: 'snap_1',
        slotId: 'default',
        reason: 'manual',
        createdAt: '2026-11-26T00:00:00.000Z',
        sizeBytes: 2048,
        artifactCount: 1,
        characterCount: 1,
        weaponCount: 0,
      },
      snapshots: [],
    }),
    restoreSnapshot: vi.fn().mockResolvedValue({ safetySnapshot: {} as never, state: overview }),
    showSlotFile: vi.fn().mockResolvedValue(undefined),
    exportDiagnostics: vi.fn().mockResolvedValue(null),
    listTeams: vi.fn().mockResolvedValue([]),
    saveTeam: vi.fn().mockResolvedValue([]),
    deleteTeam: vi.fn().mockResolvedValue([]),
    listBuilds: vi.fn().mockResolvedValue([]),
    saveBuild: vi.fn().mockResolvedValue([]),
    deleteBuild: vi.fn().mockResolvedValue([]),
    upsertArtifact: vi.fn().mockResolvedValue({ id: 'art_1', state: overview }),
    deleteArtifacts: vi.fn().mockResolvedValue(overview),
    batchUpdateArtifacts: vi.fn().mockResolvedValue(overview),
    applyBuildToCharacter: vi.fn().mockResolvedValue({ snapshot: {} as never, state: overview }),
    upsertCharacter: vi.fn().mockResolvedValue(overview),
    upsertWeapon: vi.fn().mockResolvedValue(overview),
    deleteWeapon: vi.fn().mockResolvedValue(overview),
    pickAndParseGOODFile: vi.fn().mockResolvedValue(null),
    parseGOODText: vi.fn(),
    computeDiffForArtifacts: vi.fn(),
    applyDiffMerge: vi.fn(),
    importGOODToNewSlot: vi.fn().mockResolvedValue(null),
    exportGOODToFile: vi.fn().mockResolvedValue(null),
    copyGOODToClipboard: vi.fn().mockResolvedValue({ bytes: 512, artifactCount: 1, weaponCount: 1, teamCount: 0 }),
    inspectFormula: vi.fn().mockResolvedValue({
      title: 'Test',
      value: 1000,
      root: { formula: '1000', val: 1000, deps: [] },
      breakdown: [],
    }),
    compareInvestments: vi.fn().mockResolvedValue({baseline:null,rows:[],cancelled:false,total:0}),
    cancelInvestmentComparison: vi.fn().mockResolvedValue(undefined),
    onInvestmentProgress: vi.fn().mockReturnValue(()=>{}),
    simulateExtremePanel:vi.fn(),
    cancelExtremePanel:vi.fn().mockResolvedValue(undefined),
    onExtremePanelProgress:vi.fn().mockReturnValue(vi.fn()),
    compareMainStats:vi.fn(),
    cancelMainStatComparison:vi.fn().mockResolvedValue(undefined),
    onMainStatProgress:vi.fn().mockReturnValue(()=>{}),
    compareWeapons: vi.fn().mockResolvedValue({baseline:{},entries:[]}),
    compareSetSwaps: vi.fn().mockResolvedValue({ baselineValue: 0, baselineCR: 0, baselineCD: 0, entries: [] }),
    listCharacterFormulas: vi.fn().mockResolvedValue([
      {
        id: 'RaidenShogun:burst:dmg',
        sheet: 'RaidenShogun',
        name: 'burst',
        dim: 'dmg',
        category: 'character',
        group: 'burst',
        element: 'electro',
        tag: { qt: 'formula', q: 'dmg', sheet: 'RaidenShogun', name: 'burst' },
      },
    ]),
    listSheetConditionals: vi.fn().mockResolvedValue([
      { sheet: 'Bennett', name: 'activeInArea', type: 'list', list: ['activeInArea'] },
      { sheet: 'NoblesseOblige', name: 'set4', type: 'bool' },
    ]),
    evaluateLiveTeam: vi.fn().mockResolvedValue({
      stats: {
        hp: 18000,
        atk: 2450,
        def: 800,
        eleMas: 80,
        enerRech_: 2.5,
        critRate_: 0.72,
        critDMG_: 1.65,
        heal_: 0,
        pyro_dmg_: 0,
        hydro_dmg_: 0,
        electro_dmg_: 0.96,
        cryo_dmg_: 0,
        anemo_dmg_: 0,
        geo_dmg_: 0,
        dendro_dmg_: 0,
        physical_dmg_: 0,
      },
      targetValue: 128500,
      targetAvg: 128500,
      targetCrit: 158000,
      targetNonCrit: 59500,
      frameBreakdown: [],
      teammateStats: [
        { member: '1', charKey: 'Bennett', baseAtk: 865, hp: 22000, atk: 1200, def: 770, eleMas: 0, enerRech_: 2.1 },
      ],
      buffImpacts: {
        '1:Bennett:activeInArea': {
          key: '1:Bennett:activeInArea',
          active: false,
          targetDelta: 42000,
          targetDeltaPct: 32.7,
          statDeltas: [{ stat: 'atk', delta: 1030 }],
        },
      },
    }),
    evaluateFullDamageSheet: vi.fn().mockResolvedValue({
      stats: {
        hp: 18000,
        atk: 2450.5,
        def: 800.2,
        eleMas: 80.5,
        enerRech_: 2.5,
        critRate_: 0.72,
        critDMG_: 1.65,
        heal_: 0,
        pyro_dmg_: 0,
        hydro_dmg_: 0,
        electro_dmg_: 0.96,
        cryo_dmg_: 0,
        anemo_dmg_: 0,
        geo_dmg_: 0,
        dendro_dmg_: 0,
        physical_dmg_: 0,
      },
      receivedTeamBuffs: [{ stat: 'atk', delta: 850.5 }],
      moonsignBonus: { moonsignCount: 0, lunarBaseDmg_: 0, lunarSpecialDmg_: 0, lunarChargedDmg_: 0 },
      reactions: [
        { key: 'overloaded', labelChs: '超载伤害', labelEn: 'Overloaded DMG', element: 'pyro', value: 12500 },
      ],
      formulas: [
        {
          id: 'RaidenShogun:burst:dmg',
          sheet: 'RaidenShogun',
          name: 'burst',
          dim: 'dmg',
          group: 'burst',
          element: 'electro',
          avg: 128500,
          crit: 158000,
          nonCrit: 59500,
          value: 128500,
        },
      ],
      targetValue: 128500,
      targetAvg: 128500,
      targetCrit: 158000,
      targetNonCrit: 59500,
      frameBreakdown: [],
    }),
    runOptimization: vi.fn(),
    cancelOptimization: vi.fn().mockResolvedValue(undefined),
    onOptimizerProgress: vi.fn().mockReturnValue(() => {}),
    scannerStatus: vi.fn().mockResolvedValue({
      available: true,
      pythonPath: 'd:\\GIAO\\scanner\\.venv\\Scripts\\python.exe',
      running: false,
      mode: null,
      isAdmin: false,
    }),
    scannerListWindows: vi.fn().mockResolvedValue([]),
    scannerPreviewCalibration: vi.fn(),
    scannerStart: vi.fn().mockResolvedValue({ started: true }),
    scannerPickAndScanVideo: vi.fn().mockResolvedValue(null),
    scannerStop: vi.fn().mockResolvedValue({ stopped: true }),
    scannerScanImageFiles: vi.fn().mockResolvedValue(null),
    onScannerEvent: vi.fn().mockReturnValue(() => {}),
    setLocale: vi.fn(),
  }
}

beforeEach(() => {
  localStorage.removeItem('giao.locale.v1')
  clearOptimizerResultsCache()
  window.giao = makeMockApi()
  useAppStore.setState({
    optimizerEpoch: 0,
    initialized: false,
    loading: false,
    activeTab: 'dashboard',
    locale: 'chs',
    pendingDiff: null,
    mergingDiff: false,
    toasts: [],
  })
})

describe('GIAO Custom Desktop App UI', () => {
  test('boots in Simplified Chinese without 404 fallback and switches cleanly to English', async () => {
    render(<App />)

    await waitFor(() => {
      expect(screen.getAllByText('工作台概览').length).toBeGreaterThanOrEqual(1)
      expect(screen.getByText('绝缘之旗印')).toBeInTheDocument()
    })

    // Toggle to English
    fireEvent.click(screen.getByText('简体中文'))
    expect(screen.getAllByText('Dashboard').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Emblem of Severed Fate')).toBeInTheDocument()
    expect(localStorage.getItem('giao.locale.v1')).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    expect(window.giao.setLocale).toHaveBeenCalledWith('en')
  })

  test('persists chosen English locale across app remount and syncs side effects', async () => {
    localStorage.setItem('giao.locale.v1', 'en')
    render(<App />)

    await waitFor(() => {
      expect(screen.getAllByText('Dashboard').length).toBeGreaterThanOrEqual(1)
      expect(screen.getByText('Emblem of Severed Fate')).toBeInTheDocument()
    })
    expect(document.documentElement.lang).toBe('en')
    expect(window.giao.setLocale).toHaveBeenCalledWith('en')
  })

  test('navigates across Artifacts, Optimizer, Scanner, and Databases views', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByText('圣遗物库')).toBeInTheDocument())

    // Artifacts view shows Chinese artifact card + RV and opens visual 5★/4★ set filter modal
    fireEvent.click(screen.getByText('圣遗物库'))
    await waitFor(() => {
      expect(screen.getAllByText('绝缘之旗印').length).toBeGreaterThanOrEqual(1)
      // A maxed (+20) artifact shows one RV; the ceiling only appears while upgrades are left.
      expect(screen.getAllByText(/^RV \d+%$/).length).toBeGreaterThanOrEqual(1)
      expect(screen.getByText(/计入 RV：/)).toBeInTheDocument()
    })
    fireEvent.click(screen.getByText('选择套装'))
    await waitFor(() => {
      expect(screen.getByText(/五星圣遗物套装/)).toBeInTheDocument()
      expect(screen.getAllByText('绝缘之旗印').length).toBeGreaterThanOrEqual(2)
    })
    fireEvent.click(screen.getByText(/^完成/))

    // Optimizer view renders 4-member team bar, visual character picker modal, and teammate adding
    fireEvent.click(screen.getByText('配装优化'))
    await waitFor(() => {
      expect(screen.getByText('添加队友 1')).toBeInTheDocument()
      expect(window.giao.listCharacterFormulas).toHaveBeenCalled()
    })

    // Open visual teammate picker modal, search Bennett, add him as Teammate 1
    fireEvent.click(screen.getByText('添加队友 1'))
    await waitFor(() => {
      expect(screen.getByText('选择队友 1')).toBeInTheDocument()
    })
    fireEvent.change(screen.getByPlaceholderText(/输入角色中文名或英文名秒搜/), {
      target: { value: '班尼特' },
    })
    fireEvent.click(screen.getByText('班尼特'))
    await waitFor(() => {
      expect(screen.getAllByText('班尼特').length).toBeGreaterThanOrEqual(1)
      // Strict GO teamBuff filtering: shows Bennett's localized Burst teamBuff & hides personal C2 underHP!
      expect(screen.getByText('领域内的当前场上角色')).toBeInTheDocument()
      expect(screen.queryByText('生命值低于70%')).not.toBeInTheDocument()
      expect(window.giao.evaluateLiveTeam).toHaveBeenCalled()
    })

    // W6: Click "看面板/优化" on Bennett to inspect his stats & optimize him in place + verify Lv. 100 option
    fireEvent.click(screen.getByText('看面板/优化'))
    fireEvent.click(optimizerStep('结果'))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /为 班尼特 优化圣遗物/ })).toBeInTheDocument()
      expect(screen.queryByLabelText('角色等级突破档位')).not.toBeInTheDocument()
    })
    fireEvent.click(optimizerStep('目标'))
    expect(screen.queryByLabelText('角色等级突破档位')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /为 班尼特 优化圣遗物/ })).not.toBeInTheDocument()
    fireEvent.click(optimizerStep('队伍'))
    await waitFor(() => {
      expect(screen.getAllByRole('option', { name: 'Lv. 100' }).length).toBeGreaterThanOrEqual(1)
      expect(screen.getAllByRole('option', { name: 'Lv. 95' }).length).toBeGreaterThanOrEqual(1)
      expect(screen.getAllByRole('option', { name: 'Lv. 70/80' }).length).toBeGreaterThanOrEqual(1)
      expect(screen.getAllByRole('option', { name: 'Lv. 70/70' }).length).toBeGreaterThanOrEqual(1)
      expect(screen.getByText('固有天赋2 ✓')).toBeInTheDocument()
    })

    // W7: Switching character level to Lv. 60/60 (asc=3) locks A4 passive; switching to Lv. 60/70 (asc=4) unlocks it
    const levelSelect = screen.getByLabelText('角色等级突破档位')
    fireEvent.change(levelSelect, { target: { value: '60:3' } })
    await waitFor(() => {
      expect(screen.getByText(/固有天赋2 锁定/)).toBeInTheDocument()
    })
    fireEvent.change(levelSelect, { target: { value: '60:4' } })
    await waitFor(() => {
      expect(screen.getByText('固有天赋2 ✓')).toBeInTheDocument()
    })

    // W6: Open Tab 3 -> Visual GO-style Artifact Set Picker Modal (5★ sets above 4★ sets)
    fireEvent.click(optimizerStep('结果'))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /选择圣遗物套装/ })).toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole('button', { name: /选择圣遗物套装/ }))
    await waitFor(() => {
      expect(screen.getByText(/五星圣遗物套装/)).toBeInTheDocument()
      expect(screen.getByText(/四星及以下圣遗物套装/)).toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole('button', { name: /完成并返回/ }))

    // W10: Open Tab 4 -> Full Damage Sheet with red-boxed simulation target
    fireEvent.click(optimizerStep('伤害面板'))
    await waitFor(() => {
      expect(window.giao.evaluateFullDamageSheet).toHaveBeenCalled()
      expect(screen.getByText('模拟目标')).toBeInTheDocument()
      expect(screen.getByText('超载伤害')).toBeInTheDocument()
    })

    // Scanner view renders native OCR controls + video scan button + admin badge
    fireEvent.click(screen.getByText('扫描与合并'))
    await waitFor(() => {
      expect(screen.getByText('扫描器已就绪')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /导入录屏视频扫描/ })).toBeInTheDocument()
    })

    // Databases view renders local storage path
    fireEvent.click(screen.getByText('存档与快照'))
    await waitFor(() => {
      expect(screen.getByText('本地存档槽位与快照中心')).toBeInTheDocument()
    })
  })

  test('supports blank team (+), TeamPickerModal, BuffTriggerModal, and Hydro dynamic vaporize reaction', async () => {
    vi.mocked(window.giao.listCharacterFormulas).mockImplementation(async (ck) => [
      {
        id: `${ck}:burst:dmg`,
        sheet: ck,
        name: 'burst',
        dim: 'dmg',
        category: 'character',
        group: 'burst',
        element: ck === 'Mualani' ? 'hydro' : 'electro',
        tag: { qt: 'formula', q: 'dmg', sheet: ck, name: 'burst' },
      },
    ])
    render(<App />)

    await waitFor(() => {
      expect(screen.getByText('配装优化')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByText('配装优化'))

    // 1. Click "+" button to open a blank new team named 队伍 1
    await openTeamMenu()
    const newBlankBtn = await screen.findByRole('button', { name: '新建空队伍' })
    fireEvent.click(newBlankBtn)
    await waitFor(() => {
      expect(screen.getByText('当前为空队伍')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: '队伍：队伍 1' })).toBeInTheDocument()
    })

    // 2. Open TeamPickerModal and close it
    await openTeamMenu()
    fireEvent.click(screen.getByRole('button', { name: /切换队伍/ }))
    await waitFor(() => {
      expect(screen.getByText('选择队伍')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole('button', { name: '关闭' }))

    // 3. Pick Hydro character (玛拉妮) for Slot 1
    fireEvent.click(screen.getAllByRole('button', { name: /\+ 选择角色开始配队/ })[0]!)
    await waitFor(() => {
      expect(screen.getByText('玛拉妮')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByText('玛拉妮'))

    // 4. Dynamic reaction pills: Hydro shows 蒸发, hides 融化/超激化/蔓激化
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '蒸发' })).toBeInTheDocument()
    })
    expect(screen.queryByRole('button', { name: '融化' })).toBeNull()
    expect(screen.queryByRole('button', { name: '超激化' })).toBeNull()
    expect(screen.queryByRole('button', { name: '蔓激化' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '蒸发' }))
    await waitFor(() => {
      expect(window.giao.evaluateLiveTeam).toHaveBeenCalledWith(
        expect.objectContaining({ reaction: 'vaporize' })
      )
    })

    // 5. Open BuffTriggerModal from LiveStatsPanel
    fireEvent.click(screen.getAllByRole('button', { name: /天赋与 Buff 触发/ })[0]!)
    await waitFor(() => {
      expect(screen.getByText(/自身天赋、命座与武器/)).toBeInTheDocument()
    })
  })

  test('Batch 3 (A1/A3/A4): Roster Solo Opt places char in Slot 1 on-field without Raiden, Roster shows C3/C5 +3, BuffToggleCard omits Target +%', async () => {
    const mockApi = makeMockApi()
    const baseOverview = await mockApi.getCurrentState()
    const c6Overview: SlotOverviewPayload = {
      ...baseOverview,
      characters: [
        {
          key: 'Arlecchino',
          level: 90,
          ascension: 6,
          constellation: 6,
          talent: { auto: 10, skill: 10, burst: 10 },
          equippedArtifacts: { flower: '', plume: '', sands: '', goblet: '', circlet: '' },
          equippedWeapon: '',
        },
      ],
    }
    vi.mocked(mockApi.getCurrentState).mockResolvedValue(c6Overview)
    window.giao = mockApi

    render(<App />)
    await waitFor(() => {
      expect(screen.getAllByText('角色与武器').length).toBeGreaterThan(0)
    })
    // Sidebar nav and the dashboard shortcut share this label; both open the roster tab.
    fireEvent.click(screen.getAllByText('角色与武器')[0]!)

    // A4: C6 Arlecchino shows 13 / 10 / 13 (auto +3 at C3, burst +3 at C5)
    await waitFor(() => {
      expect(screen.getByText('阿蕾奇诺')).toBeInTheDocument()
    })
    expect(screen.getAllByText('13').length).toBe(2)

    // A1: Click "单人优化" on Arlecchino's card -> lands in Slot 1 on-field with NO Raiden Shogun
    const arleHeading = screen.getByText('阿蕾奇诺')
    const arleCard = arleHeading.closest('div.p-3\\.5')!
    const soloBtn = Array.from(arleCard.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('单人优化')
    )!
    fireEvent.click(soloBtn)
    await waitFor(() => {
      expect(screen.getAllByText('阿蕾奇诺').length).toBeGreaterThan(0)
    })
    expect(screen.queryByText('雷电将军')).toBeNull()
    expect(screen.getByText('场上')).toBeInTheDocument()

    // A3: BuffToggleCard omits "目标 +" and renders fallback effect summary when statDeltas is empty
    const defCatalog = getCondCatalog().Bennett?.c6 ?? Object.values(getCondCatalog().RaidenShogun ?? {})[0]!
    render(
      <BuffToggleCard
        def={defCatalog}
        value={1}
        onChange={() => {}}
        impact={{
          key: 'test:key',
          active: true,
          targetDelta: 12000,
          targetDeltaPct: 18.5,
          statDeltas: [],
        }}
        locale="chs"
      />
    )
    expect(screen.queryByText(/目标 \+/)).toBeNull()
  })

  test('ScannerPage resets stale upgradeBindingsByDiffId when a new Diff replaces an old Diff with the same diffId', async () => {
    const mockApi = makeMockApi()
    const overview = await mockApi.getCurrentState()
    vi.mocked(mockApi.applyDiffMerge).mockResolvedValue({
      snapshot: {} as never,
      result: { added: 1, upgraded: 0, stateChanged: 0, deleted: 0, skipped: 0 },
      state: overview,
    })
    window.giao = mockApi

    render(<App />)
    await waitFor(() => {
      expect(screen.getByText('扫描与合并')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByText('扫描与合并'))

    const makeCand = (id: string) => ({
      existingId: id,
      score: 100,
      existing: {
        id,
        setKey: 'EmblemOfSeveredFate' as const,
        slotKey: 'flower' as const,
        level: 0,
        rarity: 5 as const,
        mainStatKey: 'hp' as const,
        mainStatVal: 717,
        location: '' as const,
        lock: false,
        unactivatedSubstats: [],
        substats: [
          { key: 'critRate_' as const, value: 3.1, accurateValue: 3.1, rolls: [], efficiency: 0 },
          { key: 'critDMG_' as const, value: 7.0, accurateValue: 7.0, rolls: [], efficiency: 0 },
          { key: 'atk_' as const, value: 5.0, accurateValue: 5.0, rolls: [], efficiency: 0 },
          { key: 'eleMas' as const, value: 19, accurateValue: 19, rolls: [], efficiency: 0 },
        ],
      },
    })

    const { useAppStore } = await import('../stores/appStore')
    const diff1 = {
      totalExisting: 2,
      totalIncoming: 1,
      unchangedCount: 0,
      stateChangedCount: 0,
      upgradedCount: 0,
      addedCount: 1,
      missingCount: 0,
      ambiguousUpgradeCount: 1,
      items: [
        {
          diffId: 'add_1',
          kind: 'added' as const,
          incomingIndex: 0,
          ambiguousUpgrade: true,
          upgradeCandidates: [makeCand('old_art_A'), makeCand('old_art_B')],
          incoming: {
            setKey: 'EmblemOfSeveredFate' as const,
            slotKey: 'flower' as const,
            level: 4,
            rarity: 5 as const,
            mainStatKey: 'hp' as const,
            location: '' as const,
            lock: false,
            substats: [
              { key: 'critRate_' as const, value: 6.6 },
              { key: 'critDMG_' as const, value: 7.0 },
              { key: 'atk_' as const, value: 5.0 },
              { key: 'eleMas' as const, value: 19 },
            ],
          },
          changedFields: [],
        },
      ],
    }

    act(() => {
      useAppStore.getState().setPendingDiff(diff1, 'Batch 1', null)
    })

    const selectEl = await screen.findByDisplayValue(/作为新圣遗物入库/)
    fireEvent.change(selectEl, { target: { value: 'old_art_A' } })
    expect((selectEl as HTMLSelectElement).value).toBe('old_art_A')

    // Directly replace pendingDiff with a brand new Diff sharing the same diffId 'add_1'
    const diff2 = {
      ...diff1,
      items: [
        {
          ...diff1.items[0]!,
          upgradeCandidates: [makeCand('old_art_C'), makeCand('old_art_D')],
        },
      ],
    }
    act(() => {
      useAppStore.getState().setPendingDiff(diff2, 'Batch 2', null)
    })

    await waitFor(() => {
      const updatedSelect = screen.getByDisplayValue(/作为新圣遗物入库/) as HTMLSelectElement
      expect(updatedSelect.value).toBe('')
    })

    const mergeButtons = screen.getAllByRole('button', { name: /一键合并入库/ })
    fireEvent.click(mergeButtons[0]!)

    await waitFor(() => {
      expect(mockApi.applyDiffMerge).toHaveBeenCalled()
    })
    const [, calledOpts] = vi.mocked(mockApi.applyDiffMerge).mock.calls[0]!
    expect(calledOpts.upgradeBindingsByDiffId).toEqual({})
  })
})


describe('v0.3.3 UI regressions', () => {
  test('set comparison renders and toggles conditional definitions supplied only by the dynamic Beta catalog', async () => {
    const names = getGameNames()
    const patchedNames = { ...names, artifactSets: { ...names.artifactSets,
      EpochalAdvent: { ...names.artifactSets.Adventurer!, chs: '肇史之遗测试', en: 'Epochal Test', rarities: [5], maxRarity: 5 },
    } }
    useAppStore.setState({ artifacts: [], condCatalog: {
      ...getCondCatalog(),
      EpochalAdvent: { starfireActive: {
        sheet: 'EpochalAdvent', name: 'starfireActive', kind: 'art', type: 'bool', section: 'set4', teamBuff: false,
        label: { chs: '星火测试触发', en: 'Test Starfire' }, sectionTitle: { chs: '四件套', en: '4pc' },
      } },
    } })
    const compare = vi.fn<GiaoApi['compareSetSwaps']>()
    window.giao.compareSetSwaps = compare
    compare.mockResolvedValue({ baselineValue: 100, baselineCR: 1.2, baselineCD: 1, entries: [] })
    render(<SetSwapCompareModal open locale="chs" gameNames={patchedNames} title="测试换套"
      baseRequest={{ character: { key: 'Odette', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } },
        weapon: { key: 'FavoniusWarbow', level: 90, ascension: 6, refinement: 1, location: 'Odette', lock: false },
        artifacts: [], targetTag: listCharacterFormulas('Odette').find((f) => f.name === 'skill_codaStellarconductDmg')!.tag,
      }} onClose={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /选择 4 件套/ }))
    fireEvent.click(screen.getByRole('button', { name: /肇史之遗测试/ }))
    fireEvent.click(screen.getByRole('button', { name: '加入对比' }))
    const trigger = await screen.findByText('星火测试触发')
    await waitFor(() => expect(compare).toHaveBeenCalled())
    expect(compare.mock.calls.at(-1)![0].candidates![0]!.conditionals).toEqual([])
    fireEvent.click(trigger)
    await waitFor(() => expect(compare.mock.calls.at(-1)![0].candidates![0]!.conditionals).toContainEqual({ src: '0', sheet: 'EpochalAdvent', name: 'starfireActive', value: 1 }))
    fireEvent.click(trigger)
    await waitFor(() => expect(compare.mock.calls.at(-1)![0].candidates![0]!.conditionals).toEqual([]))
    expect(screen.getByText(/暴击率 120.0%/)).toBeInTheDocument()
  })

  test('character and weapon pickers hide testing entries while preserving real choices', () => {
    const names = getGameNames()
    const { unmount } = render(<CharacterPickerModal open title="Pick Character" locale="en" gameNames={names} selectedKey="RaidenShogun" onSelect={() => {}} onClose={() => {}} />)
    expect(screen.queryByText(names.characters.Somnia?.en ?? 'Somnia', { exact: true })).not.toBeInTheDocument()
    expect(screen.getByText(names.characters.RaidenShogun!.en, { exact: true })).toBeInTheDocument()
    unmount()
    render(<WeaponPickerModal open locale="en" gameNames={names} weaponType="catalyst" selectedKey="FavoniusCodex" onSelect={() => {}} onClose={() => {}} />)
    expect(screen.queryByText(names.weapons.QuantumCatalyst?.en ?? 'QuantumCatalyst', { exact: true })).not.toBeInTheDocument()
    expect(screen.getByText(names.weapons.FavoniusCodex!.en, { exact: true })).toBeInTheDocument()
  })
})


describe('v0.4.0 simplified work stages and slot isolation',()=>{
  test('all seven elemental Travelers share a real portrait and keep distinct selectable entries',()=>{
    const names=getGameNames()
    const keys=Object.keys(names.characters).filter(k=>/^Traveler(Anemo|Geo|Electro|Dendro|Hydro|Pyro|Cryo)$/.test(k))
    expect(keys).toHaveLength(7)
    for(const key of keys)expect(safeCharIcon(key)).toBeTruthy()
    expect(new Set(keys.map(safeCharIcon)).size).toBe(1)
    render(<CharacterPickerModal open locale="chs" gameNames={names} title="测试主角" onClose={()=>{}} onSelect={()=>{}} />)
    const search=screen.getByPlaceholderText(/输入角色中文名或英文名秒搜/)
    fireEvent.change(search,{target:{value:'Traveler'}})
    expect(screen.queryByText('空')).not.toBeInTheDocument()
    expect(screen.queryByText('荧')).not.toBeInTheDocument()
    expect(screen.getAllByRole('button').filter(b=>b.querySelector('img'))).toHaveLength(7)
  })
  test('formula math is visible by default and the developer tree starts collapsed',()=>{
    render(<FormulaDebugModal open locale="chs" loading={false} error={null} onClose={()=>{}} data={{title:'测试技能',value:200,root:{formula:'prod(rawKey)',val:200,deps:[]},breakdown:[],readable:{recomposedValue:200,steps:[{label:'天赋基础伤害',value:100,operation:'base',subtotal:100},{label:'暴击收益',value:2,operation:'multiply',subtotal:200}]}}} />)
    expect(screen.getByText('伤害怎么算出来的')).toBeInTheDocument()
    expect(screen.getByText('天赋基础伤害')).toBeInTheDocument()
    expect(screen.getByText('开发者详情：原始公式树').closest('details')).not.toHaveAttribute('open')
  })
  test('an autosave and build from an old slot are ignored; save IPC carries its source slot',async()=>{
    useAppStore.setState({activeSlotId:'slot_a',teams:[]})
    const payload={name:'A team'} as any
    let resolve:(value:any)=>void=()=>{}
    vi.mocked(window.giao.saveTeam).mockImplementation(()=>new Promise(r=>{resolve=r}))
    const saving=useAppStore.getState().saveTeamPreset(payload,{silent:true,slotId:'slot_a'})
    expect(window.giao.saveTeam).toHaveBeenCalledWith(payload,'slot_a')
    useAppStore.setState({activeSlotId:'slot_b',teams:[]})
    resolve([{id:'team_a',name:'A team'}]);await saving
    expect(useAppStore.getState().teams).toEqual([])
    await useAppStore.getState().saveTeamPreset(payload,{silent:true,slotId:'slot_a'})
    expect(window.giao.saveTeam).toHaveBeenCalledTimes(1)
    await useAppStore.getState().applyBuildToCharacter('Diluc',{} as any,undefined,'slot_a')
    expect(window.giao.applyBuildToCharacter).not.toHaveBeenCalled()
  })
})


test('v0.4.0 configuration changes cancel the owned run and ignore its delayed result',async()=>{
  let resolve:(value:any)=>void=()=>{}
  vi.mocked(window.giao.runOptimization).mockImplementation(()=>new Promise(r=>{resolve=r}))
  render(<App />)
  await waitFor(()=>expect(screen.getByText('配装优化')).toBeInTheDocument())
  fireEvent.click(screen.getByText('配装优化'))
  await waitFor(()=>expect(window.giao.listCharacterFormulas).toHaveBeenCalled())
  fireEvent.click(optimizerStep('结果'))
  await waitFor(()=>expect(screen.getByRole('button',{name:/为 雷电将军 优化圣遗物/})).toBeInTheDocument())
  fireEvent.click(screen.getByRole('button',{name:/为 雷电将军 优化圣遗物/}))
  await waitFor(()=>expect(window.giao.runOptimization).toHaveBeenCalledTimes(1))
  fireEvent.click(optimizerStep('目标'))
  fireEvent.click(screen.getByText('必定暴击 (大数字)'))
  await waitFor(()=>expect(window.giao.cancelOptimization).toHaveBeenCalled())
  await act(async()=>{resolve({builds:[{targetValue:987654321}],progress:{tested:1,skipped:0,total:1}})})
  fireEvent.click(optimizerStep('结果'))
  expect(screen.queryByText(/987,654,321/)).not.toBeInTheDocument()
  expect(screen.queryByText('一键应用此配装')).not.toBeInTheDocument()
  act(()=>useAppStore.setState({activeSlotId:'new_slot',teams:[],optimizerEpoch:1}))
  await waitFor(()=>expect(screen.getByLabelText('角色等级突破档位')).toBeInTheDocument())
  expect(screen.queryByText('一键应用此配装')).not.toBeInTheDocument()
})


test('v0.4.0 scoped and utility buff labels appear on the trigger card with correct units',()=>{
  const impact={key:'scoped',active:true,targetDelta:100,targetDeltaPct:25,statDeltas:[
    {stat:'geo_critRate_' as const,delta:0.1},{stat:'geo_critDMG_' as const,delta:0.3},{stat:'eleMas' as const,delta:80},
    {stat:'normal_dmgInc' as const,delta:509.08},{stat:'cryo_dmgInc' as const,delta:575.33},
    {stat:'elemental_normal_dmg_' as const,delta:0.2674},{stat:'atkSPD_' as const,delta:0.15},{stat:'moveSPD_' as const,delta:0.15},
    {stat:'shield_' as const,delta:0.25},{stat:'incHeal_' as const,delta:0.3},
  ]}
  render(<BuffToggleCard def={getCondCatalog().Illuga!.a1AfterSkillBurst!} value={1} onChange={()=>{}} impact={impact} locale="chs" />)
  for(const label of ['岩伤暴击率 +10.0%','岩伤暴击伤害 +30.0%','精通 +80','普攻基础附加 +509','冰伤基础附加 +575','元素·普攻增伤 +26.7%','攻击速度 +15.0%','移动速度 +15.0%','护盾强效 +25.0%','受治疗加成 +30.0%']) expect(screen.getAllByText(label).length).toBeGreaterThan(0)
  expect(screen.queryByText(/目标 \+25/)).not.toBeInTheDocument()
  expect(formatImpactSummary(impact,'en').statTags).toContain('Geo CR +10.0%')
})


async function sharedTeamFixture(manual=false){
  const api=makeMockApi(),initial=await api.getCurrentState()
  const m={charKey:'Noelle',level:80,ascension:5 as const,constellation:0,talentAuto:6,talentSkill:6,talentBurst:6,weaponKey:'Whiteblind',weaponLevel:80,refinement:1,set4:'EchoesOfAnOffering',useDbEquipment:true,...(manual?{setMode:'manual' as const}:{})}
  const first={...m,charKey:'RaidenShogun',weaponKey:'TheCatch',set4:''}
  const team=(id:string):SavedTeamPreset=>({id,name:id,updatedAt:'2026-01-01',charKey:'RaidenShogun',charLevel:90,charAscension:6,constellation:0,talentAuto:9,talentSkill:9,talentBurst:9,weaponKey:'TheCatch',weaponLevel:90,refinement:5,rosterSlots:[first,m,null,null],focusedSlot:manual?1:0,activeMember:'0',teammates:[m,null,null],targetMode:'single',selectedFormulaId:'RaidenShogun:burst:dmg',reaction:'none',multiOptFrames:[],critMode:'avg',enemyLevel:100,enemyRes:10,condValues:{},customBuffs:{}})
  const slots=['flower','plume','sands','goblet','circlet'] as const
  const arts=slots.map((slotKey,i)=>({...sampleCachedArtifact,id:'shared_'+slotKey,slotKey,location:'Noelle' as const,setKey:(i<2?'GildedDreams':i<4?'EchoesOfAnOffering':'ObsidianCodex') as ICachedArtifact['setKey']}))
  let overview:SlotOverviewPayload={...initial,artifacts:[sampleCachedArtifact,...arts],teams:[team('共享队伍A'),team('旧队伍B')],characters:[{key:'Noelle',level:90,ascension:6,constellation:6,talent:{auto:8,skill:9,burst:10},equippedArtifacts:{flower:'',plume:'',sands:'',goblet:'',circlet:''},equippedWeapon:''}]}
  vi.mocked(api.getCurrentState).mockImplementation(async()=>overview)
  vi.mocked(api.saveTeam).mockImplementation(async p=>{const saved={...p,id:p.id??'new',updatedAt:'2026-02-01'};overview={...overview,teams:[...overview.teams.filter(t=>t.id!==saved.id),saved]};return overview.teams})
  vi.mocked(api.upsertCharacter).mockImplementation(async c=>{overview={...overview,characters:overview.characters.map(p=>p.key===c.key?{...p,...c}:p),teams:overview.teams.map(t=>syncTeamCharacter(t,c.key,{profile:c}))};return overview})
  vi.mocked(api.applyBuildToCharacter).mockImplementation(async key=>{overview={...overview,teams:overview.teams.map(t=>syncTeamCharacter(t,key,{equipped:true}))};return {snapshot:{} as never,state:overview}})
  window.giao=api
  localStorage.setItem('giao_last_team_id:default','共享队伍A')
  return {api,arts,read:()=>overview}
}

test('legacy Odette C0 six-layer setting is corrected to four and sent consistently to live evaluation',async()=>{
  const {api,read}=await sharedTeamFixture()
  for(const team of read().teams){
    team.rosterSlots![1]={...team.rosterSlots![1]!,charKey:'Odette',weaponKey:'FavoniusSword',ascension:6,constellation:0}
    team.condValues={'slot1:Odette:a1TeamSplendor':6}
  }
  render(<App/>);fireEvent.click(await screen.findByText('配装优化'))
  await screen.findByText('部分 Buff 层数超过当前命座或突破上限，已自动调整至可用上限。')
  await waitFor(()=>expect(vi.mocked(api.evaluateLiveTeam).mock.calls.some(([r])=>r.conditionals?.some(c=>c.sheet==='Odette'&&c.name==='a1TeamSplendor'&&c.value===4))).toBe(true))
  expect(vi.mocked(api.evaluateLiveTeam).mock.calls.every(([r])=>!r.conditionals?.some(c=>c.sheet==='Odette'&&c.name==='a1TeamSplendor'&&c.value===6))).toBe(true)
  expect(document.querySelector('input[type="number"][max="4"]')).toBeTruthy()
})

test('late GOOD parse and merge replies cannot replace the active slot after A-B-A switches',async()=>{
  let resolveParse!:(value:any)=>void
  vi.mocked(window.giao.parseGOODText).mockImplementation(()=>new Promise(resolve=>{resolveParse=resolve}))
  useAppStore.setState({activeSlotId:'a',pendingDiff:null,pendingExtraGood:null})
  const parsing=useAppStore.getState().parseGoodTextForDiff('{}')
  useAppStore.setState({activeSlotId:'b'});useAppStore.setState({activeSlotId:'a'})
  resolveParse({diff:{sourceSlotId:'a',items:[]},sourceName:'old',good:{}})
  await parsing;expect(useAppStore.getState().pendingDiff).toBeNull()

  const api=makeMockApi(),overview=await api.getCurrentState()
  let resolveMerge!:(value:any)=>void
  window.giao=api
  vi.mocked(api.applyDiffMerge).mockImplementation(()=>new Promise(resolve=>{resolveMerge=resolve}))
  useAppStore.setState({activeSlotId:'a',pendingDiff:{sourceSlotId:'a',items:[]} as any})
  const merging=useAppStore.getState().commitPendingDiff({})
  useAppStore.setState({activeSlotId:'b'})
  resolveMerge({state:{...overview,activeSlotId:'a'},result:{added:0,upgraded:0,stateChanged:0,deleted:0,skipped:0}})
  await merging;expect(useAppStore.getState().activeSlotId).toBe('b')
  useAppStore.setState({pendingDiff:{sourceSlotId:'a',items:[]} as any})
  await expect(useAppStore.getState().commitPendingDiff({})).rejects.toThrow('其他存档')
  expect(api.applyDiffMerge).toHaveBeenCalledTimes(1)
})

test('shared equipment: old four-piece labels do not override real 2+2 and both roles can inspect all five pieces',async()=>{
  const {api}=await sharedTeamFixture()
  render(<App/>);await waitFor(()=>expect(screen.getByText('配装优化')).toBeInTheDocument());fireEvent.click(screen.getByText('配装优化'))
  await waitFor(()=>expect(screen.getAllByRole('button',{name:/查看圣遗物/})).toHaveLength(2))
  await waitFor(()=>expect(vi.mocked(api.evaluateLiveTeam).mock.calls.some(([r])=>r.teammates?.some(m=>m.character.key==='Noelle'&&m.set4===undefined&&m.artifacts?.length===5))).toBe(true))
  expect(screen.queryByText(/手动模拟：/)).not.toBeInTheDocument()
  fireEvent.click(screen.getAllByRole('button',{name:/查看圣遗物/})[1]!)
  const dialog=screen.getByRole('dialog',{name:'当前圣遗物详情'})
  expect(within(dialog).getByText(/诺艾尔 · 当前圣遗物 \(5\/5\)/)).toBeInTheDocument()
  expect(within(dialog).getByText(/饰金之梦 2件套 \+ 来歆余响 2件套 \+ 1件散件/)).toBeInTheDocument()
  for(const name of ['生之花','死之羽','时之沙','空之杯','理之冠'])expect(within(dialog).getByText(name)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'关闭圣遗物详情'}))
  fireEvent.click(screen.getAllByRole('button',{name:/查看圣遗物/})[0]!)
  expect(screen.getByText(/雷电将军 · 当前圣遗物/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'关闭圣遗物详情'}))
  fireEvent.click(optimizerStep('目标'))
  expect(screen.queryByRole('button',{name:/查看圣遗物/})).not.toBeInTheDocument()
})

test('profile edited in one team is persisted and an old team loads the new values without writing old values back',async()=>{
  const {api,read}=await sharedTeamFixture()
  render(<App/>);await waitFor(()=>expect(screen.getByText('配装优化')).toBeInTheDocument());fireEvent.click(screen.getByText('配装优化'))
  await waitFor(()=>expect(screen.getByText('看面板/优化')).toBeInTheDocument());fireEvent.click(screen.getByText('看面板/优化'))
  await waitFor(()=>expect(screen.getByLabelText('角色命座')).toHaveValue('6'))
  fireEvent.change(screen.getByLabelText('角色命座'),{target:{value:'5'}})
  await waitFor(()=>expect(api.upsertCharacter).toHaveBeenCalledWith(expect.objectContaining({key:'Noelle',constellation:5,talent:{auto:8,skill:9,burst:10}}),'default'))
  await waitFor(()=>expect(read().teams.every(t=>t.rosterSlots![1]!.constellation===5)).toBe(true))
  const writes=vi.mocked(api.upsertCharacter).mock.calls.length
  await openTeamMenu();fireEvent.click(screen.getByRole('button',{name:/切换队伍/}));fireEvent.click(await screen.findByText('旧队伍B'))
  fireEvent.click(await screen.findByText('看面板/优化'))
  await waitFor(()=>expect(screen.getByLabelText('角色命座')).toHaveValue('5'))
  expect(api.upsertCharacter).toHaveBeenCalledTimes(writes)
  expect(useAppStore.getState().characters.find(c=>c.key==='Noelle')?.constellation).toBe(5)
})

test('one-click equip clears the active manual set and the same character override in other teams',async()=>{
  const {api,arts,read}=await sharedTeamFixture(true)
  const stats=(await api.evaluateLiveTeam({} as never)).stats
  vi.mocked(api.runOptimization).mockResolvedValue({builds:[{rank:1,targetValue:2000,deltaPercent:10,stats,artifactIds:Object.fromEntries(arts.map(a=>[a.slotKey,a.id])) as any,weaponId:'test_whiteblind',setCounts:{GildedDreams:2,EchoesOfAnOffering:2,ObsidianCodex:1}}],baselineValue:1000,elapsedMs:1,cancelled:false,progress:{computed:1,failed:0,skipped:0,remaining:0,total:1}})
  render(<App/>);await waitFor(()=>expect(screen.getByText('配装优化')).toBeInTheDocument());fireEvent.click(screen.getByText('配装优化'))
  fireEvent.click(await findOptimizerStep('结果'))
  const run=await screen.findByRole('button',{name:/为 诺艾尔 优化圣遗物/});fireEvent.click(run)
  fireEvent.click(await screen.findByText('一键应用此配装'))
  await waitFor(()=>expect(api.applyBuildToCharacter).toHaveBeenCalledWith('Noelle',expect.objectContaining({flower:'shared_flower'}),undefined,'default'))
  await screen.findByText('已装备至角色库，并同步当前队伍（已创建安全快照）')
  await waitFor(()=>expect(read().teams.every(t=>t.rosterSlots![1]!.setMode==='equipped'&&t.rosterSlots![1]!.set4==='')).toBe(true))
  fireEvent.click(optimizerStep('队伍'))
  expect(screen.queryByText(/手动模拟：/)).not.toBeInTheDocument()
})


test('081 motion: a landed solve reveals once, a running solve dims the old results, and step switches never replay',async()=>{
  const {api,arts}=await sharedTeamFixture(true)
  const stats=(await api.evaluateLiveTeam({} as never)).stats
  const res={builds:[{rank:1,targetValue:2000,deltaPercent:10,stats,artifactIds:Object.fromEntries(arts.map(a=>[a.slotKey,a.id])) as any,weaponId:'test_whiteblind',setCounts:{GildedDreams:2,EchoesOfAnOffering:2,ObsidianCodex:1}}],baselineValue:1000,elapsedMs:1,cancelled:false,progress:{computed:1,failed:0,skipped:0,remaining:0,total:1}}
  vi.mocked(api.runOptimization).mockResolvedValue(res)
  render(<App/>);await waitFor(()=>expect(screen.getByText('配装优化')).toBeInTheDocument());fireEvent.click(screen.getByText('配装优化'))
  fireEvent.click(await findOptimizerStep('结果'))
  fireEvent.click(await screen.findByRole('button',{name:/为 诺艾尔 优化圣遗物/}))
  await screen.findByText('一键应用此配装')
  // 098: one solid teal key per screen — with a result it is 「应用此配装」.
  expect(document.querySelectorAll('.amg-primary-btn')).toHaveLength(1)
  expect(document.querySelector('.amg-primary-btn')).toHaveTextContent('一键应用此配装')
  expect(document.querySelector('.optimizer-results')).toHaveAttribute('data-reveal','true')
  await waitFor(()=>expect(document.querySelector('.optimizer-results')).not.toHaveAttribute('data-reveal'),{timeout:1500})
  fireEvent.click(optimizerStep('伤害面板'));fireEvent.click(optimizerStep('结果'))
  expect(document.querySelector('.optimizer-results')).not.toHaveAttribute('data-reveal')
  let resolve:(v:typeof res)=>void=()=>{}
  vi.mocked(api.runOptimization).mockImplementationOnce(()=>new Promise(r=>{resolve=r as typeof resolve}))
  // 098: with a result on screen the run key becomes the teal-outline 重新计算 (Ctrl+Enter).
  fireEvent.click(screen.getByRole('button',{name:/重新计算/}))
  await waitFor(()=>expect(document.querySelector('.optimizer-results')).toHaveAttribute('data-stale','true'))
  await act(async()=>{resolve(res)})
  await waitFor(()=>expect(document.querySelector('.optimizer-results')).not.toHaveAttribute('data-stale'))
  expect(document.querySelector('.optimizer-results')).toHaveAttribute('data-reveal','true')
})


test('084 feel: solve results and the current step survive leaving the optimizer page; a changed inventory does not bring them back',async()=>{
  const {api,arts}=await sharedTeamFixture(true)
  const stats=(await api.evaluateLiveTeam({} as never)).stats
  vi.mocked(api.runOptimization).mockResolvedValue({builds:[{rank:1,targetValue:2000,deltaPercent:10,stats,artifactIds:Object.fromEntries(arts.map(a=>[a.slotKey,a.id])) as any,weaponId:'test_whiteblind',setCounts:{GildedDreams:2,EchoesOfAnOffering:2,ObsidianCodex:1}}],baselineValue:1000,elapsedMs:1,cancelled:false,progress:{computed:1,failed:0,skipped:0,remaining:0,total:1}})
  render(<App/>);await waitFor(()=>expect(screen.getByText('配装优化')).toBeInTheDocument());fireEvent.click(screen.getByText('配装优化'))
  fireEvent.click(await findOptimizerStep('结果'))
  fireEvent.click(await screen.findByRole('button',{name:/为 诺艾尔 优化圣遗物/}))
  await screen.findByText('一键应用此配装')
  fireEvent.click(screen.getByText('圣遗物库'))
  await waitFor(()=>expect(screen.queryByText('一键应用此配装')).not.toBeInTheDocument())
  fireEvent.click(screen.getByText('配装优化'))
  // Back on step 3 with the same result, without solving again.
  await screen.findByText('一键应用此配装')
  expect(api.runOptimization).toHaveBeenCalledTimes(1)
  // The restored result does not replay the landing reveal.
  expect(document.querySelector('.optimizer-results')).not.toHaveAttribute('data-reveal')
  // An inventory change while away makes the old result stale: it is not brought back.
  fireEvent.click(screen.getByText('圣遗物库'))
  await waitFor(()=>expect(screen.queryByText('一键应用此配装')).not.toBeInTheDocument())
  act(()=>{useAppStore.setState(st=>({artifacts:[...st.artifacts]}))})
  fireEvent.click(screen.getByText('配装优化'))
  await findOptimizerStep('队伍')
  expect(screen.queryByText('一键应用此配装')).not.toBeInTheDocument()
})

test('084 feel: deleting the open team offers undo, which restores the same team and reopens it',async()=>{
  const {api,read}=await sharedTeamFixture()
  vi.mocked(api.deleteTeam).mockImplementation(async id=>read().teams.filter(t=>t.id!==id))
  render(<App/>);fireEvent.click(await screen.findByText('配装优化'))
  await waitFor(()=>expect(useAppStore.getState().teams.map(t=>t.id)).toContain('共享队伍A'))
  await openTeamMenu()
  const del=await screen.findByRole('button',{name:'删除当前队伍方案'})
  const deleted=useAppStore.getState().teams.find(t=>t.id==='共享队伍A')!
  fireEvent.click(del)
  await waitFor(()=>expect(api.deleteTeam).toHaveBeenCalledWith('共享队伍A'))
  const undo=await screen.findByRole('button',{name:'撤销'})
  fireEvent.click(undo)
  await waitFor(()=>expect(api.saveTeam).toHaveBeenCalledWith(expect.objectContaining({id:'共享队伍A',name:deleted.name}),'default'))
  await screen.findByText('已恢复队伍方案「共享队伍A」')
  expect(screen.queryByRole('button',{name:'撤销'})).not.toBeInTheDocument()
  await waitFor(()=>expect(screen.getByRole('button',{name:'队伍：共享队伍A'})).toBeInTheDocument())
})

test('084 feel: deleting a saved build offers undo that re-saves it with the same id',async()=>{
  const build={id:'b1',name:'暴击流',charKey:'Noelle',updatedAt:'2026-01-01'} as never
  window.giao.deleteBuild=vi.fn().mockResolvedValue([])
  window.giao.saveBuild=vi.fn().mockResolvedValue([build])
  useAppStore.setState({builds:[build],toasts:[]})
  await useAppStore.getState().deleteCharacterBuild('b1')
  expect(useAppStore.getState().builds).toEqual([])
  const toast=useAppStore.getState().toasts.at(-1)!
  expect(toast.text).toBe('已删除配装方案')
  expect(toast.action?.label).toBe('撤销')
  toast.action!.run()
  await waitFor(()=>expect(useAppStore.getState().builds).toEqual([build]))
  expect(window.giao.saveBuild).toHaveBeenCalledWith(build)
})

test('084 feel: undo never restores a build into a different save slot',async()=>{
  const build={id:'b1',name:'暴击流',charKey:'Noelle',updatedAt:'2026-01-01'} as never
  window.giao.deleteBuild=vi.fn().mockResolvedValue([])
  window.giao.saveBuild=vi.fn().mockResolvedValue([build])
  useAppStore.setState({activeSlotId:'default',builds:[build],toasts:[]})
  await useAppStore.getState().deleteCharacterBuild('b1')
  const toast=useAppStore.getState().toasts.at(-1)!
  useAppStore.setState({activeSlotId:'other'})
  toast.action!.run()
  expect(window.giao.saveBuild).not.toHaveBeenCalled()
  expect(useAppStore.getState().toasts.at(-1)!.text).toBe('已切换存档，无法撤销上一次删除')
})

test('delayed profile saves cannot restore stale values after switching accounts away and back',async()=>{
  const base=await window.giao.getCurrentState()
  const profile={key:'Noelle' as const,level:90,ascension:6 as const,constellation:6,talent:{auto:8,skill:9,burst:10}}
  const cached={...profile,equippedArtifacts:{flower:'',plume:'',sands:'',goblet:'',circlet:''},equippedWeapon:''}
  let resolve:(state:SlotOverviewPayload)=>void=()=>{}
  vi.mocked(window.giao.upsertCharacter).mockImplementation(()=>new Promise(r=>{resolve=r}))
  useAppStore.setState({activeSlotId:'a',characters:[]})
  const saving=useAppStore.getState().upsertCharacter(profile,{slotId:'a',silent:true})
  expect(window.giao.upsertCharacter).toHaveBeenCalledWith(profile,'a')
  useAppStore.setState({activeSlotId:'b',characters:[]})
  useAppStore.setState({activeSlotId:'a',characters:[{...cached,constellation:2}]})
  resolve({...base,activeSlotId:'a',characters:[cached]});await saving
  expect(useAppStore.getState().characters[0]!.constellation).toBe(2)
  await useAppStore.getState().upsertCharacter(profile,{slotId:'b',silent:true})
  expect(window.giao.upsertCharacter).toHaveBeenCalledTimes(1)
})


test('equipment viewer derives the main stat for uncached Beta artifacts and shows empty slots',()=>{
  const {mainStatVal,...raw}=sampleCachedArtifact
  render(<EquipmentDetailsModal open locale="chs" gameNames={getGameNames()} charKey="Noelle" artifacts={[raw as ICachedArtifact]} onClose={()=>{}}/>)
  expect(document.querySelector('[data-artifact-main-stat]')).toHaveTextContent('生命值4,780'); expect(screen.getByText('4,780')).toHaveClass('giao-num','shrink-0')
  expect(screen.getAllByText('未装备')).toHaveLength(4)
})


test('artifact exclusion modal synchronizes owner filters and explains remaining restrictions',()=>{
  const include=vi.fn(),owner=vi.fn(),run=vi.fn()
  const props={open:true,artifact:sampleCachedArtifact,locale:'chs' as const,gameNames:getGameNames(),focusedCharKey:'Noelle' as const,excluded:false,excludeCharKeys:[],excludeOthers:false,excludeTeammates:true,excludeLocked:true,teammateKeys:['RaidenShogun' as const],onInclude:include,onAllowOwner:owner,onClose:vi.fn(),onRun:run}
  const view=render(<ResultArtifactModal {...props}/>)
  fireEvent.click(screen.getByLabelText('将此圣遗物计入优化'))
  expect(include).toHaveBeenCalledWith(false)
  fireEvent.click(screen.getByLabelText('允许使用「雷电将军」的圣遗物'))
  expect(owner).toHaveBeenCalledWith('RaidenShogun',false)
  expect(screen.getByText('仍受“排除同队队友已装备”限制')).toBeInTheDocument()
  expect(screen.getByText('仍受“排除其他已锁定”限制')).toBeInTheDocument()
  fireEvent.click(screen.getByText('重新开始优化'));expect(run).toHaveBeenCalledTimes(1)
  view.rerender(<ResultArtifactModal {...props} focusedCharKey="RaidenShogun" excluded excludeCharKeys={['RaidenShogun']}/>)
  expect(screen.getByLabelText('将此圣遗物计入优化')).not.toBeChecked()
  expect(screen.queryByLabelText(/允许使用/)).not.toBeInTheDocument()
})

test('excluding a result piece clears old results, keeps its modal open and reruns with saved exclusions',async()=>{
  const {api,arts,read}=await sharedTeamFixture(true)
  const stats=(await api.evaluateLiveTeam({} as never)).stats
  vi.mocked(api.runOptimization).mockResolvedValue({builds:[{rank:1,targetValue:2000,deltaPercent:10,stats,artifactIds:Object.fromEntries(arts.map(a=>[a.slotKey,a.id])) as any,weaponId:'test_whiteblind',setCounts:{GildedDreams:2,EchoesOfAnOffering:2,ObsidianCodex:1}}],baselineValue:1000,elapsedMs:1,cancelled:false,progress:{computed:1,failed:0,skipped:0,remaining:0,total:1}})
  render(<App/>);fireEvent.click(await screen.findByText('配装优化'))
  fireEvent.click(await findOptimizerStep('结果'))
  fireEvent.click(await screen.findByRole('button',{name:/为 诺艾尔 优化圣遗物/}))
  fireEvent.click((await screen.findAllByRole('button',{name:/查看圣遗物/}))[0]!)
  fireEvent.click(screen.getByLabelText('将此圣遗物计入优化'))
  await waitFor(()=>expect(screen.queryByText('一键应用此配装')).not.toBeInTheDocument())
  expect(screen.getByRole('dialog',{name:'圣遗物详情与优化排除'})).toBeInTheDocument()
  fireEvent.click(screen.getByText('重新开始优化'))
  await waitFor(()=>expect(api.runOptimization).toHaveBeenLastCalledWith(expect.objectContaining({excludeArtifactIds:['shared_flower']})))
  await waitFor(()=>expect(read().teams.find(t=>t.id==='共享队伍A')?.excludeArtifactIds).toEqual(['shared_flower']))
  expect(screen.queryByRole('dialog',{name:'圣遗物详情与优化排除'})).not.toBeInTheDocument()
})

test('weapon comparison keeps candidate settings and applies only the selected simulation entry',async()=>{
  const req={character:{key:'RaidenShogun' as const,level:90,ascension:6 as const,constellation:0,talent:{auto:9,skill:9,burst:9}},weapon:{key:'TheCatch' as const,level:90,ascension:6 as const,refinement:5 as const,location:'' as const,lock:false},artifacts:[],targetTag:listCharacterFormulas('RaidenShogun').find(f=>f.tag.q==='dmg')!.tag,minimumER:200}
  const entry={id:'weapon_1',weapon:{...req.weapon,key:'EngulfingLightning' as const,refinement:1 as const},conditionals:[],rawValue:120,balancedValue:130,rawDeltaPct:20,balancedDeltaPct:18,rawCR:.5,rawCD:1,balancedCR:.6,balancedCD:1.2,energyRecharge:1.8,meetsER:false,balancedArtifacts:[]}
  vi.mocked(window.giao.compareWeapons).mockResolvedValue({baseline:{...entry,id:'baseline',weapon:req.weapon},entries:[entry]})
  const use=vi.fn()
  render(<WeaponCompareModal open locale="chs" gameNames={getGameNames()} baseRequest={req} onClose={()=>{}} onUse={use}/>)
  fireEvent.click(screen.getByText('添加候选武器'))
  fireEvent.click((await screen.findAllByText('薙草之稻光'))[0]!)
  fireEvent.click(screen.getByText('确认武器与被动'))
  fireEvent.change(screen.getByLabelText('薙草之稻光 武器等级'),{target:{value:'80'}})
  fireEvent.click(screen.getByText('开始武器对比'))
  await waitFor(()=>expect(window.giao.compareWeapons).toHaveBeenCalledWith(expect.objectContaining({minimumER:200,candidates:[expect.objectContaining({weapon:expect.objectContaining({key:'EngulfingLightning',level:80})})]})))
  fireEvent.click(await screen.findByText('用于当前模拟'))
  expect(use).toHaveBeenCalledWith(entry)
  expect(screen.getAllByText('低于充能要求')).toHaveLength(2)
  expect(window.giao.upsertWeapon).not.toHaveBeenCalled()
})


describe('v0.4.2 combat conditions and traveler aliases',()=>{
 test('gendered elemental Traveler entries share the working portrait and disappear from the picker',()=>{
   const names=getGameNames(),patched={...names,characters:{...names.characters,TravelerGeoM:{...names.characters.TravelerGeo!,chs:'空（岩元素）'},TravelerGeoF:{...names.characters.TravelerGeo!,chs:'荧（岩元素）'}}}
   expect(safeCharIcon('TravelerGeoM')).toBe(safeCharIcon('TravelerGeo'))
   expect(safeCharIcon('TravelerGeoF')).toBe(safeCharIcon('TravelerGeo'))
   expect(safeCharIcon('TravelerGeoF')).toBeTruthy()
   render(<CharacterPickerModal open title="旅行者" locale="chs" gameNames={patched} onSelect={()=>{}} onClose={()=>{}}/>)
   expect(screen.queryByText('空（岩元素）')).not.toBeInTheDocument()
   expect(screen.queryByText('荧（岩元素）')).not.toBeInTheDocument()
   expect(screen.getAllByText('旅行者·岩')).toHaveLength(1)
 })
 test('Durin reaction selector enables only chosen elements and clearing the last reaction disables C2',()=>{
   function Harness(){const [values,setValues]=React.useState<Record<string,number|string>>({});return <DurinReactionSelector locale="chs" constellation={2} getValue={name=>values[name]} onChange={(name,v)=>setValues(prev=>({...prev,[name]:v}))}/>}
   render(<Harness/>)
   expect(screen.getByText('二命增伤：未触发')).toBeInTheDocument()
   fireEvent.click(screen.getByLabelText('蒸发'))
   expect(screen.getByText('二命生效元素：火、水（各 +50%）')).toBeInTheDocument()
   expect(screen.getByLabelText('融化')).not.toBeChecked()
   fireEvent.click(screen.getByLabelText('融化'))
   expect(screen.getByText('二命生效元素：火、水、冰（各 +50%）')).toBeInTheDocument()
   fireEvent.click(screen.getByLabelText('蒸发'));fireEvent.click(screen.getByLabelText('融化'))
   expect(screen.getByText('二命增伤：未触发')).toBeInTheDocument()
 })
 test('Scroll reaction selection defaults to ordinary tier and Nightsoul requires its own checkbox',()=>{
   function Harness(){const [values,setValues]=React.useState<Record<string,number|string>>({});return <ScrollReactionSelector locale="chs" ownerElement="pyro" getValue={name=>values[name]} onChange={(name,v)=>setValues(prev=>({...prev,[name]:v}))}/>}
   render(<Harness/>)
   fireEvent.click(screen.getByLabelText('水'))
   expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
   expect(screen.getByText('生效元素：火 12% · 水 12%')).toBeInTheDocument()
   fireEvent.click(screen.getByLabelText('水：触发时夜魂'))
   expect(screen.getByText('生效元素：火 40% · 水 40%')).toBeInTheDocument()
   fireEvent.click(screen.getByText('清空绘卷触发条件'))
   expect(screen.getByText('生效元素：未触发')).toBeInTheDocument()
 })
 test('artifact condition editor starts Hunter at zero, shares caller state and keeps manual selections on reopen',()=>{
   function Harness(){const [values,setValues]=React.useState<Record<string,number|string>>({}),[open,setOpen]=React.useState(true);return <><button onClick={()=>setOpen(true)}>重新打开条件</button><ArtifactConditionsModal open={open} locale="chs" gameNames={getGameNames()} catalog={getCondCatalog()} setKeys={['MarechausseeHunter']} prefix="slot0" ownerElement="hydro" values={values} onChange={(key,v)=>setValues(prev=>({...prev,[key]:v}))} onClose={()=>setOpen(false)}/></>}
   render(<Harness/>)
   expect(screen.getByText('条件未触发')).toBeInTheDocument()
   const input=screen.getByRole('slider');expect(input).toHaveValue('0')
   fireEvent.change(input,{target:{value:'3'}})
   expect(screen.getByText('1 项已设置')).toBeInTheDocument()
   fireEvent.click(screen.getByText('关闭'));fireEvent.click(screen.getByText('重新打开条件'))
   expect(screen.getByRole('slider')).toHaveValue('3')
   fireEvent.click(screen.getByText('清空当前列表的套装触发条件'))
   expect(screen.getByRole('slider')).toHaveValue('0')
 })
})


test('magic qualification switches update the team status and are sent for both self and teammate',async()=>{
  const {api,read}=await sharedTeamFixture()
  const overview=read(),original=overview.teams[0]!,slots=original.rosterSlots!
  const durin={...slots[0]!,charKey:'Durin',weaponKey:'FavoniusGreatsword',constellation:2},klee={...slots[1]!,charKey:'Klee',weaponKey:'FavoniusCodex'}
  const team={...original,charKey:'Durin',weaponKey:'FavoniusGreatsword',constellation:2,rosterSlots:[durin,klee,null,null],teammates:[klee,null,null],focusedSlot:0 as const,selectedFormulaId:listCharacterFormulas('Durin').find(f=>f.tag.q==='dmg')!.id}
  vi.mocked(api.getCurrentState).mockResolvedValue({...overview,teams:[team],characters:[]})
  render(<App/>);fireEvent.click(await screen.findByText('配装优化'))
  expect(await screen.findByText('魔导·秘仪：未满足（0 名角色已开启资格）')).toBeInTheDocument()
  fireEvent.click(screen.getByText('完成魔女课业（参与双魔导统计）'))
  expect(screen.getByText('魔导·秘仪：未满足（1 名角色已开启资格）')).toBeInTheDocument()
  fireEvent.click(screen.getByText('完成「魔女的课业」后'))
  expect(screen.getByText('魔导·秘仪：已满足（2 名角色已开启资格）')).toBeInTheDocument()
  await waitFor(()=>expect(vi.mocked(api.evaluateLiveTeam).mock.calls.some(([request])=>request.conditionals?.some(c=>c.src==='0'&&c.sheet==='Durin'&&c.name==='lockHomework')&&request.conditionals?.some(c=>c.src==='1'&&c.sheet==='Klee'&&c.name==='lockHomework'))).toBe(true))
  fireEvent.click(screen.getByText('完成「魔女的课业」后'))
  expect(screen.getByText('魔导·秘仪：未满足（1 名角色已开启资格）')).toBeInTheDocument()
})


test('extra buff value can be entered immediately inside the picker and retained after closing',()=>{
 function Harness(){const [buffs,setBuffs]=React.useState({});return <BonusStatsBar locale="chs" customBuffs={buffs} onChange={setBuffs}/>}
 render(<Harness/>)
 fireEvent.click(screen.getByText('添加额外 Buff'))
 fireEvent.click(screen.getByRole('button',{name:'元素精通'}))
 const input=screen.getByLabelText('元素精通 数值')
 expect(input).toHaveFocus()
 fireEvent.change(input,{target:{value:'120'}})
 expect(screen.getByText('添加额外自定义增益')).toBeInTheDocument()
 expect(input).toHaveValue('120')
 fireEvent.click(screen.getByLabelText('关闭额外Buff'))
 expect(screen.queryByText('添加额外自定义增益')).not.toBeInTheDocument()
 fireEvent.click(screen.getByText('添加额外 Buff'))
 expect(screen.getByLabelText('元素精通 数值')).toHaveValue('120')
})


test('changing a buff retains other numeric preview labels while the next calculation is pending',async()=>{
 const {api}=await sharedTeamFixture()
 const base=await api.evaluateLiveTeam({} as never)
 vi.mocked(api.evaluateLiveTeam).mockResolvedValue({...base,buffImpacts:{'slot0:RaidenShogun:InBurst':{key:'slot0:RaidenShogun:InBurst',active:false,targetDelta:1,targetDeltaPct:1,statDeltas:[{stat:'atk',delta:123}]}}})
 render(<App/>);fireEvent.click(await screen.findByText('配装优化'))
 await screen.findByText('攻击 +123')
 const card=screen.getByText('处于「梦想一心」状态（普攻/重击/下落视为爆发伤害）').closest('.rounded-xl') as HTMLElement
 vi.mocked(api.evaluateLiveTeam).mockImplementation(()=>new Promise(()=>{}))
 const before=vi.mocked(api.evaluateLiveTeam).mock.calls.length
 fireEvent.click(within(card).getByRole('button',{name:'未启用'}))
 await waitFor(()=>expect(vi.mocked(api.evaluateLiveTeam).mock.calls.length).toBeGreaterThan(before))
 expect(within(card).getByText('攻击 +123')).toBeInTheDocument()
 expect(within(card).queryByText('条件说明:')).not.toBeInTheDocument()
})


test('one primary response publishes changed Buff effects and completes the panel without a second damage request',async()=>{
 const {api}=await sharedTeamFixture();const base=await api.evaluateLiveTeam({} as never);
 const key='slot0:RaidenShogun:InBurst';
 const impact={key,active:false,targetDelta:1,targetDeltaPct:1,statDeltas:[{stat:'atk' as const,delta:123}]};
 vi.mocked(api.evaluateLiveTeam).mockResolvedValue({...base,buffImpacts:{[key]:impact}});
 render(<App/>);fireEvent.click(await screen.findByText('配装优化'));
 await screen.findByText('攻击 +123');
 const card=screen.getByText('处于「梦想一心」状态（普攻/重击/下落视为爆发伤害）').closest('.rounded-xl') as HTMLElement;
 let finish:((value:typeof base)=>void)|undefined;
 vi.mocked(api.evaluateLiveTeam).mockImplementation(request=>request.probeConditionals?.length===1
  ?new Promise(resolve=>{finish=resolve}) :new Promise(()=>{}));
 const before=vi.mocked(api.evaluateLiveTeam).mock.calls.length;
 fireEvent.click(within(card).getByRole('button',{name:'未启用'}));
 await waitFor(()=>expect(finish).toBeTypeOf('function'));
 await act(async()=>{finish!({...base,buffImpacts:{[key]:{...impact,active:true,statDeltas:[{stat:'atk',delta:456}]}}})});
 expect(await within(card).findByText('攻击 +456')).toBeInTheDocument();
 await waitFor(()=>expect(screen.queryAllByText('伤害更新中…')).toHaveLength(0));
 const primary=vi.mocked(api.evaluateLiveTeam).mock.calls.slice(before).filter(([r])=>r.evaluationLane==='base');
 expect(primary).toHaveLength(1);
 expect(primary[0]![0].probeConditionals).toHaveLength(1);
});

test('weapon comparison uses gain/loss colors and neutral rounded zero in both value columns',async()=>{
 const req={character:{key:'RaidenShogun' as const,level:90,ascension:6 as const,constellation:0,talent:{auto:9,skill:9,burst:9}},weapon:{key:'TheCatch' as const,level:90,ascension:6 as const,refinement:5 as const,location:'' as const,lock:false},artifacts:[],targetTag:listCharacterFormulas('RaidenShogun').find(f=>f.tag.q==='dmg')!.tag};
 const entry={id:'gain',weapon:{...req.weapon,key:'EngulfingLightning' as const},conditionals:[],rawValue:120,balancedValue:130,rawDeltaPct:20,balancedDeltaPct:-18,rawCR:.5,rawCD:1,balancedCR:.6,balancedCD:1.2,energyRecharge:2,meetsER:true,balancedArtifacts:[]};
 vi.mocked(window.giao.compareWeapons).mockResolvedValue({baseline:{...entry,id:'baseline',weapon:req.weapon},entries:[entry,{...entry,id:'zero',rawValue:100,balancedValue:100,rawDeltaPct:-0.01,balancedDeltaPct:0.01}]});
 render(<WeaponCompareModal open locale="chs" gameNames={getGameNames()} baseRequest={req} onClose={()=>{}} onUse={()=>{}}/>);
 fireEvent.click(screen.getByText('添加候选武器'));fireEvent.click((await screen.findAllByText('薙草之稻光'))[0]!);fireEvent.click(screen.getByText('确认武器与被动'));fireEvent.click(screen.getByText('开始武器对比'));
 expect((await screen.findByText('+20.0%')).closest('td')).toHaveClass('text-giao-positive');
 expect(screen.getByText('-18.0%').closest('td')).toHaveClass('text-giao-negative');
 for(const cell of screen.getAllByText('0.0%'))expect(cell.closest('td')).toHaveClass('text-giao-text');
 expect(screen.getByText(/当前武器$/).closest('tr')?.querySelectorAll('td.text-giao-text')).toHaveLength(2);
});

test('full damage sheet loads and updates cleanly while primary live evaluation explicitly uses the base lane',async()=>{
 const {api}=await sharedTeamFixture();
 render(<App/>);
 fireEvent.click(await screen.findByText('配装优化'));
 await waitFor(()=>expect(vi.mocked(api.evaluateLiveTeam).mock.calls.some(([req])=>req.evaluationLane==='base')).toBe(true));
 // Switch to the full damage sheet tab after liveReqSeq has already advanced.
 const sheetCallsBefore=vi.mocked(api.evaluateFullDamageSheet).mock.calls.length;
 fireEvent.click(optimizerStep('伤害面板'));
 await waitFor(()=>expect(vi.mocked(api.evaluateFullDamageSheet).mock.calls.length).toBeGreaterThan(sheetCallsBefore));
});

test('auto-saves a newly created team immediately across tab switches without clicking save', async () => {
  const api = makeMockApi()
  let savedTeams: SavedTeamPreset[] = []
  vi.mocked(api.saveTeam).mockImplementation(async (preset) => {
    const id = preset.id || `team_${savedTeams.length + 1}`
    const full: SavedTeamPreset = { ...preset, id, updatedAt: '2026-12-02T10:00:00.000Z' }
    savedTeams = [full, ...savedTeams.filter((t) => t.id !== id)]
    return savedTeams
  })
  window.giao = api
  render(<App />)

  fireEvent.click(await screen.findByText('配装优化'))
  await openTeamMenu()
  fireEvent.click(await screen.findByRole('button', { name: '新建空队伍' }))
  await screen.findByText('当前为空队伍')

  // Immediately pick 玛拉妮 into slot 1, do NOT click 保存方案, and switch to 圣遗物库 right away
  fireEvent.click(screen.getAllByRole('button', { name: /\+ 选择角色开始配队/ })[0]!)
  fireEvent.click(await screen.findByText('玛拉妮'))
  await waitFor(() => expect(screen.getAllByText('玛拉妮').length).toBeGreaterThan(0))

  fireEvent.click(screen.getByText('圣遗物库'))
  await waitFor(() => expect(savedTeams.some((t) => t.rosterSlots?.[0]?.charKey === 'Mualani')).toBe(true))

  // Return to 配装优化: 玛拉妮 must still be there automatically
  fireEvent.click(screen.getByText('配装优化'))
  await waitFor(() => expect(screen.getAllByText('玛拉妮').length).toBeGreaterThan(0))
  expect(screen.queryByText('当前为空队伍')).toBeNull()
})

test('auto-creates and flushes a team when editing an empty save without clicking + or save', async () => {
  const api = makeMockApi()
  let savedTeams: SavedTeamPreset[] = []
  vi.mocked(api.saveTeam).mockImplementation(async (preset) => {
    const id = preset.id || `team_${savedTeams.length + 1}`
    const full: SavedTeamPreset = { ...preset, id, updatedAt: '2026-12-02T10:00:00.000Z' }
    savedTeams = [full, ...savedTeams.filter((t) => t.id !== id)]
    return savedTeams
  })
  window.giao = api
  render(<App />)

  fireEvent.click(await screen.findByText('配装优化'))
  await openTeamMenu()
  const nameInput = await screen.findByLabelText('队伍名称')
  // Wait for passive formula hydration to settle: no spurious team should be created yet
  await waitFor(() => expect(vi.mocked(api.listCharacterFormulas)).toHaveBeenCalled())
  expect(savedTeams).toHaveLength(0)

  // Edit team name directly without clicking + or 保存方案, then immediately leave to 圣遗物库
  fireEvent.change(nameInput, { target: { value: '落芙测试队' } })
  fireEvent.click(screen.getByText('圣遗物库'))

  await waitFor(() => expect(savedTeams.some((t) => t.name === '落芙测试队')).toBe(true))
  fireEvent.click(screen.getByText('配装优化'))
  expect(await screen.findByRole('button', { name: '队伍：落芙测试队' })).toBeInTheDocument()
})

test('DatabasesPage offers one-click import GOOD as new slot and MultiOptEditor marks active crit mode clearly', async () => {
  const api = makeMockApi()
  const baseOverview = await api.getCurrentState()
  const importedOverview: SlotOverviewPayload = {
    ...baseOverview,
    activeSlotId: 'slot_imported',
    slots: [
      ...baseOverview.slots,
      {
        id: 'slot_imported',
        name: '朋友存档',
        createdAt: '2026-12-02T10:00:00.000Z',
        updatedAt: '2026-12-02T10:00:00.000Z',
        artifactCount: 10,
        characterCount: 4,
        weaponCount: 4,
        sizeBytes: 4096,
      },
    ],
  }
  vi.mocked(api.importGOODToNewSlot).mockResolvedValue({
    slot: importedOverview.slots[1]!,
    artifactCount: 10,
    characterCount: 4,
    weaponCount: 4,
    teamCount: 2,
    buildCount: 1,
    state: importedOverview,
  })
  window.giao = api
  render(<App />)

  fireEvent.click(await screen.findByText('存档与快照'))
  fireEvent.click(await screen.findByRole('button', { name: '从 GOOD 导入新建存档' }))
  await waitFor(() => expect(api.importGOODToNewSlot).toHaveBeenCalledTimes(1))
  expect(await screen.findByText(/已新建存档「朋友存档」/)).toBeInTheDocument()

  fireEvent.click(screen.getByText('配装优化'))
  fireEvent.click(await findOptimizerStep('目标'))
  const avgBtn = await screen.findByRole('button', { name: '期望伤害 (推荐)' })
  expect(avgBtn).toHaveAttribute('aria-pressed', 'true')
  expect(avgBtn).toHaveClass('amg-selected-chip')
})

test('persists character buff triggers across new teams and app remounts', async () => {
  localStorage.clear()
  const { api } = await sharedTeamFixture()
  const baseOverview = await api.getCurrentState()
  const condCatalog = getCondCatalog()
  const bennettTeam: SavedTeamPreset = {
    id: 'team_bennett_src',
    name: '班尼特测试队',
    updatedAt: '2026-12-02T14:00:00.000Z',
    charKey: 'RaidenShogun',
    charLevel: 90,
    charAscension: 6,
    constellation: 0,
    talentAuto: 9,
    talentSkill: 9,
    talentBurst: 9,
    weaponKey: 'EngulfingLightning',
    weaponLevel: 90,
    refinement: 1,
    rosterSlots: [
      { charKey: 'RaidenShogun', level: 90, ascension: 6, constellation: 0, talentAuto: 9, talentSkill: 9, talentBurst: 9, weaponKey: 'EngulfingLightning', weaponLevel: 90, refinement: 1, set4: '' },
      { charKey: 'Bennett', level: 90, ascension: 6, constellation: 6, talentAuto: 1, talentSkill: 9, talentBurst: 10, weaponKey: 'AquilaFavonia', weaponLevel: 90, refinement: 1, set4: '' },
      null,
      null,
    ],
    activeMember: '0',
    focusedSlot: 0,
    teammates: [],
    targetMode: 'single',
    selectedFormulaId: 'RaidenShogun:burst:dmg',
    reaction: 'none',
    multiOptFrames: [],
    critMode: 'avg',
    enemyLevel: 100,
    enemyRes: 10,
    excludeTeammates: true,
    excludeOthers: true,
    excludeLocked: false,
    condValues: {
      'slot1:Bennett:activeInArea': condCatalog.Bennett?.activeInArea?.list?.[0] ?? 'activeInArea',
    },
    customBuffs: {},
  }
  const withTeams: SlotOverviewPayload = {
    ...baseOverview,
    teams: [bennettTeam],
  }
  vi.mocked(api.getCurrentState).mockResolvedValue(withTeams)
  vi.mocked(api.saveTeam).mockImplementation(async (preset) => [
    ...withTeams.teams,
    { ...preset, id: preset.id ?? 'new_team', updatedAt: '2026-12-02T14:05:00.000Z' },
  ])
  window.giao = api
  localStorage.setItem('giao_last_team_id:default', 'team_bennett_src')

  const { unmount } = render(<App />)
  fireEvent.click(await screen.findByText('配装优化'))
  await screen.findByText('领域内的当前场上角色')

  // Simulate remount (e.g. tab switch or restart), then create a new blank team and pick Bennett
  unmount()
  render(<App />)
  await openTeamMenu()
  fireEvent.click(await screen.findByRole('button', { name: '新建空队伍' }))
  await screen.findByText('当前为空队伍')

  fireEvent.click(screen.getAllByRole('button', { name: /\+ 选择角色开始配队/ })[0]!)
  fireEvent.click(await screen.findByText('班尼特'))

  // Bennett's saved buff trigger ('activeInArea') should be restored automatically on the new team!
  await waitFor(() => {
    const calls = vi.mocked(api.evaluateLiveTeam).mock.calls
    expect(
      calls.some(([req]) =>
        req.conditionals?.some((c) => c.sheet === 'Bennett' && c.name === 'activeInArea')
      )
    ).toBe(true)
  })
})


test('both main and teammate replace artifacts through the shared library without replacing their other slots',async()=>{
 const {api,arts,read}=await sharedTeamFixture()
 vi.mocked(api.applyBuildToCharacter).mockImplementation(async(key,ids)=>{
  const state=read()
  state.artifacts=state.artifacts.map(a=>Object.values(ids).includes(a.id)?{...a,location:charKeyToLocCharKey(key)}:a.location===charKeyToLocCharKey(key)&&ids[a.slotKey]&&ids[a.slotKey]!==a.id?{...a,location:''}:a)
  return {snapshot:{} as never,state:{...state}}
 })
 render(<App/>);fireEvent.click(await screen.findByText('配装优化'))
 await waitFor(()=>expect(screen.getAllByRole('button',{name:/查看圣遗物/})).toHaveLength(2))
 expect(screen.getByText('调整角色配置')).toBeInTheDocument()
 fireEvent.click(screen.getAllByRole('button',{name:/查看圣遗物/})[1]!)
 fireEvent.click(screen.getByRole('button',{name:'更换生之花'}))
 fireEvent.click(screen.getByRole('button',{name:new RegExp(`装备 .*${sampleCachedArtifact.id}`)}))
 await waitFor(()=>expect(api.applyBuildToCharacter).toHaveBeenCalledTimes(1))
 const [owner,ids,weapon,slotId]=vi.mocked(api.applyBuildToCharacter).mock.calls[0]!
 expect(owner).toBe('Noelle');expect(ids.flower).toBe(sampleCachedArtifact.id);expect(weapon).toBeUndefined();expect(slotId).toBe('default')
 for(const a of arts.filter(a=>a.slotKey!=='flower'))expect(ids[a.slotKey]).toBe(a.id)
 await waitFor(()=>expect(screen.getByRole('button',{name:'关闭圣遗物详情'})).toBeEnabled())
 fireEvent.click(screen.getByRole('button',{name:'关闭圣遗物详情'}))
 fireEvent.click(screen.getAllByRole('button',{name:/查看圣遗物/})[0]!)
 fireEvent.click(screen.getByRole('button',{name:'更换生之花'}))
 fireEvent.click(screen.getByRole('button',{name:/装备 .*shared_flower/}))
 await waitFor(()=>expect(api.applyBuildToCharacter).toHaveBeenCalledTimes(2))
 expect(vi.mocked(api.applyBuildToCharacter).mock.calls[1]![0]).toBe('RaidenShogun')
 expect(vi.mocked(api.applyBuildToCharacter).mock.calls[1]![1].flower).toBe('shared_flower')
 expect(read().artifacts.find(a=>a.id==='shared_flower')!.location).toBe('RaidenShogun')
})


test('optimizer preserves library 80/90 weapons, edits both boundary states, saves them and clamps low/high rarity switches',async()=>{
 const {api,read}=await sharedTeamFixture()
 for(const t of read().teams)t.rosterSlots![0]!.weaponLevel=80
 read().weapons=[
  {id:'boundary_main',key:'TheCatch',level:80,ascension:6,refinement:5,location:'RaidenShogun',lock:false},
  {id:'boundary_support',key:'Whiteblind',level:80,ascension:6,refinement:1,location:'Noelle',lock:false},
 ] as any
 render(<App/>);fireEvent.click(await screen.findByText('配装优化'))
 await waitFor(()=>expect(vi.mocked(api.evaluateLiveTeam).mock.calls.some(([r])=>r.weapon.level===80&&r.weapon.ascension===6&&r.teammates?.some(m=>m.character.key==='Noelle'&&m.weapon.ascension===6))).toBe(true))
 expect(screen.getByTitle('武器等级')).toHaveValue('80:6')
 fireEvent.change(screen.getByTitle('武器等级'),{target:{value:'80:5'}})
 await waitFor(()=>expect(vi.mocked(api.evaluateLiveTeam).mock.calls.at(-1)?.[0].weapon.ascension).toBe(5))
 fireEvent.change(screen.getByTitle('武器等级'),{target:{value:'80:6'}})
 await waitFor(()=>expect(read().teams.some(t=>t.rosterSlots?.[0]?.weaponAscension===6)).toBe(true))
 const choose=async(current:string,next:string)=>{
  fireEvent.click(screen.getByText(current))
  fireEvent.change(screen.getByPlaceholderText(/输入武器名称搜索/),{target:{value:next}})
  fireEvent.click(screen.getByText(next))
  const confirm=screen.queryByText('确认武器与被动');if(confirm)fireEvent.click(confirm)
 }
 await choose('「渔获」',getGameNames().weapons.BeginnersProtector.chs)
 await waitFor(()=>expect(screen.getByTitle('武器等级')).toHaveValue('70:4'))
 await waitFor(()=>expect(vi.mocked(api.evaluateLiveTeam).mock.calls.at(-1)?.[0].weapon).toMatchObject({key:'BeginnersProtector',level:70,ascension:4}))
 expect(within(screen.getByTitle('武器等级')).queryByRole('option',{name:'Lv.80/90'})).not.toBeInTheDocument()
 await choose(getGameNames().weapons.BeginnersProtector.chs,getGameNames().weapons.EngulfingLightning.chs)
 await waitFor(()=>expect(screen.getByTitle('武器等级')).toHaveValue('90:6'))
 await waitFor(()=>expect(vi.mocked(api.evaluateLiveTeam).mock.calls.at(-1)?.[0].weapon).toMatchObject({key:'EngulfingLightning',level:90,ascension:6}))
})


test('manual artifact entry uses player-facing slot names and preserves the goblet selection',async()=>{
 render(<App/>);fireEvent.click(await screen.findByText('圣遗物库'));fireEvent.click(screen.getByText('手动录入'))
 for(const name of ['花','羽','沙','杯','头'])expect(screen.getByText(name,{exact:true})).toBeInTheDocument()
 for(const name of ['生','死','时','空','理'])expect(screen.queryByText(name,{exact:true})).not.toBeInTheDocument()
 fireEvent.click(screen.getByText('杯',{exact:true}))
 expect(screen.getByText('杯',{exact:true}).closest('button')).toHaveClass('amg-selected-chip')
})

test('merge requests are single-flight and a newer pending preview survives an older reply',async()=>{
 const api=window.giao,overview=await api.getCurrentState();let finish!:(r:any)=>void
 vi.mocked(api.applyDiffMerge).mockImplementation(()=>new Promise(r=>{finish=r}))
 const first={sourceSlotId:'default',items:[]} as any,second={sourceSlotId:'default',items:[]} as any
 useAppStore.setState({activeSlotId:'default',pendingDiff:first})
 const pending=useAppStore.getState().commitPendingDiff({})
 expect(useAppStore.getState().mergingDiff).toBe(true)
 await useAppStore.getState().commitPendingDiff({})
 expect(api.applyDiffMerge).toHaveBeenCalledTimes(1)
 useAppStore.setState({pendingDiff:second})
 finish({state:overview,result:{added:1,upgraded:0,stateChanged:0,deleted:0,skipped:0}});await pending
 expect(useAppStore.getState().pendingDiff).toBe(second)
 expect(useAppStore.getState().mergingDiff).toBe(false)
})

test('merge failure shows a readable error, retains manual corrections/bindings, then a retry submits them',async()=>{
 const api=window.giao,overview=await api.getCurrentState()
 render(<App/>);fireEvent.click(await screen.findByText('扫描与合并'))
 const incoming={...sampleCachedArtifact,level:0},candidate={existingId:'old',existing:sampleCachedArtifact}
 act(()=>useAppStore.getState().setPendingDiff({totalExisting:1,totalIncoming:1,addedCount:1,upgradedCount:0,stateChangedCount:0,missingCount:0,unchangedCount:0,sourceSlotId:'default',items:[{diffId:'new',kind:'added',incoming,ambiguousUpgrade:true,upgradeCandidates:[candidate]}]} as any))
 fireEvent.click(screen.getByText('微调'))
 fireEvent.change(screen.getByDisplayValue('0'),{target:{value:'4'}})
 const binding=screen.getByDisplayValue('作为新圣遗物入库（不覆盖旧件）');fireEvent.change(binding,{target:{value:'old'}})
 let fail!:(e:Error)=>void
 vi.mocked(api.applyDiffMerge).mockImplementation(()=>new Promise((_,reject)=>{fail=reject}))
 const merge=screen.getAllByRole('button',{name:'自动备份快照并一键合并入库'})
 fireEvent.click(merge[0]!)
 for(const button of screen.getAllByRole('button',{name:'正在合并…'}))expect(button).toBeDisabled()
 await act(async()=>fail(new Error("Error invoking remote method 'good:applyDiff': Error: disk full")))
 expect(await screen.findByText('disk full')).toBeInTheDocument()
 expect(screen.getByDisplayValue('4')).toBeInTheDocument();expect(binding).toHaveValue('old')
 vi.mocked(api.applyDiffMerge).mockResolvedValue({state:overview,result:{added:0,upgraded:1,stateChanged:0,deleted:0,skipped:0},snapshot:{} } as any)
 fireEvent.click(screen.getAllByRole('button',{name:'自动备份快照并一键合并入库'})[0]!)
 await waitFor(()=>expect(useAppStore.getState().pendingDiff).toBeNull())
 expect(vi.mocked(api.applyDiffMerge).mock.calls.at(-1)?.[1]).toMatchObject({overridesByDiffId:{new:{level:4}},upgradeBindingsByDiffId:{new:'old'}})
})

describe('086 damaged inventory file', () => {
  const DAMAGED_FILE = String.raw`C:\data\databases\default.json`
  const snapshot = { id: 'snap_good', slotId: 'default', reason: 'manual', createdAt: '2026-12-01T08:00:00.000Z', sizeBytes: 2048, artifactCount: 1, characterCount: 1, weaponCount: 0 }
  async function damagedApi(kind: 'corrupt' | 'missing') {
    const api = window.giao, healthy = await api.getCurrentState()
    const damaged: SlotOverviewPayload = {
      ...healthy, artifacts: [], characters: [], weapons: [], snapshots: [snapshot],
      slotDamage: { kind, filePath: DAMAGED_FILE, message: 'Unexpected end of JSON input' },
    }
    vi.mocked(api.getCurrentState).mockResolvedValue(damaged)
    return { api, healthy, damaged }
  }

  test('a corrupt file shows the banner and recovery card instead of an empty dashboard', async () => {
    await damagedApi('corrupt')
    render(<App />)
    expect(await screen.findByText(/当前存档的库存文件无法读取（已损坏）/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /当前存档的库存文件无法读取/ })).toBeInTheDocument()
    expect(screen.getByText('文件已损坏')).toBeInTheDocument()
    expect(screen.getByText(DAMAGED_FILE)).toBeInTheDocument()
    expect(screen.queryByText('当前存档还没有圣遗物')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '在文件夹中显示' }))
    expect(window.giao.showSlotFile).toHaveBeenCalled()
    // Every inventory page shows the card; none of them mounts.
    for (const nav of ['圣遗物库', '配装优化', '扫描与合并']) {
      fireEvent.click(screen.getAllByText(nav)[0]!)
      expect(await screen.findByRole('heading', { name: /当前存档的库存文件无法读取/ })).toBeInTheDocument()
    }
  })

  test('restoring the latest snapshot takes two clicks and brings the normal app back', async () => {
    const { api, healthy } = await damagedApi('corrupt')
    vi.mocked(api.restoreSnapshot).mockResolvedValue({ safetySnapshot: null, state: healthy, preservedDamagedFile: `${DAMAGED_FILE}.corrupt-2026-12-05.bak` })
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: '恢复此快照' }))
    expect(api.restoreSnapshot).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '确认回滚' }))
    await waitFor(() => expect(api.restoreSnapshot).toHaveBeenCalledWith('snap_good'))
    await waitFor(() => expect(screen.queryByText(/当前存档的库存文件无法读取/)).not.toBeInTheDocument())
    expect(screen.getByText('绝缘之旗印')).toBeInTheDocument()
    expect(useAppStore.getState().toasts.at(-1)?.text).toBe('已从快照恢复（1 件圣遗物）；损坏文件已另存为 default.json.corrupt-2026-12-05.bak')
  })

  test('a missing file is labelled as missing, snapshots stay listed and creating one is paused', async () => {
    await damagedApi('missing')
    render(<App />)
    expect(await screen.findByText('文件缺失')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '查看全部快照' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('从下面的快照时间轴选一张回滚即可恢复')
    expect(screen.getAllByText('manual').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByRole('button', { name: '创建快照' })).toBeDisabled()
  })

  test('switching to a healthy slot leaves recovery mode', async () => {
    const { api, healthy } = await damagedApi('corrupt')
    render(<App />)
    await screen.findByText('文件已损坏')
    await act(async () => { await useAppStore.getState().switchSlot('default') })
    expect(api.switchSlot).toHaveBeenCalled()
    expect(useAppStore.getState().slotDamage).toBeNull()
    expect(screen.queryByText('文件已损坏')).not.toBeInTheDocument()
    expect(healthy.slotDamage).toBeUndefined()
  })
})
