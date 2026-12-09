import { ScrollReactionSelector } from './ScrollReactionSelector'
import { CompareSourceBadge, CURRENT_BUILD_SOURCE, compareSourceLabel, type CompareSource } from './CompareSource'
import { localizeRuntimeError } from '../../i18n/runtimeMessages'
import React, { useEffect, useState } from 'react'
import { ArrowLeftRight, ChevronDown, Loader2, Plus, Trash2, X } from 'lucide-react'
import {
  buildDefaultSetConditionals,
  getSheetLocalizedConditionals,
  type ArtifactSetKey,
  type ConditionalInput,
  type CritRebalanceMode,
  type GameNamesBundle,
  type SetSwapCandidateInput,
  type SetSwapCompareRequest,
  type SetSwapCompareResponse,
  type UiLocale,
} from '@giao/go-bridge'
import { useAppStore } from '../../stores/appStore'
import { getSetName, safeArtifactIcon } from '../../utils/gameDisplay'
import { useEscapeClose } from '../../utils/useEscapeClose'
import { ArtifactSetFilterModal } from '../pickers/ArtifactSetFilterModal'
import { BuffToggleCard } from './BuffToggleCard'

interface SetSwapCompareModalProps {
  open: boolean
  locale: UiLocale
  gameNames: GameNamesBundle | null
  title: string
  baseRequest: Omit<
    SetSwapCompareRequest,
    'mode' | 'candidates' | 'targetSet4' | 'targetSet2A' | 'targetSet2B' | 'rebalanceCrit'
  > | null
  /** Which build's artifacts are swapped (current gear, or a result #N). */
  source?: CompareSource
  onClose: () => void
}

interface CandidateDraft extends SetSwapCandidateInput {
  condMap: Record<string, number | string>
}

function condListToMap(list: readonly ConditionalInput[]): Record<string, number | string> {
  const m: Record<string, number | string> = {}
  for (const c of list) {
    m[`${c.sheet}:${c.name}`] = c.value
  }
  return m
}

function condMapToList(map: Record<string, number | string>): ConditionalInput[] {
  const out: ConditionalInput[] = []
  for (const [k, v] of Object.entries(map)) {
    if (v === 0 || v === '' || v === '0' || k.includes(':scrollChoice_') || k.includes(':scrollNS_')) continue
    const idx = k.indexOf(':')
    if (idx <= 0) continue
    out.push({
      src: '0',
      sheet: k.slice(0, idx),
      name: k.slice(idx + 1),
      value: v,
    })
  }
  return out
}

export function SetSwapCompareModal({
  open,
  locale,
  gameNames,
  title,
  baseRequest,
  source = CURRENT_BUILD_SOURCE,
  onClose,
}: SetSwapCompareModalProps) {
  const condCatalog = useAppStore((s) => s.condCatalog)
  const artifacts = useAppStore((s) => s.artifacts)
  const [addKind, setAddKind] = useState<'4pc' | '2+2'>('4pc')
  const [pickSet4, setPickSet4] = useState<ArtifactSetKey | ''>('')
  const [pickSet2A, setPickSet2A] = useState<ArtifactSetKey | ''>('')
  const [pickSet2B, setPickSet2B] = useState<ArtifactSetKey | ''>('')
  const [setPickerTarget, setSetPickerTarget] = useState<'4pc' | '2A' | '2B' | null>(null)
  const [candidates, setCandidates] = useState<CandidateDraft[]>([])
  const [rebalanceCrit, setRebalanceCrit] = useState<CritRebalanceMode>('match_cr')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<SetSwapCompareResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const baseCharKey = baseRequest?.character.key ?? ''

  useEffect(() => {
    setCandidates([])
    setResult(null)
    setError(null)
  }, [baseCharKey])

  const handleAddCandidate = () => {
    if (addKind === '4pc') {
      if (!pickSet4) return
      const id = `4pc:${pickSet4}`
      if (candidates.some((c) => c.id === id)) return
      const defaults = condCatalog ? buildDefaultSetConditionals(pickSet4, condCatalog) : []
      setCandidates((prev) => [
        ...prev,
        {
          id,
          kind: '4pc',
          set4: pickSet4,
          condMap: condListToMap(defaults),
        },
      ])
    } else {
      const sA = pickSet2A || pickSet2B
      const sB = pickSet2B || pickSet2A
      if (!sA || !sB) return
      const id = `2+2:${sA}:${sB}`
      if (candidates.some((c) => c.id === id)) return
      setCandidates((prev) => [
        ...prev,
        {
          id,
          kind: '2+2',
          set2A: sA,
          set2B: sB,
          condMap: {},
        },
      ])
    }
  }

  useEffect(() => {
    if (!open || !baseRequest) return
    if (candidates.length === 0) {
      setResult(null)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    window.giao
      .compareSetSwaps({
        ...baseRequest,
        mode: 'candidates',
        candidates: candidates.map((c) => ({
          id: c.id,
          kind: c.kind,
          set4: c.set4,
          set2A: c.set2A,
          set2B: c.set2B,
          conditionals: condMapToList(c.condMap),
        })),
        rebalanceCrit,
      })
      .then((res) => {
        if (!cancelled) setResult(res)
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, baseRequest, candidates, rebalanceCrit])

  useEscapeClose(open, onClose)

  if (!open) return null

  const inputBg =
    'bg-giao-input border-giao-hairline-strong text-giao-text outline-none focus:border-giao-primary'

  const entryById = new Map((result?.entries ?? []).map((e) => [e.id, e]))
  const rankById = new Map((result?.entries ?? []).map((e, i) => [e.id, i + 1]))

  const handleSortByDamage = () => {
    setCandidates((prev) =>
      [...prev].sort((a, b) => {
        const va = entryById.get(a.id)?.targetValue ?? -1
        const vb = entryById.get(b.id)?.targetValue ?? -1
        return vb - va
      })
    )
  }

  const modalBg = 'bg-giao-card border-giao-hairline-strong text-giao-text'

  return (
    <div
      className="giao-modal-backdrop fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className={`giao-modal-panel w-full max-w-4xl max-h-[88vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden ${modalBg}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-giao-hairline bg-giao-panel flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-medium text-giao-text flex items-center gap-2 truncate">
              <ArrowLeftRight className="w-4 h-4 text-giao-silver shrink-0" />
              <span className="truncate">{title}</span>
              <CompareSourceBadge source={source} locale={locale} />
            </h2>
            <p className="text-xs text-giao-text-muted mt-1 leading-relaxed">
              {locale === 'chs'
                ? '自选多套 4 件套 / 2+2 散搭，每套独立设置触发条件并可选 1∶2 双暴配平。'
                : 'Compare custom 4pc / 2+2 sets with per-set conditionals & 1:2 crit rebalance.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={locale === 'chs' ? '关闭' : 'Close'}
            className="px-2.5 h-8 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-xs font-medium text-giao-text-secondary hover:text-giao-text inline-flex items-center gap-1 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>{locale === 'chs' ? '关闭' : 'Close'}</span>
          </button>
        </div>

        {/* Add Candidate & Crit Rebalance Controls */}
        <div className="px-5 py-3 border-b border-giao-hairline bg-giao-panel/60 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={addKind}
              onChange={(e) => setAddKind(e.target.value as '4pc' | '2+2')}
              className={`px-2.5 h-8 rounded-lg border cursor-pointer ${inputBg}`}
            >
              <option value="4pc">{locale === 'chs' ? '4 件套' : '4-Piece'}</option>
              <option value="2+2">{locale === 'chs' ? '2 + 2 散搭' : '2pc + 2pc'}</option>
            </select>

            {addKind === '4pc' ? (
              <button
                type="button"
                onClick={() => setSetPickerTarget('4pc')}
                className={`px-2.5 h-8 rounded-lg border min-w-[210px] flex items-center justify-between gap-2 cursor-pointer hover:border-giao-silver/50 transition-colors ${inputBg}`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {pickSet4 && (
                    <img
                      src={safeArtifactIcon(pickSet4, 'flower')}
                      alt={pickSet4}
                      className="w-5 h-5 rounded object-contain bg-giao-canvas shrink-0"
                    />
                  )}
                  <span className={`truncate ${pickSet4 ? 'font-medium text-giao-text' : 'text-giao-text-muted'}`}>
                    {pickSet4
                      ? getSetName(gameNames, pickSet4, locale)
                      : locale === 'chs'
                        ? '选择 4 件套...'
                        : 'Pick 4pc set...'}
                  </span>
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-giao-text-muted shrink-0" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setSetPickerTarget('2A')}
                  className={`px-2.5 h-8 rounded-lg border min-w-[165px] flex items-center justify-between gap-2 cursor-pointer hover:border-giao-silver/50 transition-colors ${inputBg}`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    {pickSet2A && (
                      <img
                        src={safeArtifactIcon(pickSet2A, 'flower')}
                        alt={pickSet2A}
                        className="w-5 h-5 rounded object-contain bg-giao-canvas shrink-0"
                      />
                    )}
                    <span className={`truncate ${pickSet2A ? 'font-medium text-giao-text' : 'text-giao-text-muted'}`}>
                      {pickSet2A
                        ? getSetName(gameNames, pickSet2A, locale)
                        : locale === 'chs'
                          ? '套装 A (2件)...'
                          : 'Set A (2pc)...'}
                    </span>
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-giao-text-muted shrink-0" />
                </button>
                <span className="text-giao-text-muted">+</span>
                <button
                  type="button"
                  onClick={() => setSetPickerTarget('2B')}
                  className={`px-2.5 h-8 rounded-lg border min-w-[165px] flex items-center justify-between gap-2 cursor-pointer hover:border-giao-silver/50 transition-colors ${inputBg}`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    {pickSet2B && (
                      <img
                        src={safeArtifactIcon(pickSet2B, 'flower')}
                        alt={pickSet2B}
                        className="w-5 h-5 rounded object-contain bg-giao-canvas shrink-0"
                      />
                    )}
                    <span className={`truncate ${pickSet2B ? 'font-medium text-giao-text' : 'text-giao-text-muted'}`}>
                      {pickSet2B
                        ? getSetName(gameNames, pickSet2B, locale)
                        : locale === 'chs'
                          ? '套装 B (2件)...'
                          : 'Set B (2pc)...'}
                    </span>
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-giao-text-muted shrink-0" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleAddCandidate}
              disabled={addKind === '4pc' ? !pickSet4 : !pickSet2A || !pickSet2B}
              className="px-3 h-8 rounded-lg amg-primary-btn disabled:opacity-40 font-medium inline-flex items-center gap-1 giao-press cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {locale === 'chs' ? '加入对比' : 'Add'}
            </button>
            {candidates.length > 1 && result && (
              <button
                type="button"
                onClick={handleSortByDamage}
                className={`px-2.5 h-8 rounded-lg border text-xs font-medium hover:bg-giao-card-hover transition-colors cursor-pointer ${inputBg}`}
              >
                {locale === 'chs' ? '按伤害排序' : 'Sort by DMG'}
              </button>
            )}
          </div>

          <label className="flex items-center gap-2">
            <span className="text-xs text-giao-text-muted">
              {locale === 'chs' ? '双暴配平：' : 'Crit Rebalance:'}
            </span>
            <select
              value={rebalanceCrit}
              onChange={(e) => setRebalanceCrit(e.target.value as CritRebalanceMode)}
              className={`px-2.5 h-8 rounded-lg border text-xs cursor-pointer ${inputBg}`}
            >
              <option value="match_cr">
                {locale === 'chs' ? '保持原有效暴击（1:2 等效配平）' : 'Match Baseline CR (1:2 CV)'}
              </option>
              <option value="optimal_1_2">
                {locale === 'chs' ? '最优 1:2 比例配平' : 'Optimal 1:2 Ratio'}
              </option>
              <option value="none">
                {locale === 'chs' ? '不配平（纯换套）' : 'None (Raw Swap)'}
              </option>
            </select>
          </label>
        </div>

        {/* Baseline & Candidate Cards */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {result && (
            <div className="px-4 py-2.5 rounded-xl bg-giao-panel border border-giao-hairline flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-baseline gap-1.5 text-giao-text-secondary">
                <span>{locale === 'chs' ? `${compareSourceLabel(source, locale)}基准伤害：` : `${compareSourceLabel(source, locale)} baseline: `}</span>
                <span className="giao-num font-semibold tabular-nums text-giao-silver text-base">
                  {Math.round(result.baselineValue).toLocaleString()}
                </span>
              </div>
              <div className="giao-num tabular-nums text-giao-text-muted">
                {locale === 'chs' ? '暴击率' : 'CR'} {(result.baselineCR * 100).toFixed(1)}% · {locale === 'chs' ? '暴击伤害' : 'CD'} {(result.baselineCD * 100).toFixed(1)}%
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-giao-negative/10 border border-giao-negative/30 text-giao-negative-soft text-xs">
              {localizeRuntimeError(error, locale)}
            </div>
          )}

          {candidates.length === 0 ? (
            <div className="py-12 rounded-xl border border-dashed border-giao-hairline bg-giao-panel/40 text-center text-xs text-giao-text-secondary space-y-1.5">
              <div>
                {locale === 'chs'
                  ? '请在上方选择你想对比的 4 件套或 2+2 散搭并点击「加入对比」。'
                  : 'Select one or more 4pc or 2+2 sets above and click "Add" to compare.'}
              </div>
              <div className="text-xs text-giao-text-muted">
                {locale === 'chs'
                  ? '加入后可直接勾选或调整每套圣遗物各自的 Buff 触发层数（如饰金之梦自动按当前队伍计算，无需全套硬算）。'
                  : 'Each added candidate lets you configure its exact Buff triggers independently.'}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {candidates.map((cand) => {
                const entry = entryById.get(cand.id)
                const rank = rankById.get(cand.id)
                const iconSet = (cand.set4 || cand.set2A || cand.set2B || '') as ArtifactSetKey | ''
                const label =
                  cand.kind === '4pc' && cand.set4
                    ? `${locale === 'chs' ? '4× ' : '4pc '}${getSetName(gameNames, cand.set4, locale)}`
                    : cand.set2A === cand.set2B && cand.set2A
                      ? `${locale === 'chs' ? '2× ' : '2pc '}${getSetName(gameNames, cand.set2A, locale)}`
                      : `2× ${getSetName(gameNames, cand.set2A || '', locale)} + 2× ${getSetName(gameNames, cand.set2B || '', locale)}`

                const condDefs =
                  cand.kind === '4pc' && cand.set4
                    ? Object.values(condCatalog?.[cand.set4] ?? {}).length
                      ? Object.values(condCatalog![cand.set4])
                      : getSheetLocalizedConditionals(cand.set4)
                    : Array.from(new Set([cand.set2A, cand.set2B].filter(Boolean) as string[])).flatMap((sk) =>
                        (Object.values(condCatalog?.[sk] ?? {}).length
                          ? Object.values(condCatalog![sk])
                          : getSheetLocalizedConditionals(sk)).filter(
                          (d) => d.section === 'set2' || d.section === '2pc' || /^2/i.test(d.section)
                        )
                      )

                const visibleCondDefs = condDefs.filter(
                  (d) => d.sheet !== 'ScrollOfTheHeroOfCinderCity' && !d.name.startsWith('override')
                )
                const isUp = (entry?.deltaPct ?? 0) >= 0.05
                const isDown = (entry?.deltaPct ?? 0) <= -0.05
                const hasAdj = entry ? Math.abs(entry.critRateAdjust) >= 0.0005 : false

                return (
                  <div
                    key={cand.id}
                    className={`p-3.5 rounded-xl border space-y-3 text-xs transition-colors ${
                      rank === 1
                        ? 'bg-giao-panel border-giao-positive/30'
                        : 'bg-giao-panel/75 border-giao-hairline'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`px-1.5 py-0.5 rounded giao-num text-xs font-medium tabular-nums shrink-0 ${
                            rank === 1
                              ? 'bg-giao-positive/12 text-giao-positive'
                              : 'bg-giao-input text-giao-text-muted'
                          }`}
                        >
                          {rank ? `#${rank}` : '-'}
                        </span>
                        {iconSet && (
                          <img
                            src={safeArtifactIcon(iconSet, 'flower')}
                            alt={iconSet}
                            className="w-8 h-8 rounded-lg bg-giao-input border border-giao-hairline object-contain p-0.5 shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="font-medium text-sm text-giao-text truncate">{label}</div>
                          {entry && (
                            <div className="text-xs giao-num tabular-nums text-giao-text-muted flex flex-wrap items-center gap-2 mt-0.5">
                              <span>
                                {locale === 'chs' ? '暴击率' : 'CR'} {(entry.balancedCR * 100).toFixed(1)}% · {locale === 'chs' ? '暴击伤害' : 'CD'} {(entry.balancedCD * 100).toFixed(1)}%
                              </span>
                              {hasAdj && (
                                <span className="px-1.5 py-0.5 rounded bg-giao-silver/7 border border-giao-hairline-strong text-giao-silver text-xs">
                                  {locale === 'chs' ? '配平' : 'Adj'}：{locale === 'chs' ? '暴击率' : 'CR'} {entry.critRateAdjust >= 0 ? '+' : ''}
                                  {(entry.critRateAdjust * 100).toFixed(1)}% / {locale === 'chs' ? '暴击伤害' : 'CD'} {entry.critDmgAdjust >= 0 ? '+' : ''}
                                  {(entry.critDmgAdjust * 100).toFixed(1)}%
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        {loading && !entry ? (
                          <Loader2 className="w-4 h-4 animate-spin text-giao-text-muted" />
                        ) : entry ? (
                          <>
                            <span className="giao-num font-semibold tabular-nums text-sm text-giao-text">
                              {Math.round(entry.targetValue).toLocaleString()}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md border giao-num tabular-nums text-xs font-medium min-w-[68px] text-center ${
                                isUp
                                  ? 'bg-giao-positive/10 border-giao-positive/35 text-giao-positive'
                                  : isDown
                                    ? 'bg-giao-negative/15 border-giao-negative/35 text-giao-negative-soft'
                                    : 'bg-giao-input border-giao-hairline-strong text-giao-text-secondary'
                              }`}
                            >
                              {entry.deltaPct >= 0 ? '+' : ''}
                              {entry.deltaPct.toFixed(2)}%
                            </span>
                          </>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => setCandidates((prev) => prev.filter((x) => x.id !== cand.id))}
                          className="p-1.5 rounded-lg hover:bg-giao-negative/15 text-giao-text-muted hover:text-giao-negative transition-colors cursor-pointer"
                          title={locale === 'chs' ? '移除此方案' : 'Remove'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {cand.kind === '4pc' && cand.set4 === 'ScrollOfTheHeroOfCinderCity' && (
                      <ScrollReactionSelector
                        locale={locale}
                        ownerElement={gameNames?.characters[baseRequest?.character.key ?? '']?.element ?? ''}
                        getValue={(name) => cand.condMap[`ScrollOfTheHeroOfCinderCity:${name}`]}
                        onChange={(name, v) =>
                          setCandidates((prev) =>
                            prev.map((c) =>
                              c.id === cand.id
                                ? { ...c, condMap: { ...c.condMap, [`ScrollOfTheHeroOfCinderCity:${name}`]: v } }
                                : c
                            )
                          )
                        }
                      />
                    )}
                    {visibleCondDefs.length > 0 && (
                      <div
                        className={`grid gap-2 pt-2.5 border-t border-giao-hairline items-start ${
                          visibleCondDefs.length === 1 ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'
                        }`}
                      >
                        {visibleCondDefs.map((def) => {
                          const ck = `${def.sheet}:${def.name}`
                          return (
                            <BuffToggleCard
                              key={ck}
                              def={def}
                              value={cand.condMap[ck]}
                              onChange={(val) =>
                                setCandidates((prev) =>
                                  prev.map((x) =>
                                    x.id === cand.id
                                      ? { ...x, condMap: { ...x.condMap, [ck]: val } }
                                      : x
                                  )
                                )
                              }
                              locale={locale}

                              compact
                            />
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* stopPropagation wrapper: nested picker backdrop must not close this compare modal */}
      <div onClick={(e) => e.stopPropagation()}>
        <ArtifactSetFilterModal
          open={setPickerTarget !== null}
          locale={locale}

          gameNames={gameNames}
          artifacts={artifacts}
          mode="single"
          selectedSets={[]}
          onChange={() => {}}
          selectedSingle={
            setPickerTarget === '4pc'
              ? pickSet4
              : setPickerTarget === '2A'
                ? pickSet2A
                : setPickerTarget === '2B'
                  ? pickSet2B
                  : ''
          }
          onSelectSingle={(sk) => {
            if (setPickerTarget === '4pc') setPickSet4(sk)
            else if (setPickerTarget === '2A') setPickSet2A(sk)
            else if (setPickerTarget === '2B') setPickSet2B(sk)
            setSetPickerTarget(null)
          }}
          title={
            setPickerTarget === '4pc'
              ? locale === 'chs'
                ? '选择对比 4 件套'
                : 'Select 4-Piece Set'
              : setPickerTarget === '2A'
                ? locale === 'chs'
                  ? '选择 2+2 套装 A'
                  : 'Select 2pc Set A'
                : locale === 'chs'
                  ? '选择 2+2 套装 B'
                  : 'Select 2pc Set B'
          }
          onClose={() => setSetPickerTarget(null)}
        />
      </div>
    </div>
  )
}
