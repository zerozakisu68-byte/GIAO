import { ExtremePanelPanel } from './ExtremePanelPanel'
import { CompareSourceBadge, CURRENT_BUILD_SOURCE, compareSourceLabel, type CompareSource } from './CompareSource'
import React, { useEffect, useRef, useState } from 'react'
import { ChevronDown, SlidersHorizontal, X } from 'lucide-react'
import type {
  GameNamesBundle,
  ExtremePanelRequest,
  MainStatCompareRequest,
  MainStatCompareResponse,
  MainStatCompareRow,
  UiLocale,
} from '@giao/go-bridge'
import { useAppStore } from '../../stores/appStore'
import { formatStatValue, getStatName, safeArtifactIcon } from '../../utils/gameDisplay'
import { useEscapeClose } from '../../utils/useEscapeClose'
import { localizeRuntimeError } from '../../i18n/runtimeMessages'

interface Props {
  open: boolean
  base: MainStatCompareRequest | null
  extremeBase?: ExtremePanelRequest | null
  gameNames: GameNamesBundle | null
  locale: UiLocale
  /** Which build the comparison starts from (current gear, or a result #N). */
  source?: CompareSource
  onClose: () => void
}

const SLOT_LABELS: Record<'flower' | 'plume' | 'sands' | 'goblet' | 'circlet', { chs: string; en: string }> = {
  flower: { chs: '花', en: 'Flower' },
  plume: { chs: '羽', en: 'Plume' },
  sands: { chs: '沙', en: 'Sands' },
  goblet: { chs: '杯', en: 'Goblet' },
  circlet: { chs: '头', en: 'Circlet' },
}

export function MainStatCompareModal({ open, base, extremeBase, gameNames, locale, source = CURRENT_BUILD_SOURCE, onClose }: Props) {
  const appVersion = useAppStore((s) => s.appInfo?.appVersion)
  const [result, setResult] = useState<MainStatCompareResponse | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [detail, setDetail] = useState<string | null>(null)
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const generation = useRef(0)
  const running = useRef(false)
  const context = JSON.stringify(base)
  const chs = locale === 'chs'
  const [mode, setMode] = useState<'main' | 'extreme'>('main')
  useEffect(() => { if (!open) setMode('main') }, [open])

  useEffect(() => {
    generation.current++
    if (running.current) void window.giao.cancelMainStatComparison()
    running.current = false
    setBusy(false)
    setError('')
    setResult(null)
    setDetail(null)
    setProgress({ done: 0, total: 0 })
  }, [open, context])

  useEffect(
    () => () => {
      generation.current++
      if (running.current) void window.giao.cancelMainStatComparison()
    },
    []
  )

  useEffect(() => {
    if (open) {
      return window.giao.onMainStatProgress((p) => {
        if (running.current) setProgress(p)
      })
    }
  }, [open])

  const close = () => {
    generation.current++
    if (running.current) void window.giao.cancelMainStatComparison()
    running.current = false
    setBusy(false)
    onClose()
  }

  useEscapeClose(Boolean(open && base), close)

  if (!open || !base) return null

  const run = async () => {
    const seq = ++generation.current
    running.current = true
    setBusy(true)
    setResult(null)
    setError('')
    setDetail(null)
    setProgress({ done: 0, total: 0 })
    try {
      const response = await window.giao.compareMainStats(base)
      if (seq === generation.current) setResult(response)
    } catch (e) {
      if (seq === generation.current) setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (seq === generation.current) {
        running.current = false
        setBusy(false)
      }
    }
  }

  const name = (key: string) => getStatName(gameNames, key, locale)
  const amount = (n: number) => Math.round(n).toLocaleString()
  const pct = (input: number) => {
    const n = Math.abs(input) < 1e-8 ? 0 : input
    return `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`
  }
  const mains = (row: MainStatCompareRow) =>
    (['sands', 'goblet', 'circlet'] as const).map((k) => name(row.mains[k])).join(' / ')
  const gainColor = (row: MainStatCompareRow) =>
    row.value > result!.originalValue + 1e-6
      ? 'text-giao-positive'
      : row.value < result!.originalValue - 1e-6
        ? 'text-giao-negative'
        : 'text-giao-text'

  const renderDetails = (row: MainStatCompareRow) => (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-giao-panel border border-giao-hairline text-xs">
        <div className="flex flex-wrap items-center gap-2 text-giao-accent font-medium">
          <span>{chs ? '总面板配平' : 'Panel adjustment'}</span>
          <span className="giao-num tabular-nums text-giao-text">
            {chs ? '暴击率 ' : 'CR '}
            {pct(row.finalCritAdjustment.critRate_ * 100)}
          </span>
          <span className="text-giao-text-muted">·</span>
          <span className="giao-num tabular-nums text-giao-text">
            {chs ? '暴击伤害 ' : 'CD '}
            {pct(row.finalCritAdjustment.critDMG_ * 100)}
          </span>
        </div>
        <span className="text-xs text-giao-text-muted">
          {chs
            ? '顺序：花 / 羽 / 沙 / 杯 / 头 · 双暴差额单独计入上方总面板'
            : 'Flower / Plume / Sands / Goblet / Circlet · Panel adjustment applied above'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-2.5">
        {row.artifacts.map((a) => {
          const original = base.artifacts.find((x) => x.slotKey === a.slotKey)!
          const origByKey = new Map(original.substats.map((s) => [s.key, s.accurateValue || s.value]))
          const mainChanged = a.mainStatKey !== original.mainStatKey

          return (
            <div
              key={a.slotKey}
              className={`p-3 rounded-xl border bg-giao-card text-xs space-y-2.5 ${
                mainChanged ? 'border-giao-silver/40' : 'border-giao-hairline'
              }`}
            >
              <div className="flex items-center gap-2 pb-2 border-b border-giao-hairline">
                <img
                  src={safeArtifactIcon(a.setKey, a.slotKey)}
                  alt={a.setKey}
                  className="w-7 h-7 rounded-lg bg-giao-input border border-giao-hairline object-contain p-0.5 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-giao-text truncate">
                    {SLOT_LABELS[a.slotKey][locale]} · {name(a.mainStatKey)}
                  </div>
                  {mainChanged && (
                    <div className="text-xs text-giao-positive truncate">
                      {chs ? `原：${name(original.mainStatKey)}` : `Was: ${name(original.mainStatKey)}`}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-xs font-medium text-giao-text-muted">{chs ? '原副词条' : 'Original'}</div>
                <div className="space-y-0.5 text-xs text-giao-text-muted">
                  {original.substats.map((s) => (
                    <div key={s.key} className="flex items-center justify-between gap-2">
                      <span className="truncate">{name(s.key)}</span>
                      <span className="giao-num tabular-nums shrink-0">
                        {formatStatValue(s.key, s.accurateValue || s.value)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1 pt-2 border-t border-giao-hairline">
                <div className="text-xs font-medium text-giao-positive">{chs ? '替换后' : 'Replaced'}</div>
                <div className="space-y-0.5 text-xs">
                  {a.substats.map((s) => {
                    const nextVal = s.accurateValue || s.value
                    const prevVal = origByKey.get(s.key)
                    const changed = prevVal === undefined || Math.abs(nextVal - prevVal) > 1e-4
                    return (
                      <div
                        key={s.key}
                        className={`flex items-center justify-between gap-2 ${
                          changed ? 'text-giao-positive font-medium' : 'text-giao-text-secondary'
                        }`}
                      >
                        <span className="truncate">{name(s.key)}</span>
                        <span className="giao-num tabular-nums shrink-0">
                          {formatStatValue(s.key, nextVal)}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )

  const secondaryBtn =
    'px-2.5 h-8 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-xs font-medium text-giao-text-secondary hover:text-giao-text transition-colors cursor-pointer disabled:opacity-40'

  return (
    <div
      data-testid="main-stat-backdrop"
      className="giao-modal-backdrop fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'extreme' ? (chs ? '极限面板模拟' : 'Extreme panel simulation') : (chs ? '主词条搭配对比' : 'Main stat combinations')}
        className="giao-modal-panel w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden rounded-2xl border border-giao-hairline-strong bg-giao-card text-giao-text shadow-2xl"
      >
        <header className="shrink-0 flex justify-between items-start gap-4 px-5 py-3.5 border-b border-giao-hairline bg-giao-panel">
          <div className="min-w-0">
            <h2 className="text-base font-medium text-giao-text flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-giao-positive shrink-0" />
              <span>{mode === 'extreme' ? (chs ? '极限面板模拟' : 'Extreme panel simulation') : (chs ? '主词条搭配对比' : 'Main stat combinations')}</span>
              <CompareSourceBadge source={source} locale={locale} />
              {appVersion && <span className="text-giao-text-muted giao-num text-xs font-normal">v{appVersion}</span>}
            </h2>
            <p className="text-xs text-giao-text-muted mt-1 leading-relaxed">
              {chs
                ? (mode === 'extreme' ? '在当前优化条件下，搜索合法满档圣遗物的最高目标伤害。' : '同时比较沙、杯、头主词条组合，套装、队伍、武器与 Buff 沿用当前设置。')
                : mode === 'extreme' ? 'Search for the highest target damage with legal max-roll artifacts under your current optimization conditions.' : 'Compare sands, goblet and circlet together, keeping the current team, weapon, buffs and sets.'}
            </p>
          </div>
          <button type="button" className={`${secondaryBtn} inline-flex items-center gap-1 shrink-0`} onClick={close}>
            <X className="w-3.5 h-3.5" />
            <span>{chs ? '关闭' : 'Close'}</span>
          </button>
        </header>

        {extremeBase && <nav aria-label={chs ? '面板模拟模式' : 'Panel simulation mode'} className="shrink-0 flex gap-1 px-5 py-2 border-b border-giao-hairline">
          {(['main', 'extreme'] as const).map(key => <button key={key} type="button" aria-pressed={mode === key} onClick={() => { generation.current++; if (running.current) void window.giao.cancelMainStatComparison(); running.current = false; setBusy(false); setMode(key) }} className={`h-8 px-3 rounded-lg text-xs font-medium cursor-pointer ${mode === key ? 'amg-selected-chip' : 'text-giao-text-secondary hover:bg-giao-card-hover'}`}>{key === 'main' ? (chs ? '主词条对比' : 'Main stats') : (chs ? '极限面板' : 'Extreme panel')}</button>)}
        </nav>}
        {mode === 'extreme' ? <div className="flex-1 overflow-y-auto px-5 py-4"><ExtremePanelPanel base={extremeBase ?? null} locale={locale} gameNames={gameNames} /></div> : (
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Action Toolbar + Collapsible Math Rules */}
          <div className="rounded-xl border border-giao-hairline bg-giao-panel/70 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={busy || base.artifacts.length !== 5}
                  className="px-3.5 h-8 rounded-lg amg-primary-btn text-xs font-medium giao-press cursor-pointer disabled:opacity-40"
                  onClick={() => void run()}
                >
                  {busy ? (chs ? '正在比较…' : 'Comparing…') : chs ? '开始主词条对比' : 'Compare combinations'}
                </button>
                {busy && (
                  <button
                    type="button"
                    className={secondaryBtn}
                    onClick={() => void window.giao.cancelMainStatComparison()}
                  >
                    {chs ? '取消计算' : 'Cancel'}
                  </button>
                )}
                <span role="status" className="text-xs giao-num tabular-nums text-giao-text-muted">
                  {busy && progress.total
                    ? `${progress.done} / ${progress.total}`
                    : result
                      ? `${result.total} ${chs ? '种组合，完成配平' : 'combinations'}${
                          result.skipped ? ` / ${result.skipped} ${chs ? '种无法配平' : 'infeasible'}` : ''
                        }`
                      : ''}
                </span>
              </div>

              <details className="group text-xs ml-auto open:basis-full open:ml-0 open:order-last">
                <summary className="list-none inline-flex items-center gap-1 text-giao-accent hover:text-giao-text cursor-pointer select-none">
                  <span>{chs ? '配平与等效换算说明' : 'Rebalance rules'}</span>
                  <ChevronDown className="w-3.5 h-3.5 transition-transform duration-150 group-open:rotate-180" />
                </summary>
                <div className="mt-2.5 p-3 rounded-lg bg-giao-card border border-giao-hairline space-y-1.5 text-xs leading-relaxed max-w-[76ch]">
                  <p className="text-giao-text-secondary">
                    {chs
                      ? '攻击、精通等普通主词条定向等效互换（精通÷19.8×5.0＝攻击%）。头部冲突词条转入双暴，再恢复原暴击率，每增加 1% 暴击率扣除 2% 暴伤，反之亦然。'
                      : 'Ordinary main stats exchange their conflicting substats directly at average-roll equivalence. Circlet conflicts become CR/CD. Match original CR, exchanging 1% CR for 2% CD.'}
                  </p>
                  <p className="text-giao-accent/90">
                    {chs
                      ? '暴击率直接恢复原值（含 100% 以上部分），差额按 1∶2 调整总面板暴伤，不受单件词条限制。双暴头统一沿用当前类型，当前非双暴头则统一用暴击头。理论比较展示前 10 项，当前组合保持原样。'
                      : 'Restore original uncapped CR directly, adjusting panel CD at 1:2 without per-piece limits. Keep the current crit circlet type, or use CR if the current circlet is noncrit. Theoretical comparison, top 10, unchanged baseline.'}
                  </p>
                </div>
              </details>
            </div>
            <p className="text-xs text-giao-text-muted leading-relaxed">
              {chs
                ? '同词条预算理论比较：保持原有效暴击率（含溢出）并以 1∶2 换算总面板暴伤，展示前 10 组搭配，当前组合保持原样。'
                : 'Theoretical same-budget comparison: restores uncapped CR with 1:2 CD conversion, showing top 10 combinations with the current build unchanged.'}
            </p>
          </div>

          {base.artifacts.length !== 5 && (
            <p className="px-3.5 py-2.5 rounded-xl border border-giao-warning/30 bg-giao-warning/8 text-giao-text-secondary text-xs">
              {chs
                ? '请先配置完整的五件圣遗物，或从优化结果进入此对比。'
                : 'Equip five artifacts, or open this comparison from an optimized build.'}
            </p>
          )}
          {error && (
            <p role="alert" className="px-3.5 py-2.5 rounded-xl border border-giao-negative/35 bg-giao-negative/10 text-giao-negative text-xs">
              {localizeRuntimeError(error, locale)}
            </p>
          )}

          {result && (
            <>
              {/* Current Baseline Summary Bar */}
              <section className="px-4 py-3 rounded-xl border border-giao-hairline bg-giao-panel space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-giao-text-muted">{chs ? `${compareSourceLabel(source, locale)}：` : `${compareSourceLabel(source, locale)}: `}</span>
                      <strong className="text-base giao-num font-semibold tabular-nums text-giao-text">
                        {amount(result.originalValue)}
                      </strong>
                    </div>
                    <span className="hidden sm:inline h-4 w-px bg-giao-hairline-strong" />
                    <div className="flex flex-wrap items-center gap-1.5 text-giao-text-secondary">
                      <span>{chs ? '原暴击率（含溢出）：' : 'Original CR (uncapped): '}</span>
                      <strong className="giao-num font-medium tabular-nums text-giao-text">
                        {(result.targetCritRate * 100).toFixed(2)}%
                      </strong>
                      <span className="text-giao-text-muted">·</span>
                      <span className="text-giao-text">{mains(result.balancedBaseline)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="px-2.5 h-7 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text text-xs font-medium transition-colors cursor-pointer shrink-0"
                    onClick={() => setDetail(detail === 'baseline' ? null : 'baseline')}
                  >
                    {chs ? '查看原配装明细' : 'Details'}
                  </button>
                </div>
                {detail === 'baseline' && renderDetails(result.balancedBaseline)}
              </section>

              {/* Results Table */}
              <div className="rounded-xl border border-giao-hairline bg-giao-panel/40 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-giao-panel border-b border-giao-hairline text-xs font-medium text-giao-text-muted">
                      <tr>
                        <th className="px-3 py-2.5 text-left whitespace-nowrap">{chs ? '排名' : 'Rank'}</th>
                        <th className="px-3 py-2.5 text-left whitespace-nowrap">{chs ? '沙' : 'Sands'}</th>
                        <th className="px-3 py-2.5 text-left whitespace-nowrap">{chs ? '杯' : 'Goblet'}</th>
                        <th className="px-3 py-2.5 text-left whitespace-nowrap">{chs ? '头' : 'Circlet'}</th>
                        <th className="px-3 py-2.5 text-right whitespace-nowrap">{chs ? '伤害' : 'Damage'}</th>
                        <th className="px-3 py-2.5 text-right whitespace-nowrap">{chs ? `相比${compareSourceLabel(source, locale)}` : `vs ${compareSourceLabel(source, locale)}`}</th>
                        <th className="px-3 py-2.5 text-right whitespace-nowrap">{chs ? '暴击率差值' : 'CR difference'}</th>
                        <th className="px-3 py-2.5 text-right whitespace-nowrap">
                          {chs ? '通用暴击率 / 暴伤' : 'Panel CR / CD'}
                        </th>
                        <th className="px-3 py-2.5 text-right whitespace-nowrap">{chs ? '详情' : 'Details'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-giao-hairline">
                      {result.rows.map((r, i) => {
                        const isOpen = detail === r.id
                        return (
                          <React.Fragment key={r.id}>
                            <tr
                              className={`transition-colors ${
                                isOpen
                                  ? 'bg-giao-card-hover'
                                  : i === 0
                                    ? 'bg-giao-positive/6 hover:bg-giao-positive/10'
                                    : 'hover:bg-giao-card-hover'
                              }`}
                            >
                              <td className="px-3 py-2.5 whitespace-nowrap">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`inline-flex items-center justify-center px-1.5 py-0.5 rounded giao-num text-xs font-medium ${
                                      i === 0
                                        ? 'bg-giao-positive/12 text-giao-positive'
                                        : 'bg-giao-input text-giao-text-secondary'
                                    }`}
                                  >
                                    #{i + 1}
                                  </span>
                                  {r.current && (
                                    <span className="px-1.5 py-0.5 rounded border border-giao-hairline-strong bg-giao-silver/7 text-xs font-medium text-giao-silver">
                                      {chs ? '当前组合' : 'Current'}
                                    </span>
                                  )}
                                </div>
                              </td>
                              {(['sands', 'goblet', 'circlet'] as const).map((k) => (
                                <td key={k} className="px-3 py-2.5 text-giao-text whitespace-nowrap">
                                  {name(r.mains[k])}
                                </td>
                              ))}
                              <td
                                className={`px-3 py-2.5 text-right giao-num font-medium tabular-nums whitespace-nowrap ${gainColor(r)}`}
                              >
                                <div>{amount(r.value)}</div>
                                {!r.meetsER && (
                                  <span className="block font-sans text-xs font-normal text-giao-negative">
                                    {chs ? '低于当前充能要求' : 'Below ER requirement'}
                                  </span>
                                )}
                              </td>
                              <td
                                className={`px-3 py-2.5 text-right giao-num font-medium tabular-nums whitespace-nowrap ${gainColor(r)}`}
                              >
                                {pct(r.deltaPct)}
                              </td>
                              <td className="px-3 py-2.5 text-right giao-num tabular-nums whitespace-nowrap text-giao-text">
                                {pct(r.critRateDelta)}
                              </td>
                              <td className="px-3 py-2.5 text-right giao-num tabular-nums text-giao-text-secondary whitespace-nowrap">
                                {((r.stats.uncappedCritRate_ ?? r.stats.critRate_) * 100).toFixed(1)}% /{' '}
                                {(r.stats.critDMG_ * 100).toFixed(1)}%
                              </td>
                              <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  className="px-2 h-7 rounded-md text-giao-accent hover:bg-giao-card-hover hover:text-giao-text font-medium transition-colors cursor-pointer"
                                  onClick={() => setDetail(isOpen ? null : r.id)}
                                >
                                  {isOpen ? (chs ? '收起' : 'Hide') : chs ? '展开' : 'Expand'}
                                </button>
                              </td>
                            </tr>
                            {isOpen && (
                              <tr>
                                <td colSpan={9} className="p-3.5 bg-giao-canvas/70">
                                  {renderDetails(r)}
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>)}
      </section>
    </div>
  )
}
