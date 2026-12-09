import React from 'react'
import type { GameNamesBundle, UiLocale } from '@giao/go-bridge'
import { RollingNumber } from '../common/RollingNumber'
import { getSetName, safeArtifactIcon } from '../../utils/gameDisplay'

/** Display rounding only; the engine values remain untouched. */
export function BuildGain({ percent, label }: { percent: number; label: string }) {
  if (!Number.isFinite(percent)) return null
  const rounded = Number(percent.toFixed(1))
  const tone = rounded === 0 ? 'text-giao-text-secondary' : rounded > 0 ? 'text-giao-positive' : 'text-giao-negative'
  return (
    <span className={`result-build-gain ${tone}`}>
      <span className="giao-num font-medium">{rounded > 0 ? '+' : ''}{rounded.toFixed(1)}%</span>
      <span>{label}</span>
    </span>
  )
}

/**
 * 098 result hero: rank label, the one 64px number, the gain vs the current build and the
 * build's two actions. #2+ (picked from the list) say how far they sit below #1.
 */
export function ResultBuildSummary({
  rank,
  value,
  deltaPercent,
  baselineValue,
  bestValue,
  compareValue,
  compareLabel,
  locale,
  actions,
}: {
  rank: number
  value: number
  deltaPercent: number | null
  /** Engine value of the current build (null when nothing is equipped). */
  baselineValue: number | null
  bestValue: number
  compareValue?: number
  compareLabel?: string
  locale: UiLocale
  actions?: React.ReactNode
}) {
  const chs = locale === 'chs'
  const gapToBest = rank > 1 && bestValue > 0 ? Math.abs(Math.round((value / bestValue - 1) * 1000) / 10) : null
  const pct = deltaPercent !== null && Number.isFinite(deltaPercent) ? Number(deltaPercent.toFixed(1)) : null
  return (
    <div className="result-build-summary result-hero-head" data-rank={rank}>
      <div className="min-w-0">
        <div className="result-hero-label">
          <span className="result-build-rank giao-num">#{rank}</span>
          <span>{rank === 1 ? (chs ? '推荐配装' : 'Recommended build') : chs ? '备选配装' : 'Alternative build'}</span>
          {gapToBest !== null && (
            <span className="result-hero-gap giao-num">
              {chs ? `比 #1 低 ${gapToBest.toFixed(1)}%` : `${gapToBest.toFixed(1)}% below #1`}
            </span>
          )}
        </div>
        <div className="result-hero-values">
          <strong className="result-build-damage giao-num giao-silver-text">
            <RollingNumber value={value} />
          </strong>
          <div className="result-hero-gain">
            {pct !== null && (
              <span className="result-hero-pct giao-num" data-tone={pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat'}>
                {pct > 0 ? '+' : pct < 0 ? '−' : '±'}
                {Math.abs(pct).toFixed(1)}%
              </span>
            )}
            <span className="result-hero-current giao-num">
              {baselineValue !== null && baselineValue > 0
                ? chs
                  ? `当前 ${Math.round(baselineValue).toLocaleString('en-US')}`
                  : `Current ${Math.round(baselineValue).toLocaleString('en-US')}`
                : chs
                  ? '当前未穿戴可比较的配装'
                  : 'No current build to compare'}
            </span>
            {compareValue !== undefined && compareValue > 0 && (
              <BuildGain percent={(value / compareValue - 1) * 100} label={compareLabel ?? (chs ? '相比已保存基准' : 'vs saved baseline')} />
            )}
          </div>
        </div>
      </div>
      {actions && <div className="result-hero-actions">{actions}</div>}
    </div>
  )
}

/** Current (silver) vs the selected result (teal light). Hidden without a current build. */
export function ResultGainBar({ value, baselineValue, locale }: { value: number; baselineValue: number | null; locale: UiLocale }) {
  if (baselineValue === null || !(baselineValue > 0) || !(value > 0)) return null
  const max = Math.max(value, baselineValue)
  const current = (baselineValue / max) * 100
  const result = (value / max) * 100
  return (
    <div
      className="result-gain-bar"
      role="img"
      aria-label={
        locale === 'chs'
          ? `当前 ${Math.round(baselineValue).toLocaleString('en-US')}，方案 ${Math.round(value).toLocaleString('en-US')}`
          : `Current ${Math.round(baselineValue).toLocaleString('en-US')}, result ${Math.round(value).toLocaleString('en-US')}`
      }
    >
      <i className="result-gain-bar-result" style={{ width: `${result}%` }} />
      <i className="result-gain-bar-current" style={{ width: `${current}%` }} />
    </div>
  )
}

/** Set icon + name + piece count; 2pc+ bright, singles muted. */
export function ResultSetsRow({ setCounts, gameNames, locale }: { setCounts: Partial<Record<string, number>>; gameNames: GameNamesBundle | null; locale: UiLocale }) {
  const entries = Object.entries(setCounts)
    .filter(([, n]) => (n ?? 0) > 0)
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
  if (entries.length === 0) return null
  return (
    <div className="result-build-sets result-hero-sets">
      {entries.map(([key, n]) => (
        <span key={key} data-minor={(n ?? 0) < 2 ? 'true' : undefined}>
          <img src={safeArtifactIcon(key, 'flower')} alt="" />
          {getSetName(gameNames, key, locale)}
          <em className="giao-num">×{n}</em>
        </span>
      ))}
    </div>
  )
}
