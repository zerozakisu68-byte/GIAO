import React from 'react'
import type { UiLocale } from '@giao/go-bridge'

/**
 * Which artifacts a comparison tool starts from. The toolbar's 分析 menu compares the build the
 * character wears now; the results page's 对比工具 compares the selected result (#N).
 */
export type CompareSource = { kind: 'current' } | { kind: 'result'; rank: number }

export const CURRENT_BUILD_SOURCE: CompareSource = { kind: 'current' }

export function compareSourceLabel(source: CompareSource, locale: UiLocale): string {
  if (source.kind === 'result') return locale === 'chs' ? `方案 #${source.rank}` : `Result #${source.rank}`
  return locale === 'chs' ? '当前配装' : 'Current build'
}

/** "基于当前配装" / "基于方案 #1": the caption both compare menus show above their tools. */
export function compareSourceCaption(source: CompareSource, locale: UiLocale): string {
  return locale === 'chs' ? `基于${compareSourceLabel(source, locale)}` : `Based on ${compareSourceLabel(source, locale).replace(/^C/, 'c')}`
}

/** Header chip in every comparison modal, so the baseline is never ambiguous. */
export function CompareSourceBadge({ source, locale }: { source: CompareSource; locale: UiLocale }) {
  return (
    <span className="compare-source-badge giao-num" data-kind={source.kind}>
      {locale === 'chs' ? '基准：' : 'Baseline: '}
      {compareSourceLabel(source, locale)}
    </span>
  )
}
