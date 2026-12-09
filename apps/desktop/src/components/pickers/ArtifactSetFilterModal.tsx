import React, { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Layers, Search, X } from 'lucide-react'
import {
  allArtifactSetKeys,
  allArtifactSlotKeys,
  type ArtifactSetKey,
  type ArtifactSlotKey,
  type GameNamesBundle,
  type ICachedArtifact,
  type UiLocale,
} from '@giao/go-bridge'
import { getSetName, safeArtifactIcon } from '../../utils/gameDisplay'
import { useEscapeClose } from '../../utils/useEscapeClose'

const SLOT_SHORT_LABEL: Record<ArtifactSlotKey, { chs: string; en: string }> = {
  flower: { chs: '花', en: 'F' },
  plume: { chs: '羽', en: 'P' },
  sands: { chs: '沙', en: 'S' },
  goblet: { chs: '杯', en: 'G' },
  circlet: { chs: '冠', en: 'C' },
}

interface ArtifactSetFilterModalProps {
  open: boolean
  locale: UiLocale
  gameNames: GameNamesBundle | null
  artifacts: ICachedArtifact[]
  mode?: 'multi' | 'single'
  selectedSets: ArtifactSetKey[]
  onChange: (next: ArtifactSetKey[]) => void
  selectedSingle?: ArtifactSetKey | ''
  onSelectSingle?: (setKey: ArtifactSetKey | '') => void
  allowClearSingle?: boolean
  clearSingleLabel?: string
  title?: string
  recommendedSets?: ArtifactSetKey[]
  onClose: () => void
}

export function ArtifactSetFilterModal({
  open,
  locale,
  gameNames,
  artifacts,
  mode = 'multi',
  selectedSets,
  onChange,
  selectedSingle = '',
  onSelectSingle,
  allowClearSingle = false,
  clearSingleLabel,
  title,
  recommendedSets,
  onClose,
}: ArtifactSetFilterModalProps) {
  const [query, setQuery] = useState('')
  const [onlyOwned, setOnlyOwned] = useState(false)
  const [sortByOwned, setSortByOwned] = useState(true)

  const setCounts = useMemo(() => {
    const map = new Map<
      ArtifactSetKey,
      { total: number; bySlot: Record<ArtifactSlotKey, number> }
    >()
    for (const a of artifacts) {
      let rec = map.get(a.setKey)
      if (!rec) {
        rec = {
          total: 0,
          bySlot: { flower: 0, plume: 0, sands: 0, goblet: 0, circlet: 0 },
        }
        map.set(a.setKey, rec)
      }
      rec.total += 1
      rec.bySlot[a.slotKey] += 1
    }
    return map
  }, [artifacts])

  const { fiveStarSets, fourStarSets } = useMemo(() => {
    const q = query.trim().toLowerCase()
    const five: ArtifactSetKey[] = []
    const four: ArtifactSetKey[] = []
    const mergedSetKeys = Array.from(
      new Set<ArtifactSetKey>([
        ...allArtifactSetKeys,
        ...((Object.keys(gameNames?.artifactSets ?? {}) as ArtifactSetKey[]) ?? []),
      ])
    )

    for (const sk of mergedSetKeys) {
      const meta = gameNames?.artifactSets[sk]
      const owned = setCounts.get(sk)?.total ?? 0
      if (onlyOwned && owned === 0) continue

      if (q) {
        const chs = (meta?.chs ?? sk).toLowerCase()
        const en = (meta?.en ?? sk).toLowerCase()
        const effChs = Object.values(meta?.setEffects?.chs ?? {}).join(' ').toLowerCase()
        const effEn = Object.values(meta?.setEffects?.en ?? {}).join(' ').toLowerCase()
        if (
          !chs.includes(q) &&
          !en.includes(q) &&
          !sk.toLowerCase().includes(q) &&
          !effChs.includes(q) &&
          !effEn.includes(q)
        ) {
          continue
        }
      }

      const maxR = meta?.maxRarity ?? 5
      if (maxR >= 5) five.push(sk)
      else four.push(sk)
    }

    const sortFn = (a: ArtifactSetKey, b: ArtifactSetKey) => {
      if (sortByOwned) {
        const diff = (setCounts.get(b)?.total ?? 0) - (setCounts.get(a)?.total ?? 0)
        if (diff !== 0) return diff
      }
      return getSetName(gameNames, a, locale).localeCompare(
        getSetName(gameNames, b, locale),
        locale === 'chs' ? 'zh-CN' : 'en'
      )
    }
    five.sort(sortFn)
    four.sort(sortFn)
    return { fiveStarSets: five, fourStarSets: four }
  }, [gameNames, query, onlyOwned, sortByOwned, setCounts, locale])

  useEscapeClose(open, onClose)

  if (!open) return null

  const isSingle = mode === 'single'
  const selectedSet = new Set(isSingle ? (selectedSingle ? [selectedSingle] : []) : selectedSets)

  const handleCardClick = (sk: ArtifactSetKey) => {
    if (isSingle) {
      onSelectSingle?.(sk)
      onClose()
      return
    }
    if (selectedSet.has(sk)) {
      onChange(selectedSets.filter((x) => x !== sk))
    } else {
      onChange([...selectedSets, sk])
    }
  }

  const renderSetCard = (sk: ArtifactSetKey) => {
    const meta = gameNames?.artifactSets[sk]
    const maxR = meta?.maxRarity ?? 5
    const rarities = meta?.rarities ?? [maxR]
    const counts = setCounts.get(sk)
    const active = selectedSet.has(sk)

    const topBar =
      maxR >= 5
        ? 'bg-giao-rarity-5/60'
        : maxR === 4
          ? 'bg-giao-rarity-4/75'
          : 'bg-giao-rarity-3/70'
    const starColor =
      maxR >= 5
        ? 'text-giao-rarity-5'
        : maxR === 4
          ? 'text-giao-rarity-4'
          : 'text-giao-rarity-3'

    return (
      <button
        key={sk}
        type="button"
        onClick={() => handleCardClick(sk)}
        className={`text-left rounded-xl border overflow-hidden flex flex-col transition-colors cursor-pointer ${
          active
            ? 'border-giao-primary/75 ring-1 ring-giao-primary/35 bg-giao-card-hover'
            : 'border-giao-hairline bg-giao-card hover:border-giao-hairline-strong hover:bg-giao-card-hover'
        }`}
      >
        <div className={`h-[2px] w-full shrink-0 ${topBar}`} />
        <div className="p-3 flex items-center gap-2.5 w-full">
          <img
            src={safeArtifactIcon(sk, 'flower')}
            alt={sk}
            className="w-11 h-11 rounded-lg object-contain bg-giao-input border border-giao-hairline p-0.5 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-medium text-giao-text truncate">
                {getSetName(gameNames, sk, locale)}
              </span>
              <span
                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                  active
                    ? 'bg-giao-primary border-giao-primary text-giao-primary-ink'
                    : 'border-giao-hairline-strong'
                }`}
              >
                {active && <Check className="w-3 h-3 stroke-[3]" />}
              </span>
            </div>
            <div className="text-xs font-medium mt-0.5 flex items-center gap-1.5">
              <span className={starColor}>{rarities.map((r) => `${r}★`).join(' ')}</span>
              <span className="text-giao-text-muted">·</span>
              <span className="text-giao-text-secondary giao-num tabular-nums">
                {locale === 'chs' ? `库内 ${counts?.total ?? 0} 件` : `${counts?.total ?? 0} owned`}
              </span>
            </div>
            <div className="flex items-center gap-1 mt-1.5">
              {allArtifactSlotKeys.map((slot) => {
                const cnt = counts?.bySlot[slot] ?? 0
                return (
                  <span
                    key={slot}
                    className={`px-1.5 py-0.5 rounded text-xs leading-none giao-num tabular-nums font-medium ${
                      cnt > 0
                        ? 'bg-giao-silver/7 text-giao-text border border-giao-hairline-strong'
                        : 'bg-giao-input text-giao-text-muted border border-giao-hairline'
                    }`}
                  >
                    {SLOT_SHORT_LABEL[slot][locale]} {cnt}
                  </span>
                )
              })}
            </div>
          </div>
        </div>
      </button>
    )
  }

  return createPortal(
    <div
      className="giao-modal-backdrop fixed inset-0 z-[60] backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        // Nested under compare/modals: don't bubble to parent backdrop close.
        e.stopPropagation()
        onClose()
      }}
    >
      <div
        className="giao-modal-panel w-full max-w-6xl max-h-[88vh] min-h-0 rounded-xl bg-giao-canvas border border-giao-hairline-strong shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-5 py-3.5 border-b border-giao-hairline flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-semibold text-sm text-giao-text">
            <Layers className="w-4 h-4 text-giao-silver" />
            <span>
              {title ??
                (isSingle
                  ? locale === 'chs'
                    ? '选择圣遗物套装（5★ 置顶）'
                    : 'Select Artifact Set (5★ First)'
                  : locale === 'chs'
                    ? '圣遗物库套装筛选（5★ 置顶 · 支持多选）'
                    : 'Filter Artifacts by Set (5★ First · Multi-Select)')}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {isSingle ? (
              <>
                {allowClearSingle && selectedSingle && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSingle?.('')
                      onClose()
                    }}
                    className="h-8 px-3 rounded-lg bg-giao-card border border-giao-hairline hover:border-giao-hairline-strong text-giao-text text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    {clearSingleLabel ?? (locale === 'chs' ? '清空（默认）' : 'Clear')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label={locale === 'chs' ? '关闭' : 'Close'}
                  className="p-1.5 rounded-lg hover:bg-giao-card-hover text-giao-text-muted hover:text-giao-text cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </>
            ) : (
              <>
                {selectedSets.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onChange([])}
                    className="h-8 px-3 rounded-lg bg-giao-card border border-giao-hairline hover:border-giao-hairline-strong text-giao-text text-xs font-medium flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    {locale === 'chs' ? '清空（全部套装）' : 'Clear (All Sets)'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="h-8 px-3 rounded-lg amg-primary-btn text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Check className="w-3.5 h-3.5" />
                  {locale === 'chs'
                    ? `完成 (${selectedSets.length === 0 ? '全部' : `${selectedSets.length} 套`})`
                    : `Done (${selectedSets.length === 0 ? 'All' : selectedSets.length})`}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Search & Filter Controls */}
        <div className="shrink-0 px-5 py-3 border-b border-giao-hairline bg-giao-panel flex flex-wrap items-center gap-3 text-xs">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-giao-text-muted absolute left-3 top-2.5" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                locale === 'chs'
                  ? '搜索套装名称或套装效果关键词（如 绝缘 / 精通 / 暴击）...'
                  : 'Search set name or bonus effect...'
              }
              className="w-full pl-8 pr-3 py-2 rounded-lg bg-giao-input border border-giao-hairline-strong text-giao-text placeholder:text-giao-text-muted outline-none focus:border-giao-primary"
            />
          </div>
          <label className="flex items-center gap-1.5 text-giao-text-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={onlyOwned}
              onChange={(e) => setOnlyOwned(e.target.checked)}
              className="accent-giao-primary"
            />
            <span>{locale === 'chs' ? '仅看库内已有套装' : 'Owned Sets Only'}</span>
          </label>
          <label className="flex items-center gap-1.5 text-giao-text-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={sortByOwned}
              onChange={(e) => setSortByOwned(e.target.checked)}
              className="accent-giao-primary"
            />
            <span>{locale === 'chs' ? '按库内件数排序' : 'Sort by Owned'}</span>
          </label>
        </div>

        {/* Scrollable 5★ / 4★ Sections */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-6">
          {recommendedSets && recommendedSets.length > 0 && !query.trim() && (
            <section className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-giao-text-secondary tracking-wide">
                <span>{locale === 'chs' ? '常用辅助 4 件套快捷选择' : 'Quick Support 4pc Presets'}</span>
                <div className="h-px flex-1 bg-giao-hairline" />
              </div>
              <div className="flex flex-wrap gap-2">
                {recommendedSets.map((sk) => {
                  const active = selectedSet.has(sk)
                  return (
                    <button
                      key={`rec_${sk}`}
                      type="button"
                      onClick={() => handleCardClick(sk)}
                      className={`inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                        active
                          ? 'amg-selected-chip'
                          : 'bg-giao-card border-giao-hairline text-giao-text hover:border-giao-hairline-strong'
                      }`}
                    >
                      <img
                        src={safeArtifactIcon(sk, 'flower')}
                        alt={sk}
                        className="w-5 h-5 rounded object-contain bg-giao-input"
                      />
                      <span>{getSetName(gameNames, sk, locale)}</span>
                    </button>
                  )
                })}
              </div>
            </section>
          )}
          {fiveStarSets.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-giao-rarity-5 tracking-wide">
                <span>★ {locale === 'chs' ? `五星圣遗物套装 (${fiveStarSets.length})` : `5★ Artifact Sets (${fiveStarSets.length})`}</span>
                <div className="h-px flex-1 bg-giao-rarity-5/20" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {fiveStarSets.map(renderSetCard)}
              </div>
            </section>
          )}

          {fourStarSets.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-giao-rarity-4 tracking-wide">
                <span>★ {locale === 'chs' ? `四星及以下圣遗物套装 (${fourStarSets.length})` : `4★ & Lower Sets (${fourStarSets.length})`}</span>
                <div className="h-px flex-1 bg-giao-rarity-4/20" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {fourStarSets.map(renderSetCard)}
              </div>
            </section>
          )}

          {fiveStarSets.length === 0 && fourStarSets.length === 0 && (
            <div className="py-16 text-center text-xs text-giao-text-muted">
              {locale === 'chs' ? '没有匹配的圣遗物套装。' : 'No matching artifact sets.'}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
