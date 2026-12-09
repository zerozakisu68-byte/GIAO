import fs from 'node:fs'
import path from 'node:path'
import React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { ArtifactRollPips } from '../components/common/ArtifactRollPips'
import { PrecisionSelect } from '../components/common/PrecisionSelect'
import { RollingNumber } from '../components/common/RollingNumber'
import { SlidingSegment } from '../components/common/SlidingSegment'
import { SpotlightSurface } from '../components/common/SpotlightSurface'
import { DashboardPage } from '../pages/DashboardPage'
import { useAppStore } from '../stores/appStore'
import { elementDotStyle, elementWashStyle, getElementRgb } from '../utils/elementAccent'

const initialStoreState = useAppStore.getState()

afterEach(() => {
  cleanup()
  useAppStore.setState(initialStoreState, true)
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('AMG Pro design system primitives and CSS contract', () => {
  test('RollingNumber stays static on initial mount, triggers direction on value change, and settles after 200ms', () => {
    vi.useFakeTimers()

    const { rerender } = render(<RollingNumber value={10000} />)
    const initialEl = screen.getByText('10,000')
    expect(initialEl).not.toHaveAttribute('data-rolling')

    rerender(<RollingNumber value={15420} />)
    const upEl = screen.getByText('15,420')
    expect(upEl).toHaveAttribute('data-rolling', 'up')

    act(() => {
      vi.advanceTimersByTime(210)
    })
    expect(upEl).not.toHaveAttribute('data-rolling')

    rerender(<RollingNumber value={12800} />)
    const downEl = screen.getByText('12,800')
    expect(downEl).toHaveAttribute('data-rolling', 'down')

    rerender(<RollingNumber value={null} fallback="—" />)
    expect(screen.getByText('—')).toBeInTheDocument()
  })

  test('SpotlightSurface tracks mouse pointer coordinates via CSS variables and ignores non-mouse pointers', () => {
    const { container } = render(
      <SpotlightSurface tone="silver" data-testid="kpi-spotlight">
        <span>KPI</span>
      </SpotlightSurface>
    )
    const surface = container.querySelector('[data-testid="kpi-spotlight"]') as HTMLElement
    expect(surface).toHaveClass('giao-spotlight')
    expect(surface).toHaveAttribute('data-spotlight-tone', 'silver')

    vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({
      x: 100,
      y: 50,
      left: 100,
      top: 50,
      right: 300,
      bottom: 150,
      width: 200,
      height: 100,
      toJSON: () => ({}),
    })

    const dispatchPointer = (pointerType: string, clientX: number, clientY: number) => {
      const ev = new MouseEvent('pointermove', { bubbles: true, clientX, clientY })
      Object.defineProperty(ev, 'pointerType', { configurable: true, value: pointerType })
      fireEvent(surface, ev)
    }

    dispatchPointer('touch', 150, 90)
    expect(surface.style.getPropertyValue('--mx')).toBe('')

    dispatchPointer('mouse', 164, 92)
    expect(surface.style.getPropertyValue('--mx')).toBe('64px')
    expect(surface.style.getPropertyValue('--my')).toBe('42px')
  })

  test('SlidingSegment preserves native button role under role="group", handles clicks, and measures thumb geometry', () => {
    const onChange = vi.fn()
    const items = [
      { id: 'cards', label: '卡片' },
      { id: 'table', label: '表格' },
      { id: 'locked', label: '锁定', disabled: true },
    ] as const

    const { rerender } = render(
      <SlidingSegment
        role="group"
        ariaLabel="视图模式"
        tone="chrome"
        items={items}
        value="cards"
        onChange={onChange}
      />
    )

    const cardsBtn = screen.getByRole('button', { name: '卡片' })
    const tableBtn = screen.getByRole('button', { name: '表格' })
    const lockedBtn = screen.getByRole('button', { name: '锁定' })

    expect(cardsBtn).toHaveAttribute('aria-pressed', 'true')
    expect(tableBtn).toHaveAttribute('aria-pressed', 'false')

    Object.defineProperty(tableBtn, 'offsetWidth', { configurable: true, value: 84 })
    Object.defineProperty(tableBtn, 'offsetLeft', { configurable: true, value: 92 })

    fireEvent.click(lockedBtn)
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.click(tableBtn)
    expect(onChange).toHaveBeenCalledWith('table')

    rerender(
      <SlidingSegment
        role="group"
        ariaLabel="视图模式"
        tone="chrome"
        items={items}
        value="table"
        onChange={onChange}
      />
    )

    expect(tableBtn).toHaveAttribute('aria-pressed', 'true')
    const thumb = document.querySelector('.giao-sliding-thumb') as HTMLElement
    expect(thumb.style.width).toBe('84px')
    expect(thumb.style.transform).toBe('translate3d(92px, 0, 0)')
  })

  test('SlidingSegment exposes ARIA tab semantics when role="tablist"', () => {
    render(
      <SlidingSegment
        role="tablist"
        ariaLabel="模式"
        tone="teal"
        items={[
          { id: 'a', label: '模式 A' },
          { id: 'b', label: '模式 B' },
        ]}
        value="b"
        onChange={vi.fn()}
      />
    )

    expect(screen.getByRole('tablist', { name: '模式' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: '模式 B' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: '模式 A' })).toHaveAttribute('aria-selected', 'false')
  })

  test('index.css enforces AMG dark tokens, typography floor, reduced-motion, reduced-transparency, and 1000px table collapse', () => {
    const css = fs.readFileSync(path.resolve(__dirname, '..', 'index.css'), 'utf8')

    expect(css).toContain('color-scheme: dark;')
    expect(css).toContain('--giao-canvas: #07090b;')
    expect(css).toContain('--giao-primary: #00d2be;')
    expect(css).toContain('--giao-silver: #d4dce6;')
    expect(css).toContain('accent-color: var(--giao-primary);')
    expect(css).toContain('--giao-accent: #64cfd9;')
    expect(css).toContain('--giao-positive: #3ddc97;')
    expect(css).toContain('--giao-warning: #ff9f0a;')
    expect(css).toContain('--giao-negative: #ff453a;')

    expect(css).toContain('header.giao-chrome-topbar::after')
    expect(css).toContain('.font-light,\n.font-thin,\n.font-extralight {\n  font-weight: 400 !important;')
    expect(css).toContain('@media (prefers-reduced-transparency: reduce)')
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
    expect(css).toContain('@media (max-width: 1000px)')
    expect(css).toContain('.giao-artifacts-table th:nth-child(10)')
    expect(css).toContain('caret-color: var(--giao-primary);')
    expect(css).toContain('.studio-inspector-strip')
    expect(css).toContain('.studio-element-wash')
    expect(css).toContain('@property --mx')
    expect(css).toContain('inherits: false;')
  })

  test('PrecisionSelect renders a native select element, forwards ARIA labels/titles, and handles change events', () => {
    const onChange = vi.fn()
    render(
      <PrecisionSelect
        variant="cell"
        prefix="E"
        accent
        aria-label="战技 E"
        value="9"
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="8">8</option>
        <option value="9">9</option>
        <option value="10">10</option>
      </PrecisionSelect>
    )

    const select = screen.getByLabelText('战技 E') as HTMLSelectElement
    expect(select.tagName).toBe('SELECT')
    expect(select.value).toBe('9')
    expect(select.parentElement).toHaveAttribute('data-precision-select', 'cell')
    expect(select.parentElement).toHaveAttribute('data-accent', 'true')

    fireEvent.change(select, { target: { value: '10' } })
    expect(onChange).toHaveBeenCalledWith('10')
  })

  test('ArtifactRollPips renders calibrated 6-slot micro-bars with useful vs muted tones', () => {
    const { container, rerender } = render(<ArtifactRollPips rolls={4} useful />)
    const meter = container.querySelector('[data-roll-pips="4"]') as HTMLElement
    expect(meter).toHaveAttribute('data-useful', 'true')
    expect(meter).toHaveTextContent('4')
    expect(meter.querySelectorAll('.bg-giao-primary')).toHaveLength(4)

    rerender(<ArtifactRollPips rolls={2} useful={false} />)
    const muted = container.querySelector('[data-roll-pips="2"]') as HTMLElement
    expect(muted).toHaveAttribute('data-useful', 'false')
    expect(muted.querySelectorAll('.bg-giao-primary')).toHaveLength(0)

    rerender(<ArtifactRollPips rolls={0} />)
    expect(container.firstChild).toBeNull()
  })

  test('elementAccent produces metallic CSS custom properties and indicator dot styles', () => {
    expect(getElementRgb('pyro')).toMatch(/^\d+ \d+ \d+$/)
    expect(elementWashStyle('hydro')).toEqual({ '--el-rgb': getElementRgb('hydro') })
    expect(elementDotStyle('electro').backgroundColor).toContain(getElementRgb('electro'))
  })

  test('DashboardPage 5-star CV quality buckets exclude 4-star artifacts and omit redundant summary labels', () => {
    const mkSub = (key: 'critRate_' | 'critDMG_' | 'atk_', value: number) => ({
      key,
      value,
      rolls: [],
      efficiency: 0,
      accurateValue: value,
    })
    useAppStore.setState({
      locale: 'chs',
      artifacts: [
        {
          id: 'five-52',
          setKey: 'CrimsonWitchOfFlames',
          slotKey: 'flower',
          mainStatKey: 'hp',
          mainStatVal: 4780,
          rarity: 5,
          level: 20,
          location: '',
          lock: true,
          astralMark: false,
          substats: [mkSub('critRate_', 14.0), mkSub('critDMG_', 24.0)],
          unactivatedSubstats: [],
        },
        {
          id: 'five-low',
          setKey: 'NoblesseOblige',
          slotKey: 'sands',
          mainStatKey: 'enerRech_',
          mainStatVal: 51.8,
          rarity: 5,
          level: 20,
          location: '',
          lock: false,
          astralMark: false,
          substats: [mkSub('critRate_', 3.5), mkSub('atk_', 5.8)],
          unactivatedSubstats: [],
        },
        {
          id: 'four-star-ignored',
          setKey: 'Instructor',
          slotKey: 'flower',
          mainStatKey: 'hp',
          mainStatVal: 3571,
          rarity: 4,
          level: 16,
          location: '',
          lock: false,
          astralMark: false,
          substats: [mkSub('critRate_', 3.1)],
          unactivatedSubstats: [],
        },
      ] as any,
    })

    render(<DashboardPage />)

    expect(screen.queryByText(/神装/)).toBeNull()
    expect(screen.queryByText(/极品/)).toBeNull()
    expect(screen.getByTitle('CV ≥ 50: 1')).toBeInTheDocument()
    expect(screen.getByTitle('CV < 20: 1')).toBeInTheDocument()
    expect(screen.getByText(/仅统计 5★ 共 2 件/)).toBeInTheDocument()
  })

  test('DashboardPage calculates Condensed Resin at 60 Original Resin per piece with 60-step ticks', () => {
    window.localStorage.removeItem('giao:resin-tracker-v1')
    useAppStore.setState({
      locale: 'chs',
      artifacts: [],
      characters: [],
      weapons: [],
    })

    render(<DashboardPage />)

    // Default initial resin is 120 -> floor(120 / 60) = 2
    expect(screen.getByText('浓缩可用 2 个')).toBeInTheDocument()
    expect(screen.getByText('60')).toBeInTheDocument()
    expect(screen.getByText('180')).toBeInTheDocument()
    expect(screen.getByText('200')).toBeInTheDocument()
    expect(screen.queryByText('40')).toBeNull()
    expect(screen.queryByText('160')).toBeNull()

    const slider = screen.getByRole('slider')
    fireEvent.change(slider, { target: { value: '59' } })
    expect(screen.getByText('浓缩可用 0 个')).toBeInTheDocument()

    fireEvent.change(slider, { target: { value: '180' } })
    expect(screen.getByText('浓缩可用 3 个')).toBeInTheDocument()

    fireEvent.change(slider, { target: { value: '200' } })
    expect(screen.getByText('浓缩可用 3 个')).toBeInTheDocument()
  })
})
