import React from 'react'
import { allArtifactSlotKeys, type ArtifactSlotKey, type GameNamesBundle, type ICachedArtifact, type UiLocale } from '@giao/go-bridge'
import { getSetName, getSlotName, safeArtifactIcon } from '../../utils/gameDisplay'

export interface AlternativeBuild {
  rank: number
  targetValue: number
  artifactIds: Record<ArtifactSlotKey, string>
  setCounts: Partial<Record<string, number>>
}

/** Percent below the best build, rounded for display (−0.5%). */
export function formatGapToBest(value: number, best: number): string {
  if (!(best > 0)) return '—'
  const gap = Math.round((value / best - 1) * 1000) / 10
  if (gap === 0) return '±0.0%'
  return `${gap > 0 ? '+' : '−'}${Math.abs(gap).toFixed(1)}%`
}

export function summarizeSets(setCounts: Partial<Record<string, number>>, gameNames: GameNamesBundle | null, locale: UiLocale): string {
  const parts = Object.entries(setCounts)
    .filter(([, n]) => (n ?? 0) >= 2)
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
    .map(([key, n]) => `${getSetName(gameNames, key, locale)} ×${n}`)
  return parts.length > 0 ? parts.join(' · ') : locale === 'chs' ? '散件' : 'Rainbow'
}

/**
 * 098: every result except the one shown in the hero, as quiet rows. Pieces identical to the
 * selected build are greyed so only the differences read. Clicking a row selects it.
 */
export function ResultAlternativesList({
  builds,
  selectedRank,
  onSelect,
  artById,
  gameNames,
  locale,
  renderApply,
  tools,
}: {
  builds: readonly AlternativeBuild[]
  selectedRank: number
  onSelect: (rank: number) => void
  artById: ReadonlyMap<string, ICachedArtifact>
  gameNames: GameNamesBundle | null
  locale: UiLocale
  renderApply: (build: AlternativeBuild) => React.ReactNode
  tools?: React.ReactNode
}) {
  const chs = locale === 'chs'
  const selected = builds.find((b) => b.rank === selectedRank) ?? builds[0]
  const best = builds[0]?.targetValue ?? 0
  const rows = builds.filter((b) => b.rank !== selected?.rank)
  if (rows.length === 0) return tools ? <div className="result-alt-head"><div className="result-alt-tools">{tools}</div></div> : null
  const worst = rows[rows.length - 1]
  const spread = worst && best > 0 ? Math.abs(Math.round((worst.targetValue / best - 1) * 1000) / 10) : null
  return (
    <section className="result-alternatives" aria-label={chs ? '其他方案' : 'Other results'}>
      <div className="result-alt-head">
        <h3>
          {chs ? '其他方案' : 'Other results'}
          {spread !== null && (
            <span className="giao-num">{chs ? `与 #1 相差不超过 ${spread.toFixed(1)}%` : `within ${spread.toFixed(1)}% of #1`}</span>
          )}
        </h3>
        {tools && <div className="result-alt-tools">{tools}</div>}
      </div>
      <ol className="result-alt-list">
        {rows.map((b) => (
          <li key={b.rank} className="result-alt-row">
            <button
              type="button"
              className="result-alt-select"
              onClick={() => onSelect(b.rank)}
              aria-label={chs ? `查看方案 #${b.rank}` : `View result #${b.rank}`}
            >
              <span className="result-alt-rank giao-num">#{b.rank}</span>
              <span className="result-alt-value giao-num">{Math.round(b.targetValue).toLocaleString('en-US')}</span>
              <span className="result-alt-gap giao-num">{formatGapToBest(b.targetValue, best)}</span>
              <span className="result-alt-pieces" aria-hidden="true">
                {allArtifactSlotKeys.map((slot) => {
                  const art = artById.get(b.artifactIds[slot])
                  const same = selected ? selected.artifactIds[slot] === b.artifactIds[slot] : false
                  return art ? (
                    <img
                      key={slot}
                      src={safeArtifactIcon(art.setKey, art.slotKey)}
                      alt=""
                      title={`${getSlotName(gameNames, slot, locale)} · ${getSetName(gameNames, art.setKey, locale)}${same ? (chs ? '（相同）' : ' (same)') : ''}`}
                      data-same={same ? 'true' : undefined}
                    />
                  ) : (
                    <span key={slot} className="result-alt-missing" />
                  )
                })}
              </span>
              <span className="result-alt-sets">{summarizeSets(b.setCounts, gameNames, locale)}</span>
            </button>
            <div className="result-alt-apply">{renderApply(b)}</div>
          </li>
        ))}
      </ol>
    </section>
  )
}
