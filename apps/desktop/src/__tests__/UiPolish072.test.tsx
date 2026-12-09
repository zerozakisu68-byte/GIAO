import React from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { getGameNames, evaluateArtifactRV, type ExtremePanelProgress, type ExtremePanelRequest, type ExtremePanelResponse, type ICachedArtifact } from '@giao/go-bridge'
import fixture from '../../../../packages/go-bridge/src/__tests__/fixtures/durin-go-dark-pyro-cup.json'
import { BuildGain, ResultBuildSummary } from '../components/optimizer/ResultBuildSummary'
import { ResultBuildArtifactCard } from '../components/optimizer/ResultBuildArtifactCard'
import { CompareToolsMenu } from '../components/optimizer/CompareToolsMenu'
import { ExtremePanelPanel } from '../components/optimizer/ExtremePanelPanel'
import { SolverStatusPanel } from '../components/optimizer/SolverStatusPanel'
import { useAppStore } from '../stores/appStore'

afterEach(() => { cleanup(); vi.useRealTimers(); useAppStore.setState({ toasts: [] }) })

test('rounded zero gains are neutral without negative zero; actual positive and negative gains remain distinct', () => {
  render(<><BuildGain percent={-0.01} label="零值" /><BuildGain percent={1.2} label="提升" /><BuildGain percent={-1.2} label="下降" /></>)
  expect(screen.getByText('0.0%').parentElement).toHaveClass('text-giao-text-secondary')
  expect(screen.queryByText('-0.0%')).toBeNull()
  expect(screen.getByText('+1.2%').parentElement).toHaveClass('text-giao-positive')
  expect(screen.getByText('-1.2%').parentElement).toHaveClass('text-giao-negative')
})

test('result summary distinguishes current-build gain from saved-baseline gain', () => {
  render(<ResultBuildSummary rank={1} value={1200} deltaPercent={20} baselineValue={1000} bestValue={1200} compareValue={1000} locale="chs" />)
  expect(screen.getByText('当前 1,000')).toBeInTheDocument()
  expect(screen.getByText('相比已保存基准')).toBeInTheDocument()
  expect(screen.getByText('+20.0%', { selector: '.result-hero-pct' })).toBeInTheDocument()
  expect(screen.getByText('+20.0%', { selector: '.result-build-gain span' })).toBeInTheDocument()
  expect(screen.getByText('1,200')).toBeInTheDocument()
})

test('artifact card retains slot, level, full substats, owner and lock while keeping the main value separate', () => {
  const raw = { id: 'preview:cup', setKey: 'CrimsonWitchOfFlames', slotKey: 'goblet', rarity: 5, level: 20, mainStatKey: 'pyro_dmg_', location: 'HuTao', lock: true, substats: [{ key: 'critRate_', value: 7.8 }, { key: 'critDMG_', value: 20.2 }, { key: 'eleMas', value: 40 }, { key: 'atk', value: 19 }] } as const
  const rv = evaluateArtifactRV(raw as never)
  const artifact: ICachedArtifact = { ...raw, ...rv, unactivatedSubstats: [], substats: raw.substats.map((s, i) => ({ ...s, rolls: rv.substatBreakdown[i]!.rolls, efficiency: rv.substatBreakdown[i]!.efficiency, accurateValue: s.value })) }, click = vi.fn()
  render(<ResultBuildArtifactCard artifact={artifact} charKey="HuTao" gameNames={getGameNames()} locale="chs" onClick={click} />)
  expect(screen.getByText('空之杯')).toBeInTheDocument(); expect(screen.getByText('+20')).toBeInTheDocument()
  expect(screen.getByText('46.6%')).toHaveClass('shrink-0')
  for (const value of ['+7.8%', '+20.2%', '+40', '+19']) expect(screen.getByText(value)).toBeInTheDocument()
  expect(screen.getByAltText('胡桃')).toBeInTheDocument(); expect(screen.getByLabelText('已锁定')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button')); expect(click).toHaveBeenCalledTimes(1)
})

test('keyboard menus skip disabled actions, support Home/End, restore focus and dismiss other popovers', async () => {
  render(<><CompareToolsMenu label="第一组"><button>工具一</button><button disabled>不可用</button><button>工具二</button></CompareToolsMenu><CompareToolsMenu label="第二组"><button>工具三</button></CompareToolsMenu></>)
  const trigger = screen.getByRole('button', { name: '第一组' })
  fireEvent.keyDown(trigger, { key: 'ArrowDown' })
  await waitFor(() => expect(screen.getByText('工具一')).toHaveFocus())
  fireEvent.keyDown(screen.getByText('工具一'), { key: 'ArrowDown' }); expect(screen.getByText('工具二')).toHaveFocus()
  fireEvent.keyDown(screen.getByText('工具二'), { key: 'Home' }); expect(screen.getByText('工具一')).toHaveFocus()
  fireEvent.keyDown(screen.getByText('工具一'), { key: 'End' }); expect(screen.getByText('工具二')).toHaveFocus()
  fireEvent.keyDown(screen.getByRole('button', { name: '第二组' }), { key: 'ArrowDown' })
  await waitFor(() => expect(screen.getByText('工具三')).toHaveFocus())
  expect(screen.queryByText('工具一')).toBeNull(); expect(screen.getAllByRole('dialog')).toHaveLength(1)
  fireEvent.keyDown(document, { key: 'Escape' }); expect(screen.getByRole('button', { name: '第二组' })).toHaveFocus()
})

test('extreme progress keeps real counters, labels stage estimates, and waits for verification before 100%', async () => {
  let publish!:(p:ExtremePanelProgress)=>void,resolve!:(p:ExtremePanelResponse)=>void
  const cancel = vi.fn().mockResolvedValue(undefined), simulate = vi.fn(() => new Promise<ExtremePanelResponse>(r=>{resolve=r}))
  Object.defineProperty(window, 'giao', { configurable: true, value: { onExtremePanelProgress: (fn:typeof publish)=>{publish=fn;return()=>{}}, simulateExtremePanel: simulate, cancelExtremePanel: cancel } })
  const request = { live: fixture, optimization: { ...fixture, allArtifacts: [] }, setScope: 'equipped' } as unknown as ExtremePanelRequest
  render(<ExtremePanelPanel base={request} gameNames={getGameNames()} locale="chs" />)
  fireEvent.click(screen.getByText('开始极限模拟'))
  expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow')
  act(()=>publish({phase:'verify',done:1,total:1,candidates:12000,bestValue:3456}))
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow','99')
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext','阶段进度，不表示剩余时间')
  expect(screen.getByText('搜索中当前最好 3,456')).toBeInTheDocument()
  fireEvent.click(screen.getByText('停止')); expect(cancel).toHaveBeenCalledTimes(1)
  expect(screen.getByText('已停止，可重新开始模拟。')).toBeInTheDocument()
  await act(async()=>resolve({value:9999} as ExtremePanelResponse))
  expect(screen.queryByText('9,999')).toBeNull()
})

test('ordinary optimization exposes exact counters and actionable cancellation failure', async () => {
  const cancel = vi.fn().mockRejectedValue(new Error('停止请求失败'))
  render(<SolverStatusPanel running progress={{total:100,remaining:20,computed:30,skipped:50}} result={null} locale="chs" onCancel={cancel} />)
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow','80')
  fireEvent.click(screen.getByText('计算详情')); expect(screen.getByText('已计算 30')).toBeInTheDocument()
  fireEvent.click(screen.getByText('停止')); await screen.findByRole('alert')
  expect(screen.getByText('停止')).toBeEnabled(); expect(cancel).toHaveBeenCalledTimes(1)
})

test('inline clipboard feedback can suppress duplicate success toast while other callers retain it', async () => {
  const copy = vi.fn().mockResolvedValue({artifactCount:5,weaponCount:1,teamCount:1})
  Object.defineProperty(window, 'giao', { configurable: true, value: { copyGOODToClipboard: copy } })
  await useAppStore.getState().copyGoodClipboard({ quietSuccess: true })
  expect(useAppStore.getState().toasts).toHaveLength(0)
  await useAppStore.getState().copyGoodClipboard()
  expect(useAppStore.getState().toasts).toHaveLength(1)
  expect(copy).toHaveBeenCalledTimes(2)
})
