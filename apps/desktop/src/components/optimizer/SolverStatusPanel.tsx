import React, { useEffect, useRef, useState } from 'react'
import { ChevronDown, Square, TrendingUp } from 'lucide-react'
import type { UiLocale } from '@giao/go-bridge'
import { localizeRuntimeError } from '../../i18n/runtimeMessages'

export function SolverStatusPanel({ running, progress, result, locale, onCancel, compact = false, justDone = false }: {
  running: boolean
  progress: { total: number; remaining: number; computed: number; skipped: number } | null
  result: { elapsedMs: number; baselineValue: number | null } | null
  locale: UiLocale; onCancel: () => Promise<void>
  /** Command-strip mode: heading + hairline progress only; details move to the tooltip. */
  compact?: boolean
  /** Set for a moment when a solve has just landed; the status dot pings once (081 motion). */
  justDone?: boolean
}) {
  const chs = locale === 'chs', started = useRef(Date.now())
  const [elapsed, setElapsed] = useState(0), [stopping, setStopping] = useState(false), [error, setError] = useState('')
  useEffect(() => {
    setError(''); setStopping(false)
    if (!running) return
    started.current = Date.now(); setElapsed(0)
    const timer = setInterval(() => setElapsed(Date.now() - started.current), 250)
    return () => clearInterval(timer)
  }, [running])
  const ratio = progress && progress.total > 0 ? Math.max(0, Math.min(running ? 0.99 : 1, (progress.total - progress.remaining) / progress.total)) : null
  const baselineText = result ? (result.baselineValue === null ? (chs ? '当前配装无可计算基准' : 'No current-build baseline') : `${chs ? '当前配装基准' : 'Current-build baseline'} ${Math.round(result.baselineValue).toLocaleString()}`) : (chs ? '进度按已处理搜索空间统计' : 'Progress tracks processed search space')
  const countersText = progress ? `${chs ? '已计算' : 'Evaluated'} ${progress.computed.toLocaleString()} · ${chs ? '已剪枝' : 'Pruned'} ${progress.skipped.toLocaleString()} · ${chs ? '剩余' : 'Remaining'} ${progress.remaining.toLocaleString()}` : ''
  return <section className="giao-search-panel" data-running={running || undefined} data-stopped={(!running && !result) || undefined} data-just-done={(justDone && !running) || undefined} title={compact ? [baselineText, countersText].filter(Boolean).join('\n') : undefined} aria-label={chs ? '圣遗物求解状态' : 'Artifact optimization status'}>
    <div className="giao-search-heading"><div><TrendingUp className="w-4 h-4 text-giao-accent shrink-0" /><span role="status">{running ? (chs ? '正在搜索圣遗物配装' : 'Searching artifact builds') : result ? (chs ? '求解完成' : 'Optimization complete') : (chs ? '已停止' : 'Stopped')}</span><span className="giao-num text-giao-text-muted">{chs ? '已用时' : 'Elapsed'} {((running ? elapsed : result?.elapsedMs ?? elapsed) / 1000).toFixed(1)} s</span></div>
      {running && <button className="giao-search-stop" type="button" disabled={stopping} onClick={async () => { if (stopping) return; setStopping(true); try { await onCancel() } catch (e) { setError(String(e)); setStopping(false) } }}><Square className="w-3 h-3" />{stopping ? (chs ? '正在停止…' : 'Stopping…') : (chs ? '停止' : 'Stop')}</button>}
    </div>
    {ratio !== null && <div role="progressbar" aria-label={chs ? '圣遗物搜索进度' : 'Artifact search progress'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(ratio * 100)} aria-valuetext={chs ? '已处理搜索空间，不表示剩余时间' : 'Processed search space, not a time estimate'} className="giao-search-track"><div style={{ transform: `scaleX(${ratio})` }} /></div>}
    {!compact && <details className="giao-search-details"><summary><span>{baselineText}</span><span>{chs ? '计算详情' : 'Calculation details'}<ChevronDown className="w-3 h-3" /></span></summary>{progress && <div className="giao-search-counters giao-num"><span>{chs ? '已计算' : 'Evaluated'} {progress.computed.toLocaleString()}</span><span>{chs ? '已剪枝' : 'Pruned'} {progress.skipped.toLocaleString()}</span><span>{chs ? '剩余' : 'Remaining'} {progress.remaining.toLocaleString()}</span></div>}</details>}
    {error && <p role="alert" className="text-xs text-giao-negative">{localizeRuntimeError(error, locale)}</p>}
  </section>
}
