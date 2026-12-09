import React, { useEffect, useRef, useState } from 'react'
import { ChevronDown, Square, TrendingUp } from 'lucide-react'
import { getMainStatValue, type ExtremePanelRequest, type ExtremePanelResponse, type ExtremePanelProgress, type GameNamesBundle, type UiLocale } from '@giao/go-bridge'
import { formatStatValue, getSetName, getShortStatName, getSlotName, getStatName, safeArtifactIcon } from '../../utils/gameDisplay'
import { localizeRuntimeError } from '../../i18n/runtimeMessages'

const SLOT_ORDER = ['flower', 'plume', 'sands', 'goblet', 'circlet'] as const

function computeExtremeProgressRatio(busy: boolean, progress: ExtremePanelProgress | null, result: ExtremePanelResponse | null): number {
  if (!busy && result) return 1
  if (!busy) return 0
  if (!progress) return 0.03
  const total = Math.max(1, progress.total)
  const done = Math.min(progress.done, total)
  if (done >= total) return 0.99
  let stageFraction = 0.05
  if (progress.phase === 'prepare') {
    stageFraction = 0.05
  } else if (progress.phase === 'generate') {
    const slotIdx = progress.slot ? SLOT_ORDER.indexOf(progress.slot) : 0
    stageFraction = 0.05 + 0.15 * ((slotIdx >= 0 ? slotIdx + 1 : 1) / SLOT_ORDER.length)
  } else if (progress.phase === 'seed') {
    stageFraction = 0.22
  } else if (progress.phase === 'prune') {
    stageFraction = 0.28
  } else if (progress.phase === 'search') {
    const remaining = Math.max(0, progress.remaining ?? 0)
    const searchTotal = progress.searchTotal ?? ((progress.computed ?? 0) + (progress.skipped ?? 0) + remaining)
    const searchRatio = searchTotal > 0 ? Math.min(1, Math.max(0, (searchTotal - remaining) / searchTotal)) : 0.45
    stageFraction = 0.30 + 0.65 * searchRatio
  } else if (progress.phase === 'verify') {
    stageFraction = 0.97
  }
  return Math.min(0.99, Math.max(0.03, (done + stageFraction) / total))
}

export function ExtremePanelPanel({ base, locale, gameNames }: { base: ExtremePanelRequest | null; locale: UiLocale; gameNames: GameNamesBundle | null }) {
  const chs = locale === 'chs'
  const damageMode = base?.live.critMode ?? base?.optimization.critMode ?? 'avg'
  const damageModeLabel = chs
    ? ({ avg: '期望伤害', crit: '暴击伤害', nonCrit: '未暴击伤害' } as const)[damageMode]
    : ({ avg: 'average damage', crit: 'critical damage', nonCrit: 'non-critical damage' } as const)[damageMode]
  const [scope, setScope] = useState<ExtremePanelRequest['setScope']>('equipped')
  const [result, setResult] = useState<ExtremePanelResponse | null>(null)
  const [progress, setProgress] = useState<ExtremePanelProgress | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [stopped, setStopped] = useState(false)
  const seq = useRef(0), active = useRef(false), startedAt = useRef(0)
  const [elapsedMs, setElapsedMs] = useState(0)
  useEffect(() => {
    if (!busy) return
    const timer = window.setInterval(() => setElapsedMs(Date.now() - startedAt.current), 250)
    return () => window.clearInterval(timer)
  }, [busy])
  const context = JSON.stringify(base)
  const cancel = () => {
    const wasActive = active.current
    seq.current++
    if (active.current) void window.giao.cancelExtremePanel().catch(() => {})
    active.current = false; setBusy(false); if (wasActive) setStopped(true)
  }
  useEffect(() => {
    cancel(); setResult(null); setError(''); setProgress(null); setStopped(false)
    return () => { seq.current++; if (active.current) { active.current = false; void window.giao.cancelExtremePanel().catch(() => {}) } }
  }, [context, scope])
  useEffect(() => window.giao.onExtremePanelProgress(p => { if (active.current) setProgress(p) }), [])
  const run = async () => {
    if (!base || active.current) return
    const generation = ++seq.current
    startedAt.current = Date.now(); setElapsedMs(0)
    active.current = true; setBusy(true); setError(''); setResult(null); setProgress(null); setStopped(false)
    try {
      const response = await window.giao.simulateExtremePanel({ ...base, setScope: scope })
      if (seq.current === generation) setResult(response)
    } catch (e) {
      if (seq.current === generation) setError(e instanceof Error ? e.message : String(e))
    } finally { if (seq.current === generation) { active.current = false; setBusy(false) } }
  }
  const number = (v: number) => Math.round(v).toLocaleString()
  const gain = result && result.originalValue > 0 ? (result.value / result.originalValue - 1) * 100 : null
  const stageNames: Record<ExtremePanelProgress['phase'], string> = chs
    ? { prepare: '准备计算公式', generate: '生成合法候选', seed: '寻找合法剪枝起点', prune: '准备与剪枝', search: '精确搜索', verify: '完整引擎复算' }
    : { prepare: 'Preparing formulas', generate: 'Generating candidates', seed: 'Finding a feasible bound', prune: 'Preparing and pruning', search: 'Exact search', verify: 'Verifying with full engine' }
  const compact = (value: number) => new Intl.NumberFormat(chs ? 'zh-CN' : 'en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(value)
  const progressRatio = computeExtremeProgressRatio(busy, progress, result)
  const progressCard = (busy || result) && (
    <section className="giao-search-panel" aria-label={chs ? '极限模拟状态' : 'Extreme simulation status'}>
      <div className="giao-search-heading">
        <div><TrendingUp className="w-4 h-4 text-giao-accent shrink-0" />
          <span role="status">{busy ? (progress ? stageNames[progress.phase] : (chs ? '启动独立计算进程' : 'Starting calculation process')) : (chs ? '极限模拟完成' : 'Extreme simulation finished')}</span>
          <span className="giao-num text-giao-text-muted">{chs ? '已用时' : 'Elapsed'} {((busy ? elapsedMs : result!.elapsedMs) / 1000).toFixed(1)} s</span>
        </div>
        {busy && <button type="button" onClick={cancel} className="giao-search-stop"><Square className="w-3 h-3" />{chs ? '停止' : 'Stop'}</button>}
      </div>
      <div className="giao-search-value-row">
        {busy && progress?.bestValue !== undefined ? <span className="giao-search-best giao-num">{chs ? '搜索中当前最好' : 'Best found so far'} {number(progress.bestValue)}</span> : <span className="text-giao-text-muted">{busy ? (chs ? '正在处理候选配装' : 'Processing candidate builds') : (chs ? '已完成完整引擎复算' : 'Verified with full engine')}</span>}
        <span className="giao-num text-giao-text-muted">{chs ? '套装组合' : 'Set patterns'} {busy ? (progress?.done ?? 0)+'/'+(progress?.total ?? '—') : result!.patterns+'/'+result!.patterns}</span>
      </div>
      <div role="progressbar" aria-label={chs ? '极限模拟进度' : 'Extreme simulation progress'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={busy && !progress ? undefined : Math.round(progressRatio * 100)} aria-valuetext={busy ? (chs ? '阶段进度，不表示剩余时间' : 'Stage progress, not a time estimate') : (chs ? '已完成' : 'Completed')} className="giao-search-track" data-indeterminate={busy && !progress}>
        <div style={{ transform: 'scaleX('+progressRatio+')' }} />
      </div>
      <details className="giao-search-details">
        <summary><span>{busy ? (chs ? '阶段进度 · 搜索结果待完整引擎复算' : 'Stage progress · Full engine verification pending') : (chs ? '计算详情' : 'Calculation details')}</span><span>{chs ? '计算详情' : 'Calculation details'}<ChevronDown className="w-3 h-3" /></span></summary>
        <div className="giao-search-counters giao-num">
          {busy && progress ? <>
            <span>{chs ? '候选圣遗物' : 'Candidates'} {number(progress.candidates)}</span>
            {progress.phase === 'generate' && progress.slot && <span>{getSlotName(gameNames, progress.slot, locale)}</span>}
            {progress.phase === 'search' && progress.computed !== undefined && <>
              <span>{chs ? '已计算' : 'Evaluated'} {compact(progress.computed)}</span><span>{chs ? '已剪枝' : 'Pruned'} {compact(progress.skipped ?? 0)}</span><span>{chs ? '剩余' : 'Remaining'} {compact(Math.max(0, progress.remaining ?? 0))}</span>
            </>}
          </> : result ? <>
            {result.computed !== undefined && <span>{chs ? '已计算' : 'Evaluated'} {compact(result.computed)}</span>}
            {result.skipped !== undefined && <span>{chs ? '剪枝跳过' : 'Pruned'} {compact(result.skipped)}</span>}
            <span>{number(result.candidates)} {chs ? '件候选' : 'candidates'}</span><span>{result.patterns} {chs ? '种套装组合' : 'set patterns'}</span>
          </> : null}
        </div>
      </details>
    </section>
  )
  const stats = result?.stats
  const element = base ? gameNames?.characters[base.live.character.key]?.element : undefined
  const statRows: Array<[string, number | undefined, boolean]> = stats ? [
    ['hp', stats.hp, false], ['atk', stats.atk, false], ['def', stats.def, false], ['eleMas', stats.eleMas, false],
    ['enerRech_', stats.enerRech_, true], ['critRate_', stats.uncappedCritRate_ ?? stats.critRate_, true], ['critDMG_', stats.critDMG_, true],
    ...(element ? [[`${element}_dmg_`, stats[`${element}_dmg_` as keyof typeof stats] as number, true] as [string, number, boolean]] : []),
    ['all_dmg_', stats.all_dmg_, true],
  ] : []
  return <div className="space-y-4">
    <div className="sticky top-0 z-10 bg-giao-card pb-3 border-b border-giao-hairline flex flex-wrap items-end justify-between gap-3">
      <label className="space-y-1 text-xs text-giao-text-secondary">
        <span className="block">{chs ? '套装范围' : 'Set scope'}</span>
        <select aria-label={chs ? '极限面板套装范围' : 'Extreme panel set scope'} value={scope} disabled={busy} onChange={e => setScope(e.target.value as typeof scope)} className="h-8 px-2 rounded-lg border border-giao-hairline-strong bg-giao-input text-giao-text">
          <option value="equipped">{chs ? '固定当前套装组合' : 'Keep current set combination'}</option>
          <option value="filters">{chs ? '按筛选条件选择套装' : 'Choose sets using current filters'}</option>
        </select>
      </label>
      <div className="flex items-center gap-2">
        
        <button type="button" disabled={!base || busy} onClick={() => void run()} className="h-8 px-3 rounded-lg amg-primary-btn text-xs font-medium cursor-pointer disabled:opacity-40">{chs ? '开始极限模拟' : 'Simulate extreme panel'}</button>
      </div>
    </div>
    <p className="text-xs leading-relaxed text-giao-text-muted">{scope === 'equipped'
      ? (chs ? '固定打开对比时这套配装的套装组合，重新搜索极限主、副词条。' : 'Keep the set combination of the build opened for comparison and search for optimal main stats and substats.')
      : (chs ? '在「筛选与求解结果」允许的套装范围内搜索极限配装。' : 'Search virtual builds within the sets allowed by your optimization filters.')}</p>
    {progressCard}
    <details className="giao-simulation-rules"><summary>{chs ? '极限模拟规则与计算口径' : 'Simulation rules and calculation basis'}</summary><p className="text-xs leading-relaxed text-giao-text-muted">{chs
      ? '五星 +20、四词条起手、每档取最大值，五件共45份副词条；主副词条不重复，每项最多6份。两种模式都沿用当前伤害模式、模拟项目、队伍、武器、反应与 Buff，以及「筛选与求解结果」中的主词条和属性限制。'
      : 'Five-star +20 artifacts, four initial substats and maximum rolls: 45 total rolls, up to 6 per stat per piece, with no main/substat conflict. Both modes use your current damage mode, targets, team, weapon, reactions, buffs, main-stat filters and stat constraints.'}</p></details>
    <p className="text-xs text-giao-accent">{chs ? '套装效果按已选触发条件计算；结果为虚拟配装，用于查看理论上限。' : 'Set effects use your selected activation conditions. Results are virtual builds for theoretical comparison.'}</p>
    {stopped && <p role="status" className="text-xs text-giao-text-muted">{chs ? '已停止，可重新开始模拟。' : 'Stopped. You can start a new simulation.'}</p>}
    {error && <p role="alert" className="text-xs text-giao-negative">{localizeRuntimeError(error, locale)}</p>}
    {result && <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 py-4 border-y border-giao-hairline text-xs">
        {[
          [chs ? `当前${damageModeLabel}` : `Current ${damageModeLabel}`, number(result.originalValue), 'text-giao-text'],
          [chs ? `极限${damageModeLabel}` : `Extreme ${damageModeLabel}`, number(result.value), 'text-giao-silver'],
          [chs ? '相比当前' : 'Change', gain === null ? '—' : `${gain >= 0 ? '+' : ''}${gain.toFixed(1)}%`, gain === null || Math.abs(gain) < 0.05 ? 'text-giao-text' : gain > 0 ? 'text-giao-positive' : 'text-giao-negative'],
          [chs ? '当前伤害达成率' : 'Current / extreme damage', result.value > 0 ? `${(result.originalValue / result.value * 100).toFixed(1)}%` : '—', 'text-giao-text'],
        ].map(([label, value, tone]) => <div key={label} className="space-y-1"><span className="text-giao-text-muted">{label}</span><div className={`giao-num text-base font-medium ${tone}`}>{value}</div></div>)}
      </div>
      <div className="grid grid-cols-3 md:grid-cols-7 gap-x-4 gap-y-3 text-xs">
        {statRows.map(([key, value, pct]) => <div key={key} className="space-y-1"><div className="text-giao-text-muted">{key === 'all_dmg_' ? (chs ? '全伤害加成' : 'All DMG Bonus') : getStatName(gameNames, key, locale)}</div><div className="giao-num text-giao-text">{value === undefined ? '—' : pct ? `${(value * 100).toFixed(1)}%` : number(value)}</div></div>)}
      </div>
      <h3 className="text-sm font-medium pt-2">{chs ? '极限配装与词条分配' : 'Virtual artifacts and roll allocation'}</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        {result.artifacts.map(a => <div key={a.slotKey} className="min-w-0 p-3 rounded-xl border border-giao-hairline bg-giao-panel text-xs space-y-2">
          <div className="flex items-center gap-2"><img src={safeArtifactIcon(a.setKey, a.slotKey)} alt="" className="size-10 object-contain" /><div className="min-w-0"><div className="font-medium">{getSlotName(gameNames, a.slotKey, locale)} · +20</div><div className="truncate text-giao-text-muted" title={getSetName(gameNames, a.setKey, locale)}>{getSetName(gameNames, a.setKey, locale)}</div></div></div>
          <div className="flex items-baseline justify-between gap-1 text-giao-silver"><span className="truncate" title={getStatName(gameNames, a.mainStatKey, locale)}>{getShortStatName(gameNames, a.mainStatKey, locale)}</span><span className="giao-num shrink-0">{formatStatValue(a.mainStatKey, getMainStatValue(a.mainStatKey, 5, 20), true)}</span></div>
          <ul className="border-t border-giao-hairline pt-2 space-y-1.5">
            {a.substats.map(s => {
              const upgrades = Math.max(0, s.rolls.length - 1)
              const badgeTone =
                upgrades >= 4
                  ? 'bg-giao-silver/12 text-giao-text border-giao-silver/40 font-medium'
                  : upgrades >= 1
                    ? 'bg-giao-silver/7 text-giao-silver border-giao-hairline-strong'
                    : 'bg-giao-card text-giao-text-muted border-giao-hairline'
              return (
                <li key={s.key} className="flex items-center justify-between gap-1.5">
                  <div className="min-w-0 flex items-center gap-1.5">
                    <span className="truncate text-giao-text-secondary">{getStatName(gameNames, s.key, locale)}</span>
                    <span
                      className={`px-1 rounded border text-xs leading-4 giao-num shrink-0 ${badgeTone}`}
                      title={chs ? `初始1份 + 强化${upgrades}次` : `Initial 1 + ${upgrades} upgrades`}
                    >
                      +{upgrades}
                    </span>
                  </div>
                  <span className="giao-num shrink-0 text-giao-text">{formatStatValue(s.key, s.accurateValue ?? s.value)}</span>
                </li>
              )
            })}
          </ul>
        </div>)}
      </div>
    </>}
  </div>
}
