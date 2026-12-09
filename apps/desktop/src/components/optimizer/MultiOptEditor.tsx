import React, { useRef, useState } from 'react'
import { Copy, FileUp, Layers, Plus, Shield, Sparkles, Trash2, Wand2, X } from 'lucide-react'
import { localizeRuntimeError } from '../../i18n/runtimeMessages'
import {
  exportGoCustomMultiTarget,
  importGoCustomMultiTarget,
  type CharacterKey,
  type FormulaTargetOption,
  type GameNamesBundle,
  type GoMultiTargetImportResult,
  type MultiOptFrameBreakdown,
  type ReactionMode,
  type ReactionOptionInfo,
  type SavedMultiOptFrame,
  type UiLocale,
} from '@giao/go-bridge'
import { formatFormulaDisplayName } from '../pickers/FormulaPickerModal'
import { buildFrameLabelMap } from '../../utils/frameLabel'

const REACTION_OPTIONS: Array<{ value: ReactionMode; chs: string; en: string }> = [
  { value: 'none', chs: '无反应', en: 'None' },
  { value: 'vaporize', chs: '蒸发', en: 'Vaporize' },
  { value: 'melt', chs: '融化', en: 'Melt' },
  { value: 'aggravate', chs: '超激化', en: 'Aggravate' },
  { value: 'spread', chs: '蔓激化', en: 'Spread' },
]

interface MultiOptEditorProps {
  locale: UiLocale
  charKey: CharacterKey
  gameNames: GameNamesBundle | null
  targetMode: 'single' | 'multi'
  onTargetModeChange: (m: 'single' | 'multi') => void
  selectedFormula: FormulaTargetOption | null
  onOpenSingleFormulaPicker: () => void
  reaction: ReactionMode
  onReactionChange: (r: ReactionMode) => void
  availableReactions?: ReactionOptionInfo[]
  getFrameReactions?: (formulaId: string) => ReactionOptionInfo[]
  critMode: 'avg' | 'crit' | 'nonCrit'
  onCritModeChange: (c: 'avg' | 'crit' | 'nonCrit') => void
  frames: SavedMultiOptFrame[]
  breakdown: MultiOptFrameBreakdown[]
  formulas: FormulaTargetOption[]
  onFramesChange: (next: SavedMultiOptFrame[]) => void
  onPickFormulaForFrame: (frameId: string | 'NEW') => void
  enemyLevel: number
  enemyRes: number
  enemyDefRed_: number
  enemyDefIgn_: number
  onEnemyLevelChange: (v: number) => void
  onEnemyResChange: (v: number) => void
  onEnemyDefRedChange: (v: number) => void
  onEnemyDefIgnChange: (v: number) => void
}

export function MultiOptEditor({
  locale,
  charKey,
  gameNames,
  targetMode,
  onTargetModeChange,
  selectedFormula,
  onOpenSingleFormulaPicker,
  reaction,
  onReactionChange,
  availableReactions,
  getFrameReactions,
  critMode,
  onCritModeChange,
  frames,
  breakdown,
  formulas,
  onFramesChange,
  onPickFormulaForFrame,
  enemyLevel,
  enemyRes,
  enemyDefRed_,
  enemyDefIgn_,
  onEnemyLevelChange,
  onEnemyResChange,
  onEnemyDefRedChange,
  onEnemyDefIgnChange,
}: MultiOptEditorProps) {
  const cardBg = 'bg-giao-card border-giao-hairline'
  const inputBg =
    'bg-giao-input border-giao-hairline-strong text-giao-text outline-none focus:border-giao-primary'

  const [importOpen, setImportOpen] = useState(false)
  const [importText, setImportText] = useState('')
  const [importPreview, setImportPreview] = useState<GoMultiTargetImportResult | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [exportCopied, setExportCopied] = useState(false)

  const frameLabels = buildFrameLabelMap(frames, formulas, gameNames, locale)
  const breakdownById = new Map(breakdown.map((b) => [b.id, b]))
  const framesKey = JSON.stringify(frames)
  const lastBreakdown = useRef({ data: breakdown, framesKey })
  if (lastBreakdown.current.data !== breakdown) lastBreakdown.current = { data: breakdown, framesKey }
  const breakdownIsCurrent = lastBreakdown.current.framesKey === framesKey && frames.length > 0 && frames.every(frame => { const item = breakdownById.get(frame.id); return item && item.multiplier === frame.multiplier && item.reaction === frame.reaction })
  const totalDamage = breakdownIsCurrent ? frames.reduce((sum, frame) => sum + breakdownById.get(frame.id)!.totalHit, 0) : null


  const handleDryRunImport = (raw: string) => {
    setImportText(raw)
    if (!raw.trim()) {
      setImportPreview(null)
      setImportError(null)
      return
    }
    try {
      const res = importGoCustomMultiTarget(raw, charKey, formulas)
      setImportPreview(res)
      setImportError(null)
    } catch (err) {
      setImportPreview(null)
      setImportError(err instanceof Error ? err.message : String(err))
    }
  }

  const handleExportGoJson = () => {
    const json = exportGoCustomMultiTarget(
      `${gameNames?.characters[charKey]?.[locale] ?? charKey} Multi-Opt`,
      frames,
      formulas
    )
    void navigator.clipboard.writeText(JSON.stringify(json, null, 2)).then(() => {
      setExportCopied(true)
      setTimeout(() => setExportCopied(false), 2000)
    })
  }

  const handleQuickTemplate = () => {
    const pick = (group: string) =>
      formulas.find((f) => f.group === group && f.dim === 'dmg') ??
      formulas.find((f) => f.group === group)
    const normal = pick('normal')
    const charged = pick('charged')
    const skill = pick('skill')
    const burst = pick('burst')
    const next: SavedMultiOptFrame[] = []
    if (normal) {
      next.push({
        id: `fr_${Date.now()}_1`,
        formulaId: normal.id,
        label: formatFormulaDisplayName(normal, gameNames, locale),
        multiplier: 4,
        reaction: 'none',
      })
    }
    if (charged) {
      next.push({
        id: `fr_${Date.now()}_2`,
        formulaId: charged.id,
        label: formatFormulaDisplayName(charged, gameNames, locale),
        multiplier: 3,
        reaction,
      })
    }
    if (skill) {
      next.push({
        id: `fr_${Date.now()}_3`,
        formulaId: skill.id,
        label: formatFormulaDisplayName(skill, gameNames, locale),
        multiplier: 2,
        reaction: 'none',
      })
    }
    if (burst) {
      next.push({
        id: `fr_${Date.now()}_4`,
        formulaId: burst.id,
        label: formatFormulaDisplayName(burst, gameNames, locale),
        multiplier: 1,
        reaction,
      })
    }
    if (next.length > 0) {
      onFramesChange(next)
      onTargetModeChange('multi')
    }
  }

  return (
    <div className="multi-opt-editor space-y-4">
      {/* Mode Switcher: Single Skill vs Multi-Opt Rotation */}
      <div className={`p-4 rounded-xl border space-y-4 ${cardBg}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-giao-silver" />
            <h3 className="text-sm font-medium">
              {locale === 'chs' ? '优化目标模式' : 'Optimization Target Mode'}
            </h3>
          </div>
          <div className="flex items-center gap-1.5 bg-giao-canvas/60 p-1 rounded-xl border border-giao-hairline text-xs">
            <button
              type="button"
              aria-pressed={targetMode === 'single'}
              onClick={() => onTargetModeChange('single')}
              className={`px-3 h-8 rounded-lg border font-medium cursor-pointer transition-colors ${
                targetMode === 'single'
                  ? 'amg-selected-chip font-medium'
                  : 'border-transparent text-giao-text-secondary hover:text-giao-text hover:bg-giao-card-hover'
              }`}
            >
              {locale === 'chs' ? '单招技能目标' : 'Single Skill Target'}
            </button>
            <button
              type="button"
              aria-pressed={targetMode === 'multi'}
              onClick={() => onTargetModeChange('multi')}
              className={`px-3 h-8 rounded-lg border font-medium cursor-pointer transition-colors ${
                targetMode === 'multi'
                  ? 'amg-selected-chip font-medium'
                  : 'border-transparent text-giao-text-secondary hover:text-giao-text hover:bg-giao-card-hover'
              }`}
            >
              {locale === 'chs' ? 'Multi-Opt 多段循环' : 'Multi-Opt Rotation'}
            </button>
          </div>
        </div>

        {/* Crit Mode Bar (shared across Single & Multi-Opt) */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-giao-text-muted font-medium">
            {locale === 'chs' ? '暴击口径：' : 'Crit Mode:'}
          </span>
          {(
            [
              { id: 'avg', chs: '期望伤害 (推荐)', en: 'Average (Recommended)' },
              { id: 'crit', chs: '必定暴击 (大数字)', en: 'Always CRIT' },
              { id: 'nonCrit', chs: '未暴击', en: 'Non-CRIT' },
            ] as const
          ).map((cm) => (
            <button
              key={cm.id}
              type="button"
              aria-pressed={critMode === cm.id}
              onClick={() => onCritModeChange(cm.id)}
              className={`px-2.5 h-8 rounded-lg border cursor-pointer transition-colors ${
                critMode === cm.id
                  ? 'amg-selected-chip font-medium'
                  : 'bg-giao-input border-giao-hairline-strong text-giao-text-secondary hover:text-giao-text hover:bg-giao-card-hover font-medium'
              }`}
            >
              {cm[locale]}
            </button>
          ))}
        </div>

        {targetMode === 'single' ? (
          <div className="space-y-3 pt-1">
            <div>
              <label className="block text-xs text-giao-text-muted mb-1">
                {locale === 'chs' ? '当前优化技能 / 面板项' : 'Selected Skill / Stat Target'}
              </label>
              <button
                type="button"
                onClick={onOpenSingleFormulaPicker}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer hover:border-giao-silver/50 transition-colors ${inputBg}`}
              >
                <span className="text-xs font-medium text-giao-silver flex items-center gap-2 truncate">
                  <Sparkles className="w-4 h-4 shrink-0" />
                  {selectedFormula
                    ? formatFormulaDisplayName(selectedFormula, gameNames, locale)
                    : locale === 'chs'
                      ? '点击选择优化公式...'
                      : 'Select formula...'}
                </span>
                <span className="text-xs text-giao-text-muted shrink-0">
                  {locale === 'chs' ? '切换目标 ▸' : 'Change ▸'}
                </span>
              </button>
            </div>

            <div>
              <label className="block text-xs text-giao-text-muted mb-1.5">
                {locale === 'chs' ? '增幅 / 激化元素反应' : 'Amplifying / Catalyze Reaction'}
              </label>
              <div className="flex flex-wrap gap-1.5 text-xs">
                {(availableReactions && availableReactions.length > 0
                  ? availableReactions.map((r) => ({ value: r.mode, chs: r.labelChs, en: r.labelEn }))
                  : REACTION_OPTIONS
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onReactionChange(opt.value)}
                    className={`px-3 h-8 rounded-lg border font-medium cursor-pointer ${
                      reaction === opt.value
                        ? 'amg-selected-chip'
                        : inputBg
                    }`}
                  >
                    {opt[locale]}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-giao-text-muted">
                {locale === 'chs'
                  ? '自由编排一整轮输出手法（支持为每一段单独设置命中次数与蒸发/融化/激化反应），求解器直接最大化循环总伤害。'
                  : 'Compose a multi-hit rotation with per-hit counts and reactions. Pando solver optimizes total rotation DMG directly.'}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setImportOpen((v) => !v)
                    setImportPreview(null)
                    setImportError(null)
                  }}
                  className="px-2.5 h-8 rounded-lg bg-giao-input hover:bg-giao-card-hover border border-giao-hairline-strong text-giao-text-secondary text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  {locale === 'chs' ? '导入 GO JSON' : 'Import GO JSON'}
                </button>
                {frames.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportGoJson}
                    className="px-2.5 h-8 rounded-lg bg-giao-input hover:bg-giao-card-hover border border-giao-hairline-strong text-giao-text-secondary text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {exportCopied
                      ? locale === 'chs'
                        ? '已复制 JSON ✓'
                        : 'Copied ✓'
                      : locale === 'chs'
                        ? '导出 GO JSON'
                        : 'Export GO JSON'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleQuickTemplate}
                  className="px-2.5 h-8 rounded-lg bg-giao-input hover:bg-giao-card-hover border border-giao-hairline-strong text-giao-text-secondary text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  {locale === 'chs' ? '一键生成基础循环' : 'Auto Template'}
                </button>
                <button
                  type="button"
                  onClick={() => onPickFormulaForFrame('NEW')}
                  className="px-3 h-8 rounded-lg amg-primary-btn text-xs font-medium flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {locale === 'chs' ? '添加技能段' : 'Add Hit'}
                </button>
              </div>
            </div>

            {importOpen && (
              <div className="p-3 rounded-xl bg-giao-canvas/70 border border-giao-hairline space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-giao-text-secondary">
                    {locale === 'chs'
                      ? '粘贴官方 Genshin Optimizer CustomMultiTarget JSON'
                      : 'Paste GO CustomMultiTarget JSON'}
                  </span>
                  <button type="button" onClick={() => setImportOpen(false)} className="cursor-pointer text-giao-text-muted">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <textarea
                  rows={4}
                  value={importText}
                  onChange={(e) => handleDryRunImport(e.target.value)}
                  placeholder='{"name":"...", "targets":[{"weight":1,"path":["skill","dmg"]}]}'
                  className={`w-full p-2 rounded-lg border font-mono text-xs ${inputBg}`}
                />
                {importError && (
                  <div className="text-giao-negative-soft text-xs">{localizeRuntimeError(importError, locale)}</div>
                )}
                {importPreview && (
                  <div className="space-y-1.5">
                    <div className="text-giao-positive text-xs">
                      {locale === 'chs'
                        ? `成功解析 ${importPreview.matchedCount} 段技能（跳过 ${importPreview.unmatchedCount} 段）`
                        : `Matched ${importPreview.matchedCount} target(s), skipped ${importPreview.unmatchedCount}`}
                    </div>
                    {importPreview.warnings.length > 0 && (
                      <ul className="text-xs text-giao-warning list-disc pl-4 space-y-0.5 max-h-24 overflow-y-auto">
                        {importPreview.warnings.map((w, i) => (
                          <li key={i}>{localizeRuntimeError(w, locale)}</li>
                        ))}
                      </ul>
                    )}
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={importPreview.frames.length === 0}
                        onClick={() => {
                          onFramesChange(importPreview.frames)
                          onTargetModeChange('multi')
                          setImportOpen(false)
                        }}
                        className="px-3 h-8 rounded-lg amg-primary-btn font-medium disabled:opacity-40 cursor-pointer"
                      >
                        {locale === 'chs' ? '确认导入循环' : 'Confirm Import'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="multi-editor-summary" aria-label={locale === 'chs' ? '循环摘要' : 'Rotation summary'}><div><span className="giao-num">{frames.length}</span> {locale === 'chs' ? '个技能段' : 'segments'}<span className="giao-num">{frames.reduce((sum, frame) => sum + frame.multiplier, 0).toLocaleString()}</span> {locale === 'chs' ? '次命中' : 'hits'}</div><div><span>{locale === 'chs' ? '循环总伤害' : 'Total rotation damage'}</span><strong className="giao-num">{totalDamage === null || !Number.isFinite(totalDamage) ? (locale === 'chs' ? '待更新' : 'Pending') : Math.round(totalDamage).toLocaleString()}</strong></div></div>
            {frames.length === 0 ? (
              <div className="p-6 rounded-xl border border-dashed border-giao-hairline-strong text-center text-xs text-giao-text-muted space-y-2">
                <div>
                  {locale === 'chs'
                    ? '当前循环为空，点击「添加技能段」或「一键生成基础循环」开始编排。'
                    : 'No hits in rotation yet. Click "Add Hit" or "Auto Template" to begin.'}
                </div>
              </div>
            ) : (
              <><p className="multi-editor-scroll-hint">{locale === 'chs' ? '可横向滚动查看全部列' : 'Scroll horizontally to view all columns'}</p><div className="multi-editor-rows"><div className="multi-editor-columns" aria-hidden="true"><span>#</span><span>{locale === 'chs' ? '技能项目' : 'Skill'}</span><span>{locale === 'chs' ? '次数' : 'Hits'}</span><span>{locale === 'chs' ? '反应' : 'Reaction'}</span><span>{locale === 'chs' ? '伤害与占比' : 'Damage / share'}</span><span>{locale === 'chs' ? '操作' : 'Actions'}</span></div>
                {frames.map((frame, idx) => {
                  const fb = breakdownIsCurrent ? breakdownById.get(frame.id) : undefined
                  return (
                    <div
                      key={frame.id}
                      data-frame-id={frame.id}
                      className={`multi-editor-row ${
                        'bg-giao-panel/75 border-giao-hairline'
                      }`}
                    >
                      <span className="w-6 h-6 rounded-lg bg-giao-silver/7 border border-giao-hairline-strong text-giao-silver giao-num font-medium flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>

                      <button
                        type="button"
                        onClick={() => onPickFormulaForFrame(frame.id)}
                        className={`multi-editor-skill ${inputBg}`}
                        title={frameLabels.get(frame.id) ?? frame.label}
                      >
                        {frameLabels.get(frame.id) ?? frame.label}
                      </button>

                      <div className="multi-editor-count">
                        <span className="text-giao-text-muted text-xs" aria-hidden="true">×</span>
                        <input
                          type="number"
                          min={0.1}
                          max={99}
                          step={1}
                          aria-label={`${locale === 'chs' ? '第' : 'Segment '}${idx + 1}${locale === 'chs' ? '段次数' : ' hit count'}`}
                          value={frame.multiplier || ''}
                          onChange={(e) => {
                            const raw = e.target.value
                            const val = raw === '' ? 0 : Math.max(0.1, Number(raw) || 0.1)
                            onFramesChange(
                              frames.map((f) => (f.id === frame.id ? { ...f, multiplier: val } : f))
                            )
                          }}
                          onBlur={() => {
                            if (!frame.multiplier || frame.multiplier < 0.1) {
                              onFramesChange(
                                frames.map((f) => (f.id === frame.id ? { ...f, multiplier: 1 } : f))
                              )
                            }
                          }}
                          className={`w-14 px-1.5 py-1.5 rounded-lg border text-center giao-num ${inputBg}`}
                        />
                      </div>

                      <select
                        aria-label={`${locale === 'chs' ? '第' : 'Segment '}${idx + 1}${locale === 'chs' ? '段反应' : ' reaction'}`}
                        value={frame.reaction}
                        onChange={(e) => {
                          const r = e.target.value as ReactionMode
                          onFramesChange(
                            frames.map((f) => (f.id === frame.id ? { ...f, reaction: r } : f))
                          )
                        }}
                        className={`px-2 py-1.5 rounded-lg border text-xs ${inputBg}`}
                      >
                        {(getFrameReactions
                          ? getFrameReactions(frame.formulaId).map((r) => ({
                              value: r.mode,
                              chs: r.labelChs,
                              en: r.labelEn,
                            }))
                          : availableReactions && availableReactions.length > 0
                            ? availableReactions.map((r) => ({
                                value: r.mode,
                                chs: r.labelChs,
                                en: r.labelEn,
                              }))
                            : REACTION_OPTIONS
                        ).map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt[locale]}
                          </option>
                        ))}
                      </select>

                      <div className="multi-editor-damage giao-num">{fb ? <><div>{Math.round(fb.totalHit).toLocaleString()}</div><span>{locale === 'chs' ? '单发' : 'Hit'} {Math.round(fb.singleHit).toLocaleString()} · {fb.sharePercent.toFixed(0)}%</span></> : <span>{locale === 'chs' ? '待更新' : 'Pending'}</span>}</div>

                      <button
                        type="button"
                        title={locale === 'chs' ? '复制此段' : 'Duplicate'}
                        aria-label={`${locale === 'chs' ? '复制第' : 'Duplicate segment '}${idx + 1}${locale === 'chs' ? '段' : ''}`}
                        onClick={() => {
                          const copy: SavedMultiOptFrame = {
                            ...frame,
                            id: `fr_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                          }
                          const next = [...frames]
                          next.splice(idx + 1, 0, copy)
                          onFramesChange(next)
                        }}
                        className="p-1.5 rounded-lg hover:bg-giao-input text-giao-text-muted hover:text-giao-text cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title={locale === 'chs' ? '删除此段' : 'Delete'}
                        aria-label={`${locale === 'chs' ? '删除第' : 'Delete segment '}${idx + 1}${locale === 'chs' ? '段' : ''}`}
                        onClick={() => onFramesChange(frames.filter((f) => f.id !== frame.id))}
                        className="p-1.5 rounded-lg hover:bg-giao-input text-giao-text-muted hover:text-giao-negative cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )
                })}
              </div></>
            )}
          </div>
        )}
      </div>

      {/* Enemy Configuration Card (Level, Base RES, DEF Shred, DEF Ignore) */}
      <div className={`p-4 rounded-xl border space-y-3 ${cardBg}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-giao-negative" />
            <h3 className="text-sm font-medium">
              {locale === 'chs' ? '敌人属性与抗性 / 防御乘区' : 'Enemy Level, Resistance & DEF'}
            </h3>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {[
              { label: locale === 'chs' ? '深渊 12 层 (100级/10%抗)' : 'Abyss 12 (Lv100/10%)', lv: 100, res: 10 },
              { label: locale === 'chs' ? '大世界 (90级/10%抗)' : 'Overworld (Lv90/10%)', lv: 90, res: 10 },
              { label: locale === 'chs' ? '高抗怪 (100级/50%抗)' : 'High RES (Lv100/50%)', lv: 100, res: 50 },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  onEnemyLevelChange(p.lv)
                  onEnemyResChange(p.res)
                }}
                className={`px-2 py-1 rounded-lg border cursor-pointer ${inputBg} hover:border-giao-silver/50`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-xs text-giao-text-muted">{locale === 'chs' ? '敌人等级' : 'Enemy Level'}</span>
            <input
              type="number"
              min={1}
              max={120}
              value={enemyLevel}
              onChange={(e) => onEnemyLevelChange(Math.max(1, Math.min(120, Number(e.target.value) || 100)))}
              className={`w-full px-2.5 h-8 rounded-lg border giao-num ${inputBg}`}
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-giao-text-muted">{locale === 'chs' ? '基础全抗性 (%)' : 'Base RES (%)'}</span>
            <input
              type="number"
              min={-100}
              max={200}
              value={enemyRes}
              onChange={(e) => onEnemyResChange(Number(e.target.value) || 0)}
              className={`w-full px-2.5 h-8 rounded-lg border giao-num ${inputBg}`}
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-giao-text-muted">{locale === 'chs' ? '额外减防 (%)' : 'Enemy DEF Red (%)'}</span>
            <input
              type="number"
              min={0}
              max={90}
              value={enemyDefRed_}
              onChange={(e) => onEnemyDefRedChange(Math.max(0, Math.min(90, Number(e.target.value) || 0)))}
              className={`w-full px-2.5 h-8 rounded-lg border giao-num ${inputBg}`}
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-giao-text-muted">{locale === 'chs' ? '无视防御 (%)' : 'DEF Ignore (%)'}</span>
            <input
              type="number"
              min={0}
              max={100}
              value={enemyDefIgn_}
              onChange={(e) => onEnemyDefIgnChange(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
              className={`w-full px-2.5 h-8 rounded-lg border giao-num ${inputBg}`}
            />
          </label>
        </div>
      </div>
    </div>
  )
}
