import React from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { getGameNames, type ExtremePanelRequest, type ExtremePanelResponse, type ExtremePanelProgress } from '@giao/go-bridge'
import fixture from '../../../../packages/go-bridge/src/__tests__/fixtures/durin-go-dark-pyro-cup.json'
import { MainStatCompareModal } from '../components/optimizer/MainStatCompareModal'

afterEach(() => { cleanup(); vi.useRealTimers() })
function setup(mode: 'avg' | 'crit' | 'nonCrit' = 'avg') {
  const live = { ...fixture, critMode: mode }
  const request = { live, optimization: { ...live, allArtifacts: [] }, setScope: 'equipped' } as unknown as ExtremePanelRequest
  const response = { originalValue: 1000, value: 1500, stats: { hp: 20000, atk: 2400, def: 800, eleMas: 200, enerRech_: 1.2, critRate_: 0.8, critDMG_: 2 }, artifacts: [], candidates: 1000, patterns: 1, elapsedMs: 200 } as unknown as ExtremePanelResponse
  const simulate = vi.fn().mockResolvedValue(response), cancel = vi.fn().mockResolvedValue(undefined), unsubscribe = vi.fn()
  let publish: (p: ExtremePanelProgress) => void = () => {}
  Object.defineProperty(window, 'giao', { configurable: true, value: { simulateExtremePanel: simulate, cancelExtremePanel: cancel, onExtremePanelProgress: vi.fn((cb: (p: ExtremePanelProgress) => void) => { publish = cb; return unsubscribe }), onMainStatProgress: vi.fn().mockReturnValue(vi.fn()), cancelMainStatComparison: vi.fn().mockResolvedValue(undefined) } })
  const view = render(<MainStatCompareModal open base={fixture as never} extremeBase={request} gameNames={getGameNames()} locale="chs" onClose={vi.fn()} />)
  return { ...view, request, response, simulate, cancel, unsubscribe, publish: (p: ExtremePanelProgress) => publish(p) }
}

test('main-stat comparison remains the default; extreme tab submits selected scope and renders average damage', async () => {
  const { simulate, request } = setup()
  expect(screen.getByText('开始主词条对比')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '极限面板' }))
  expect(screen.queryByText('开始主词条对比')).toBeNull()
  fireEvent.change(screen.getByLabelText('极限面板套装范围'), { target: { value: 'filters' } })
  fireEvent.click(screen.getByText('开始极限模拟'))
  await screen.findByText('1,500')
  expect(simulate).toHaveBeenCalledWith({ ...request, setScope: 'filters' })
  expect(screen.getByText('+50.0%')).toBeInTheDocument()
  expect(screen.getByText('66.7%')).toBeInTheDocument()
  expect(screen.queryByText('一键应用此配装')).toBeNull()
})

test('scope names explain sets versus stats and critical mode remains critical in requests and results', async () => {
  const { simulate, request } = setup('crit')
  fireEvent.click(screen.getByRole('button', { name: '极限面板' }))
  expect(screen.getByRole('option', { name: '固定当前套装组合' })).toBeInTheDocument()
  expect(screen.getByRole('option', { name: '按筛选条件选择套装' })).toBeInTheDocument()
  expect(screen.getByText('固定打开对比时这套配装的套装组合，重新搜索极限主、副词条。')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('极限面板套装范围'), { target: { value: 'filters' } })
  expect(screen.getByText('在「筛选与求解结果」允许的套装范围内搜索极限配装。')).toBeInTheDocument()
  fireEvent.click(screen.getByText('开始极限模拟'))
  await screen.findByText('1,500')
  expect(simulate).toHaveBeenCalledWith({ ...request, setScope: 'filters' })
  expect(screen.getByText('当前暴击伤害')).toBeInTheDocument()
  expect(screen.getByText('极限暴击伤害')).toBeInTheDocument()
  expect(screen.queryByText('极限期望伤害')).toBeNull()
})

test('stop ignores a late result and switching tabs releases the progress subscription', async () => {
  const { simulate, cancel, unsubscribe, response } = setup()
  let resolve!: (r: ExtremePanelResponse) => void
  simulate.mockImplementation(() => new Promise(r => { resolve = r }))
  fireEvent.click(screen.getByRole('button', { name: '极限面板' }))
  fireEvent.click(screen.getByText('开始极限模拟'))
  expect(screen.getByText('开始极限模拟')).toBeDisabled()
  fireEvent.click(screen.getByText('停止'))
  await waitFor(() => expect(cancel).toHaveBeenCalledTimes(1))
  resolve(response)
  await waitFor(() => expect(screen.getByText('开始极限模拟')).toBeEnabled())
  expect(screen.queryByText('1,500')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '主词条对比' }))
  expect(unsubscribe).toHaveBeenCalledTimes(1)
  expect(screen.getByText('开始主词条对比')).toBeInTheDocument()
})

test('elapsed time advances during a quiet preparation phase and real search counters stay visible', () => {
  vi.useFakeTimers()
  const { simulate, publish } = setup()
  simulate.mockImplementation(() => new Promise(() => {}))
  fireEvent.click(screen.getByRole('button', { name: '极限面板' }))
  fireEvent.click(screen.getByText('开始极限模拟'))
  act(() => publish({ phase: 'prune', done: 0, total: 1, candidates: 22000 }))
  expect(screen.getByText('准备与剪枝')).toBeInTheDocument()
  const bar = screen.getByRole('progressbar', { name: '极限模拟进度' })
  const prunePct = Number(bar.getAttribute('aria-valuenow'))
  expect(prunePct).toBeGreaterThan(0)
  expect(prunePct).toBeLessThan(100)
  act(() => { vi.advanceTimersByTime(1500) })
  expect(screen.getByText(/已用时.*1.5 s/)).toBeInTheDocument()
  act(() => publish({ phase: 'search', done: 0, total: 1, candidates: 22000, computed: 12000, skipped: 40000, remaining: 20000, searchTotal: 72000, bestValue: 3000 }))
  expect(screen.getByText('精确搜索')).toBeInTheDocument()
  expect(Number(bar.getAttribute('aria-valuenow'))).toBeGreaterThan(prunePct)
  expect(screen.getByText(/已计算.*1.2万/)).toBeInTheDocument()
  expect(screen.getByText(/已剪枝.*4万/)).toBeInTheDocument()
  expect(screen.getByText(/搜索中当前最好.*3,000/)).toBeInTheDocument()
  fireEvent.click(screen.getByText('停止'))
})

test('completed extreme panel shows 100% progress summary and concise +0/+4 substat roll badges', async () => {
  const { simulate, response } = setup()
  simulate.mockResolvedValue({
    ...response,
    computed: 15000,
    skipped: 60000,
    artifacts: [{
      id: 'extreme:flower:hp:0',
      setKey: 'LongNightsOath',
      slotKey: 'flower',
      rarity: 5,
      level: 20,
      mainStatKey: 'hp',
      mainStatVal: 4780,
      location: '',
      lock: false,
      unactivatedSubstats: [],
      substats: [
        { key: 'hp_', value: 5.8, accurateValue: 5.8, rolls: [5.8], efficiency: 1 },
        { key: 'critRate_', value: 19.4, accurateValue: 19.4, rolls: [3.89, 3.89, 3.89, 3.89, 3.89], efficiency: 1 },
      ],
    }],
  } as unknown as ExtremePanelResponse)
  fireEvent.click(screen.getByRole('button', { name: '极限面板' }))
  fireEvent.click(screen.getByText('开始极限模拟'))
  await screen.findByText(/极限模拟完成/)
  expect(screen.getByRole('progressbar', { name: '极限模拟进度' })).toHaveAttribute('aria-valuenow', '100')
  expect(screen.getByText('+0')).toBeInTheDocument()
  expect(screen.getByText('+4')).toBeInTheDocument()
  expect(screen.queryByText(/初始1份＋强化/)).toBeNull()
})
