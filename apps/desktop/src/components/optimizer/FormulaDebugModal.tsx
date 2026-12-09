import React, { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, GitBranch, Loader2, X } from 'lucide-react'
import type { FormulaDebugNode, GameNamesBundle, InspectFormulaResponse, UiLocale } from '@giao/go-bridge'
import { explainInspectFormula, type FormulaExplainContext } from '../../utils/formulaExplain'
import { useEscapeClose } from '../../utils/useEscapeClose'
import { localizeRuntimeError } from '../../i18n/runtimeMessages'

interface FormulaDebugModalProps {
  open: boolean
  locale: UiLocale
  gameNames?: GameNamesBundle | null
  context?: FormulaExplainContext | null
  loading: boolean
  error: string | null
  data: InspectFormulaResponse | null
  onClose: () => void
}

function formatNodeVal(val: number | string, isPct?: boolean): string {
  if (typeof val !== 'number') return String(val)
  if (!Number.isFinite(val)) return '0'
  if (isPct) return `${(val * 100).toFixed(2)}%`
  if (Math.abs(val) < 10 && Math.abs(val - Math.round(val)) > 0.001) {
    return val.toFixed(4)
  }
  if (Math.abs(val - Math.round(val)) < 0.05) {
    return Math.round(val).toLocaleString('en-US')
  }
  return val.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

function DebugTreeRow({
  node,
  depth,
}: {
  node: FormulaDebugNode
  depth: number
}) {
  const [expanded, setExpanded] = useState(false)
  const hasChildren = node.deps && node.deps.length > 0

  return (
    <div className={depth > 0 ? `pl-4 border-l ${'border-giao-hairline/80'}` : ''}>
      <div
        onClick={() => hasChildren && setExpanded((v) => !v)}
        className={`py-1 px-2 rounded-lg flex items-start justify-between gap-2 text-xs ${
          hasChildren ? ('cursor-pointer hover:bg-giao-input/50') : ''
        }`}
      >
        <div className="flex items-start gap-1.5 min-w-0">
          {hasChildren ? (
            expanded ? (
              <ChevronDown className="w-3.5 h-3.5 mt-0.5 text-giao-text-muted shrink-0" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 mt-0.5 text-giao-text-muted shrink-0" />
            )
          ) : (
            <span className="w-3.5 h-3.5 inline-block shrink-0" />
          )}
          <div className="min-w-0">
            <div className={`break-words ${'text-giao-text-secondary'}`}>
              {node.label || node.formula}
            </div>
            {node.label && node.label !== node.formula && (
              <div className="text-xs font-mono text-giao-text-muted break-all">{node.formula}</div>
            )}
          </div>
        </div>
        <span className={`giao-num font-medium shrink-0 text-giao-silver`}>
          {formatNodeVal(node.val)}
        </span>
      </div>
      {expanded && hasChildren && (
        <div className="mt-0.5 space-y-0.5">
          {node.deps.map((child, idx) => (
            <DebugTreeRow key={`${depth}-${idx}-${child.formula}`} node={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  )
}

export function FormulaDebugModal({
  open,
  locale,
  gameNames = null,
  context = null,
  loading,
  error,
  data,
  onClose,
}: FormulaDebugModalProps) {
  useEscapeClose(open, onClose)

  const explained = useMemo(
    () => (data ? explainInspectFormula(data, locale, gameNames, context) : null),
    [data, locale, gameNames, context]
  )

  if (!open) return null

  const chs = locale === 'chs'
  const cardBg = 'bg-giao-canvas border-giao-hairline-strong text-giao-text'

  return (
    <div
      className="giao-modal-backdrop fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className={`giao-modal-panel w-full max-w-3xl max-h-[85vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${cardBg}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-giao-hairline flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <GitBranch className="w-4 h-4 text-giao-silver shrink-0" />
            <h2 className="text-sm font-semibold truncate">
              {explained?.displayTitle || data?.title || (chs ? '计算公式拆解' : 'Formula & Stat Breakdown')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={chs ? '关闭' : 'Close'}
            className="p-1.5 rounded-lg hover:bg-giao-card-hover text-giao-text-muted hover:text-giao-text cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-giao-text-muted">
              <Loader2 className="w-4 h-4 animate-spin text-giao-text-muted" />
              {chs ? '正在计算公式拆解…' : 'Inspecting formula tree...'}
            </div>
          ) : error ? (
            <div className="p-3 rounded-xl bg-giao-negative/10 border border-giao-negative/30 text-xs text-giao-negative-soft">
              {chs ? '公式解析失败，请检查当前配置后重试。' : 'Could not inspect this formula. Check the current configuration and retry.'}
              <details className="mt-2"><summary>{chs ? '诊断详情' : 'Diagnostic details'}</summary>{localizeRuntimeError(error, locale)}</details>
            </div>
          ) : data && explained ? (
            <>
              {/* Summary Result Bar */}
              <div className="px-4 py-3 rounded-xl border bg-giao-card border-giao-hairline flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-giao-text-muted">
                    {chs ? '最终计算结果' : 'Computed Value'}
                  </div>
                  <div className={`text-2xl giao-num tabular-nums font-semibold text-giao-silver`}>
                    {formatNodeVal(data.value, data.isPct)}
                  </div>
                </div>
                {explained.summaryChips.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {explained.summaryChips.map((b, idx) => (
                      <div
                        key={idx}
                        className="px-2.5 py-1 rounded-lg border text-xs bg-giao-input border-giao-hairline"
                      >
                        <span className="text-giao-text-muted mr-1.5">{b.label}</span>
                        <span className="giao-num tabular-nums font-medium text-giao-text">
                          {formatNodeVal(b.value, b.isPct)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Explicit Formula Equation & Source Breakdown */}
              <div className="p-4 rounded-xl border border-giao-hairline bg-giao-card space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-giao-text">
                    {explained.isStat
                      ? chs ? '属性计算公式' : 'Stat Formula'
                      : chs ? '伤害怎么算出来的' : 'How this value is calculated'}
                  </div>
                  <span className="text-[11px] text-giao-text-muted">
                    {explained.isStat
                      ? chs ? '按当前配置实时拆解' : 'Live breakdown'
                      : chs ? '按乘区逐步展开' : 'Factorized equation'}
                  </span>
                </div>

                {/* Explicit Two-Line Formula Box (Symbolic Rule + Substituted Numbers) */}
                {explained.symbolicFormula && (
                  <div
                    data-formula-equation="true"
                    className="px-3.5 py-3 rounded-lg border border-giao-hairline bg-giao-panel/90 space-y-2"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <span className="text-[11px] font-medium text-giao-text-muted shrink-0">
                        {chs ? '公式' : 'Formula'}
                      </span>
                      <div className="text-xs font-medium text-giao-text leading-relaxed break-words">
                        {explained.symbolicFormula}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 pt-2 border-t border-giao-hairline/70">
                      <span className="text-[11px] font-medium text-giao-text-muted shrink-0">
                        {chs ? '代入' : 'Values'}
                      </span>
                      <div className="text-sm giao-num tabular-nums font-medium text-giao-primary leading-relaxed break-words">
                        {explained.numericFormula}
                      </div>
                    </div>
                  </div>
                )}

                {/* Detailed Breakdown Rows */}
                {explained.detailRows.length > 0 && (
                  <div className="divide-y divide-giao-hairline">
                    {explained.detailRows.map((row, idx) => (
                      <div key={idx} className="py-2 first:pt-1 last:pb-1 space-y-1.5">
                        <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                          <span className="font-medium text-giao-text-secondary">{row.label}</span>
                          <div className="flex items-baseline gap-2 giao-num tabular-nums">
                            <span className="font-medium text-giao-text">{row.valueText}</span>
                            {row.contributionText && (
                              <span className="text-giao-text-muted text-[11px]">
                                ({row.contributionText})
                              </span>
                            )}
                          </div>
                        </div>
                        {row.subItems && row.subItems.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pl-2">
                            {row.subItems.map((sub, sIdx) => (
                              <span
                                key={sIdx}
                                className="inline-flex items-baseline gap-1.5 px-2 py-0.5 rounded bg-giao-input/85 border border-giao-hairline/80 text-[11px]"
                              >
                                <span className="text-giao-text-muted">{sub.label}</span>
                                <span className="giao-num tabular-nums font-medium text-giao-text-secondary">
                                  {sub.valueText}
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {!explained.isStat && (
                  <p className="text-[11px] text-giao-text-muted">
                    {chs
                      ? '每一步都使用当前配置的实际数值；显示值经过四舍五入。平均伤害的暴击收益已计入有效暴击率（最高 100%）。'
                      : 'Uses actual configured values. Display values are rounded; average damage caps critical rate at 100%.'}
                  </p>
                )}
                {explained.note && <p className="text-[11px] text-giao-text-muted">{explained.note}</p>}
              </div>

              <details className="p-3 rounded-xl border space-y-1 bg-giao-panel border-giao-hairline">
                <summary className="text-xs text-giao-text-muted cursor-pointer mb-2">
                  {chs
                    ? '开发者详情：原始公式树'
                    : 'Developer details: raw formula tree'}
                </summary>
                <DebugTreeRow key={`${data.title}:${data.root.formula}`} node={data.root} depth={0} />
              </details>
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}
