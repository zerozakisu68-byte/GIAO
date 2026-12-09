import React, { useRef, useState } from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { getGameNames, type ICachedArtifact } from '@giao/go-bridge'
import { AppShell } from '../layouts/AppShell'
import { ArtifactsPage } from '../pages/ArtifactsPage'
import { RosterPage } from '../pages/RosterPage'
import { DatabasesPage } from '../pages/DatabasesPage'
import { LiveStatsPanel } from '../components/optimizer/LiveStatsPanel'
import { ResultBuildArtifactCard } from '../components/optimizer/ResultBuildArtifactCard'
import { AnchoredPopover } from '../components/common/AnchoredPopover'
import { useAppStore } from '../stores/appStore'

const initialState = useAppStore.getState()

function sampleArt(id = 'a1', slotKey: ICachedArtifact['slotKey'] = 'goblet'): ICachedArtifact {
  return {
    id,
    setKey: 'CrimsonWitchOfFlames',
    slotKey,
    rarity: 5,
    level: 20,
    mainStatKey: slotKey === 'goblet' ? 'pyro_dmg_' : 'hp',
    mainStatVal: slotKey === 'goblet' ? 46.6 : 4780,
    location: 'HuTao',
    lock: false,
    astralMark: false,
    elixirCrafted: false,
    substats: [
      { key: 'critRate_', value: 7.0, rolls: [3.5, 3.5], efficiency: 90, accurateValue: 7.0 },
      { key: 'critDMG_', value: 14.0, rolls: [7.0, 7.0], efficiency: 90, accurateValue: 14.0 },
    ],
    unactivatedSubstats: undefined,
  }
}

const emptyOverview = {
  activeSlotId: 'slot1',
  slots: [
    { id: 'slot1', name: '主力档', artifactCount: 1, characterCount: 1, weaponCount: 1, sizeBytes: 1024, updatedAt: '2026-12-04T00:00:00Z' },
    { id: 'slot2', name: '备份档', artifactCount: 0, characterCount: 0, weaponCount: 0, sizeBytes: 512, updatedAt: '2026-12-03T00:00:00Z' },
  ],
  snapshots: [
    { id: 'snap1', reason: 'manual', createdAt: '2026-12-04T00:00:00Z', artifactCount: 1, characterCount: 1, sizeBytes: 512 },
  ],
  artifacts: [sampleArt()],
  characters: [],
  weapons: [
    { id: 'w1', key: 'StaffOfHoma', level: 90, ascension: 6, refinement: 1, location: 'HuTao', lock: false },
  ],
  teams: [],
  builds: [],
}

beforeEach(() => {
  localStorage.clear()
  ;(window as any).giao = {
    deleteArtifacts: vi.fn().mockResolvedValue(emptyOverview),
    deleteWeapon: vi.fn().mockResolvedValue(emptyOverview),
    deleteSlot: vi.fn().mockResolvedValue(emptyOverview),
    restoreSnapshot: vi.fn().mockResolvedValue({ state: emptyOverview, betaRestored: false }),
    clearBetaData: vi.fn().mockResolvedValue(emptyOverview),
    copyText: vi.fn().mockResolvedValue(true),
    exportGoodFile: vi.fn().mockResolvedValue(true),
  }
  useAppStore.setState({
    ...initialState,
    locale: 'chs',
    gameNames: getGameNames(),
    activeSlotId: 'slot1',
    slots: emptyOverview.slots as any,
    snapshots: emptyOverview.snapshots as any,
    artifacts: emptyOverview.artifacts as any,
    characters: [] as any,
    weapons: emptyOverview.weapons as any,
    teams: [] as any,
    builds: [] as any,
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

test('AppShell removes duplicate quickScan top bar button while preserving scanner sidebar navigation', () => {
  render(
    <AppShell>
      <div>content</div>
    </AppShell>
  )
  expect(screen.queryByText('原生扫描')).toBeNull()
  expect(document.querySelector('[data-nav-item="scanner"]')).not.toBeNull()
})

test('ArtifactsPage batch delete and drawer single delete require inline 2-step confirmation', async () => {
  render(<ArtifactsPage />)

  // Batch delete requires 2 steps
  fireEvent.click(screen.getByText('多选模式'))
  fireEvent.click(screen.getByText('炽烈的炎之魔女'))
  const initialBatchDel = screen.getByRole('button', { name: '批量删除' })
  fireEvent.click(initialBatchDel)
  expect((window as any).giao.deleteArtifacts).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: /确认删除 1 件/ }))
  expect((window as any).giao.deleteArtifacts).toHaveBeenCalledWith(['a1'], 'slot1')

  // Exit select mode and test single delete in drawer
  fireEvent.click(screen.getByText('多选模式'))
  fireEvent.click(screen.getByText('炽烈的炎之魔女'))
  fireEvent.click(screen.getByRole('button', { name: '删除圣遗物' }))
  expect((window as any).giao.deleteArtifacts).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button', { name: '确认删除' }))
  await waitFor(() => expect((window as any).giao.deleteArtifacts).toHaveBeenCalledTimes(2))
})

test('RosterPage weapon delete has accessible label and requires inline confirmation', async () => {
  render(<RosterPage />)
  fireEvent.click(screen.getByRole('button', { name: /武器库/ }))
  fireEvent.click(screen.getByRole('button', { name: '删除武器 护摩之杖' }))
  expect((window as any).giao.deleteWeapon).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '确认删除' }))
  await waitFor(() => expect((window as any).giao.deleteWeapon).toHaveBeenCalledWith('w1', 'slot1'))
})

test('DatabasesPage protects slot delete and snapshot restore without window.confirm; built-in content has no cleanup action', async () => {
  const nativeConfirm = vi.spyOn(window, 'confirm')
  render(<DatabasesPage />)

  // Slot deletion confirmation
  fireEvent.click(screen.getByRole('button', { name: '删除存档 备份档' }))
  expect((window as any).giao.deleteSlot).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '确认删除' }))
  expect((window as any).giao.deleteSlot).toHaveBeenCalledWith('slot2')

  // Snapshot restore confirmation
  fireEvent.click(screen.getByRole('button', { name: '回滚到此快照' }))
  expect((window as any).giao.restoreSnapshot).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '确认回滚' }))
  expect((window as any).giao.restoreSnapshot).toHaveBeenCalledWith('snap1')

  expect(nativeConfirm).not.toHaveBeenCalled()
  // Former Beta content is built in now: no slot action removes it.
  expect(screen.queryByRole('button', { name: /Beta/ })).toBeNull()
})

test('ResultBuildArtifactCard uses concise EN slot heading and LiveStatsPanel renders empty helper text', () => {
  const art = sampleArt('a1', 'goblet')
  render(
    <>
      <ResultBuildArtifactCard artifact={art} charKey="HuTao" gameNames={getGameNames()} locale="en" onClick={vi.fn()} />
      <LiveStatsPanel
        mode="summary"
        locale="chs"
        gameNames={getGameNames()}
        charKey="HuTao"
        mainElement="pyro"
        charLevel={90}
        charAscension={6}
        constellation={0}
        talentAuto={9}
        talentSkill={9}
        talentBurst={9}
        onCharLevelChange={vi.fn()}
        onConstellationChange={vi.fn()}
        onTalentAutoChange={vi.fn()}
        onTalentSkillChange={vi.fn()}
        onTalentBurstChange={vi.fn()}
        weaponKey="StaffOfHoma"
        weaponLevel={90}
        weaponAscension={6}
        refinement={1}
        onWeaponLevelChange={vi.fn()}
        onRefinementChange={vi.fn()}
        onOpenCharPicker={vi.fn()}
        onOpenWeaponPicker={vi.fn()}
        rosterSlots={[{ slotIdx: 0, charKey: 'HuTao' }]}
        onFieldSlot={0}
        onFieldSlotChange={vi.fn()}
        equippedCount={5}
        targetMode="single"
        targetLabel="重击"
        critMode="avg"
        liveSnapshot={null}
        liveLoading={false}
        running={false}
        onRunOptimize={vi.fn()}
        onCancelOptimize={vi.fn()}
        showSubstatPriority={false}
      />
    </>
  )
  expect(screen.getByText('Goblet')).toBeInTheDocument()
  expect(screen.getByText(/暂无实时面板快照/)).toBeInTheDocument()
})

test('AnchoredPopover moves focus inside dialog on open and restores focus on Escape', async () => {
  function Demo() {
    const ref = useRef<HTMLButtonElement>(null)
    const [open, setOpen] = useState(false)
    return (
      <>
        <button ref={ref} type="button" onClick={() => setOpen(true)}>
          打开说明
        </button>
        <AnchoredPopover open={open} anchorRef={ref} onClose={() => setOpen(false)} label="说明弹层">
          <p>说明内容</p>
        </AnchoredPopover>
      </>
    )
  }
  render(<Demo />)
  const trigger = screen.getByRole('button', { name: '打开说明' })
  trigger.focus()
  fireEvent.click(trigger)
  const dialog = screen.getByRole('dialog', { name: '说明弹层' })
  await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true))
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByRole('dialog', { name: '说明弹层' })).toBeNull()
  expect(document.activeElement).toBe(trigger)
})
