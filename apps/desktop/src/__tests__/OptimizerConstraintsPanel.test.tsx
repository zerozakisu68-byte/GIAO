import React from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { getGameNames } from '@giao/go-bridge'
import {
  OptimizerConstraintsPanel,
  type OptimizerConstraintsConfig,
  type OptimizerConstraintsPanelProps,
} from '../components/optimizer/OptimizerConstraintsPanel'

afterEach(() => cleanup())

function makeConfig(overrides: Partial<OptimizerConstraintsConfig> = {}): OptimizerConstraintsConfig {
  return {
    setFilter4: [],
    setFilter2: [],
    allow2pc: true,
    allow4pc: true,
    allowRainbow3: false,
    allowRainbow5: false,
    sandsMains: [],
    gobletMains: [],
    circletMains: [],
    minER: '',
    minCR: '',
    minEM: '',
    customConstraints: [],
    ...overrides,
  }
}

function renderPanel(overrides: Partial<OptimizerConstraintsPanelProps> = {}) {
  const props: OptimizerConstraintsPanelProps = {
    locale: 'chs',
    gameNames: getGameNames(),
    charKey: 'Arlecchino',
    critMode: 'avg',
    config: makeConfig(),
    expanded: true,
    onToggleExpanded: vi.fn(),
    onUpdateConfig: vi.fn(),
    onToggleMainStat: vi.fn(),
    onOpenSetPicker: vi.fn(),
    onOpenSetConditions: vi.fn(),
    onOpenConstraintPicker: vi.fn(),
    artifacts: [],
    artById: new Map(),
    hasValidSetShape: true,
    minLevel: 16,
    minLevelDraft: '16',
    onMinLevelDraftChange: vi.fn(),
    onMinLevelBlur: vi.fn(),
    topN: 5,
    onTopNChange: vi.fn(),
    solverThreads: 'auto',
    onSolverThreadsChange: vi.fn(),
    cpuCount: 8,
    excludeTeammates: true,
    onExcludeTeammatesChange: vi.fn(),
    excludeOthers: false,
    onExcludeOthersChange: vi.fn(),
    excludeLocked: false,
    onExcludeLockedChange: vi.fn(),
    excludeCharKeys: [],
    onExcludeCharKeysChange: vi.fn(),
    excludeCharPickerOpen: false,
    onToggleExcludeCharPicker: vi.fn(),
    equippedRosterCharKeys: [],
    excludeArtifactIds: [],
    onExcludeArtifactIdsChange: vi.fn(),
    excludedListOpen: false,
    onToggleExcludedList: vi.fn(),
    ...overrides,
  }
  const view = render(<OptimizerConstraintsPanel {...props} />)
  return { ...view, props }
}

describe('OptimizerConstraintsPanel', () => {
  test('renders four structured groups and exact expanded main-stat order with full hover names', () => {
    renderPanel()

    expect(screen.getByText('套装与触发')).toBeInTheDocument()
    expect(screen.getByText('主词条')).toBeInTheDocument()
    expect(screen.getByText('属性与额外约束')).toBeInTheDocument()
    expect(screen.getByText('搜索设置')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '调整' })).not.toBeInTheDocument()

    const sandsRow = screen.getByText('时之沙').parentElement!
    expect(within(sandsRow).getAllByRole('button').map((b) => b.textContent?.trim())).toEqual([
      '生',
      '防',
      '攻',
      '精',
      '充',
    ])

    const gobletRow = screen.getByText('空之杯').parentElement!
    expect(within(gobletRow).getAllByRole('button').map((b) => b.textContent?.trim())).toEqual([
      '生',
      '防',
      '攻',
      '精',
      '火',
      '水',
      '雷',
      '冰',
      '风',
      '岩',
      '草',
      '物',
    ])

    const circletRow = screen.getByText('理之冠').parentElement!
    expect(within(circletRow).getAllByRole('button').map((b) => b.textContent?.trim())).toEqual([
      '生',
      '防',
      '攻',
      '精',
      '暴击',
      '爆伤',
      '治',
    ])

    const pyroBtn = within(gobletRow).getByRole('button', { name: '火元素伤害加成' })
    expect(pyroBtn).toHaveAttribute('title', '火元素伤害加成')
    expect(pyroBtn).toHaveAttribute('aria-pressed', 'false')

    const critDmgBtn = within(circletRow).getByRole('button', { name: '暴击伤害' })
    expect(critDmgBtn).toHaveAttribute('title', '暴击伤害')

    const healBtn = within(circletRow).getByRole('button', { name: '治疗加成' })
    expect(healBtn).toHaveAttribute('title', '治疗加成')
  })

  test('distinguishes element identity vs selected state with strengthened tint and checkmark', () => {
    const { props } = renderPanel({
      config: makeConfig({
        gobletMains: ['pyro_dmg_', 'atk_'],
      }),
    })

    const gobletRow = screen.getByText('空之杯').parentElement!
    const pyroSelected = within(gobletRow).getByRole('button', { name: '火元素伤害加成' })
    const hydroIdle = within(gobletRow).getByRole('button', { name: '水元素伤害加成' })
    const atkSelected = within(gobletRow).getByRole('button', { name: '攻击力%' })
    const hpIdle = within(gobletRow).getByRole('button', { name: '生命值%' })

    // Element unselected keeps element text + soft tint, no checkmark
    expect(hydroIdle).toHaveAttribute('aria-pressed', 'false')
    expect(hydroIdle.className).toContain('text-giao-hydro-soft')
    expect(hydroIdle.className).toContain('bg-giao-hydro/8')
    expect(hydroIdle.querySelector('svg')).toBeNull()

    // Element selected strengthens bg + border + adds checkmark
    expect(pyroSelected).toHaveAttribute('aria-pressed', 'true')
    expect(pyroSelected.className).toContain('bg-giao-pyro/22')
    expect(pyroSelected.className).toContain('border-giao-pyro')
    expect(pyroSelected.querySelector('svg')).not.toBeNull()

    // Neutral unselected stays neutral; neutral selected uses the shared teal selection chip + checkmark
    expect(hpIdle).toHaveAttribute('aria-pressed', 'false')
    expect(hpIdle.className).toContain('bg-giao-input')
    expect(hpIdle.querySelector('svg')).toBeNull()

    expect(atkSelected).toHaveAttribute('aria-pressed', 'true')
    expect(atkSelected).toHaveClass('amg-selected-chip')
    expect(atkSelected.querySelector('svg')).not.toBeNull()

    fireEvent.click(hydroIdle)
    expect(props.onToggleMainStat).toHaveBeenCalledWith('gobletMains', 'hydro_dmg_')
  })

  test('leaves stat limits blank by default, displays 未限制, and preserves existing user values', () => {
    const { rerender, props } = renderPanel()

    expect(screen.getByText('未限制')).toBeInTheDocument()
    const erInput = screen.getByLabelText('最低充能 (%)') as HTMLInputElement
    const crInput = screen.getByLabelText('最低暴击 (%)') as HTMLInputElement
    const emInput = screen.getByLabelText('最低精通') as HTMLInputElement
    expect(erInput.value).toBe('')
    expect(crInput.value).toBe('')
    expect(emInput.value).toBe('')
    expect(erInput.placeholder).toBe('未限制')
    expect(crInput.placeholder).toBe('未限制')
    expect(emInput.placeholder).toBe('未限制')

    // Never injects unsolicited defaults; renders user-supplied values verbatim
    rerender(
      <OptimizerConstraintsPanel
        {...props}
        config={makeConfig({
          minER: '135',
          minCR: '75',
        })}
      />
    )
    expect((screen.getByLabelText('最低充能 (%)') as HTMLInputElement).value).toBe('135')
    expect((screen.getByLabelText('最低暴击 (%)') as HTMLInputElement).value).toBe('75')
    expect(screen.getByText('已设 2 项')).toBeInTheDocument()
  })

  test('retains set, trigger, exclusion, custom constraint, topN, and thread controls', () => {
    const { props } = renderPanel()

    fireEvent.click(screen.getByRole('button', { name: /选择圣遗物套装/ }))
    expect(props.onOpenSetPicker).toHaveBeenCalledOnce()

    fireEvent.click(screen.getByRole('button', { name: '套装生效条件' }))
    expect(props.onOpenSetConditions).toHaveBeenCalledOnce()

    fireEvent.click(screen.getByRole('button', { name: /添加自定义约束/ }))
    expect(props.onOpenConstraintPicker).toHaveBeenCalledOnce()

    fireEvent.change(screen.getByLabelText('显示方案数'), { target: { value: '10' } })
    expect(props.onTopNChange).toHaveBeenCalledWith(10)

    fireEvent.change(screen.getByLabelText('线程数'), { target: { value: '4' } })
    expect(props.onSolverThreadsChange).toHaveBeenCalledWith('4')

    fireEvent.click(screen.getByLabelText('排除他人已装备'))
    expect(props.onExcludeOthersChange).toHaveBeenCalledWith(true)

    fireEvent.click(screen.getByRole('button', { name: /排除指定角色圣遗物/ }))
    expect(props.onToggleExcludeCharPicker).toHaveBeenCalledOnce()
  })
})
