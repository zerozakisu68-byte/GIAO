import React from 'react'
import type { ElementKey, LiveTeamSnapshotResponse, UiLocale } from '@giao/go-bridge'

/** Result builds, live snapshots and saved-build sheets all carry the engine's EvaluatedStats. */
export type StripStats = LiveTeamSnapshotResponse['stats']

export interface StripCell {
  key: string
  label: string
  value: string
  /** Signed change vs the baseline, already formatted; null = no baseline, '—' = below display precision. */
  delta: string | null
  tone: 'up' | 'down' | 'flat' | null
}

const ELEMENT_DMG_LABEL: Record<ElementKey, { chs: string; en: string }> = {
  pyro: { chs: '火元素伤害', en: 'Pyro DMG' },
  hydro: { chs: '水元素伤害', en: 'Hydro DMG' },
  electro: { chs: '雷元素伤害', en: 'Electro DMG' },
  cryo: { chs: '冰元素伤害', en: 'Cryo DMG' },
  anemo: { chs: '风元素伤害', en: 'Anemo DMG' },
  geo: { chs: '岩元素伤害', en: 'Geo DMG' },
  dendro: { chs: '草元素伤害', en: 'Dendro DMG' },
}

function groupInt(n: number): string {
  return Math.round(n).toLocaleString('en-US')
}

/**
 * 098: eight stats of a result build with their change vs a baseline (current build or a saved build).
 * Flat stats compare at whole units; percent stats compare at 0.1 percentage points.
 */
export function computeStripCells(
  stats: StripStats,
  base: StripStats | null | undefined,
  mainElement: ElementKey,
  locale: UiLocale,
): StripCell[] {
  const chs = locale === 'chs'
  const crit = (s: StripStats) => s.uncappedCritRate_ ?? s.critRate_
  const eleKey = `${mainElement}_dmg_`
  const rows: Array<{ key: string; chs: string; en: string; pick: (s: StripStats) => number; pct: boolean }> = [
    { key: 'hp', chs: '生命值', en: 'HP', pick: (s) => s.hp, pct: false },
    { key: 'atk', chs: '攻击力', en: 'ATK', pick: (s) => s.atk, pct: false },
    { key: 'def', chs: '防御力', en: 'DEF', pick: (s) => s.def, pct: false },
    { key: 'eleMas', chs: '元素精通', en: 'EM', pick: (s) => s.eleMas, pct: false },
    { key: 'enerRech_', chs: '充能效率', en: 'ER', pick: (s) => s.enerRech_, pct: true },
    { key: 'critRate_', chs: '暴击率', en: 'CRIT Rate', pick: crit, pct: true },
    { key: 'critDMG_', chs: '暴击伤害', en: 'CRIT DMG', pick: (s) => s.critDMG_, pct: true },
    { key: eleKey, ...ELEMENT_DMG_LABEL[mainElement], pick: (s) => (s as unknown as Record<string, number | undefined>)[eleKey] ?? 0, pct: true },
  ]
  return rows.map((row) => {
    const v = row.pick(stats)
    const value = row.pct ? `${(v * 100).toFixed(1)}%` : groupInt(v)
    if (!base) return { key: row.key, label: chs ? row.chs : row.en, value, delta: null, tone: null }
    const raw = v - row.pick(base)
    const shown = row.pct ? Math.round(raw * 1000) / 10 : Math.round(raw)
    if (shown === 0) return { key: row.key, label: chs ? row.chs : row.en, value, delta: '—', tone: 'flat' }
    const magnitude = row.pct ? Math.abs(shown).toFixed(1) : groupInt(Math.abs(shown))
    return {
      key: row.key,
      label: chs ? row.chs : row.en,
      value,
      delta: `${shown > 0 ? '+' : '−'}${magnitude}`,
      tone: shown > 0 ? 'up' : 'down',
    }
  })
}

export function ResultStatsStrip({
  stats,
  base,
  baseLabel,
  mainElement,
  locale,
}: {
  stats: StripStats
  base: StripStats | null | undefined
  /** Shown when the baseline is a saved build rather than the current one. */
  baseLabel?: string
  mainElement: ElementKey
  locale: UiLocale
}) {
  const cells = computeStripCells(stats, base, mainElement, locale)
  return (
    <div className="result-stats-strip giao-num" data-has-base={base ? 'true' : undefined}>
      {cells.map((cell) => (
        <div key={cell.key} className="result-stats-cell" data-stat={cell.key}>
          <span className="result-stats-label">{cell.label}</span>
          <span className="result-stats-value">{cell.value}</span>
          {cell.delta !== null && (
            <span className="result-stats-delta" data-tone={cell.tone ?? undefined}>
              {cell.delta}
            </span>
          )}
        </div>
      ))}
      {base && baseLabel && <span className="result-stats-base">{baseLabel}</span>}
    </div>
  )
}
