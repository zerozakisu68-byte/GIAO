import { resolveArtifactSetPrefs } from '@giao/go-bridge'
import React, { useMemo, useState } from 'react'
import { Check, Info, Layers, Search, Sparkles, X } from 'lucide-react'
import {
  allArtifactSetKeys,
  allArtifactSlotKeys,
  type ArtifactSetKey,
  type ArtifactSlotKey,
  type BuffImpactPreview,
  type CondCatalogMap,
  type GameNamesBundle,
  type ICachedArtifact,
  type LocalizedConditionalDef,
  type UiLocale,
} from '@giao/go-bridge'
import { getSetName, safeArtifactIcon } from '../../utils/gameDisplay'
import { useEscapeClose } from '../../utils/useEscapeClose'
import { BuffToggleCard } from '../optimizer/BuffToggleCard'
import { ElementCondGroupCard, groupElementConditionals } from '../optimizer/ElementCondGroupCard'
import { ScrollReactionSelector } from '../optimizer/ScrollReactionSelector'

const SLOT_SHORT_LABEL: Record<ArtifactSlotKey, { chs: string; en: string }> = {
  flower: { chs: '花', en: 'F' },
  plume: { chs: '羽', en: 'P' },
  sands: { chs: '沙', en: 'S' },
  goblet: { chs: '杯', en: 'G' },
  circlet: { chs: '冠', en: 'C' },
}

interface ArtifactSetPickerModalProps {
  open: boolean
  locale: UiLocale
  gameNames: GameNamesBundle | null
  condCatalog: CondCatalogMap | null
  focusedSlot: 0 | 1 | 2 | 3
  focusedElement?: string
  artifacts: ICachedArtifact[]
  setFilter2: ArtifactSetKey[]
  setFilter4: ArtifactSetKey[]
  allow2pc: boolean
  allow4pc: boolean
  allowRainbow3: boolean
  allowRainbow5: boolean
  condValues: Record<string, number | string>
  buffImpacts: Record<string, BuffImpactPreview>
  onSetFilter2Change: (next: ArtifactSetKey[]) => void
  onSetFilter4Change: (next: ArtifactSetKey[]) => void
  onAllow2pcChange: (next: boolean) => void
  onAllow4pcChange: (next: boolean) => void
  onAllowRainbow3Change: (next: boolean) => void
  onAllowRainbow5Change: (next: boolean) => void
  onCondChange: (key: string, val: number | string) => void
  onClose: () => void
}

export function ArtifactSetPickerModal({
  open,
  locale,
  gameNames,
  condCatalog,
  focusedSlot,
  focusedElement = '',
  artifacts,
  setFilter2,
  setFilter4,
  allow2pc: requestedAllow2pc,
  allow4pc: requestedAllow4pc,
  allowRainbow3: requestedAllowRainbow3,
  allowRainbow5: requestedAllowRainbow5,
  condValues,
  buffImpacts,
  onSetFilter2Change,
  onSetFilter4Change,
  onAllow2pcChange,
  onAllow4pcChange,
  onAllowRainbow3Change,
  onAllowRainbow5Change,
  onCondChange,
  onClose,
}: ArtifactSetPickerModalProps) {
  const {allow2pc,allow4pc,allowRainbow3,allowRainbow5}=resolveArtifactSetPrefs({setFilter2,setFilter4,
    allow2pc:requestedAllow2pc,allow4pc:requestedAllow4pc,
    allowRainbow3:requestedAllowRainbow3,allowRainbow5:requestedAllowRainbow5})
  const hasFourPieceFilter = setFilter4.length > 0
  const fourPieceOnly = hasFourPieceFilter && setFilter2.length === 0
  const [query, setQuery] = useState('')
  const [onlyOwned, setOnlyOwned] = useState(false)
  const [sortByOwned, setSortByOwned] = useState(true)
  const [expandedInfo, setExpandedInfo] = useState<Record<string, boolean>>({})

  // Compute exact per-set per-slot counts in the user's current database slot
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

    const setKeys = Array.from(
      new Set([
        ...allArtifactSetKeys,
        ...((Object.keys(gameNames?.artifactSets ?? {}) as ArtifactSetKey[]) ?? []),
      ])
    )
    for (const sk of setKeys) {
      const meta = gameNames?.artifactSets[sk]
      const owned = setCounts.get(sk)?.total ?? 0
      if (onlyOwned && owned === 0) continue

      if (q) {
        const chs = (meta?.chs ?? sk).toLowerCase()
        const en = (meta?.en ?? sk).toLowerCase()
        const effChs = Object.values(meta?.setEffects?.chs ?? {}).join(' ').toLowerCase()
        const effEn = Object.values(meta?.setEffects?.en ?? {}).join(' ').toLowerCase()
        if (!chs.includes(q) && !en.includes(q) && !sk.toLowerCase().includes(q) && !effChs.includes(q) && !effEn.includes(q)) {
          continue
        }
      }

      const maxR = meta?.maxRarity ?? 5
      if (maxR >= 5) five.push(sk)
      else four.push(sk)
    }

    const sortFn = (a: ArtifactSetKey, b: ArtifactSetKey) => {
      // Selected sets bubble up lightly? Keep stable by owned count or localized name
      if (sortByOwned) {
        const diff = (setCounts.get(b)?.total ?? 0) - (setCounts.get(a)?.total ?? 0)
        if (diff !== 0) return diff
      }
      return getSetName(gameNames, a, locale).localeCompare(getSetName(gameNames, b, locale), locale === 'chs' ? 'zh-CN' : 'en')
    }
    five.sort(sortFn)
    four.sort(sortFn)
    return { fiveStarSets: five, fourStarSets: four }
  }, [gameNames, query, onlyOwned, sortByOwned, setCounts, locale])

  useEscapeClose(open, onClose)

  if (!open) return null

  const set2Set = new Set(setFilter2)
  const set4Set = new Set(setFilter4)

  const toggle2 = (sk: ArtifactSetKey) => {
    if (set2Set.has(sk)) {
      onSetFilter2Change(setFilter2.filter((x) => x !== sk))
    } else {
      onSetFilter2Change([...setFilter2, sk])
      if (!allow2pc) onAllow2pcChange(true)
    }
  }

  const toggle4 = (sk: ArtifactSetKey) => {
    if (set4Set.has(sk)) {
      onSetFilter4Change(setFilter4.filter((x) => x !== sk))
    } else {
      onSetFilter4Change([...setFilter4, sk])
      if (!allow4pc) onAllow4pcChange(true)
    }
  }

  const renderSetCard = (sk: ArtifactSetKey) => {
    const meta = gameNames?.artifactSets[sk]
    const maxR = meta?.maxRarity ?? 5
    const rarities = meta?.rarities ?? [maxR]
    const counts = setCounts.get(sk)
    const on2 = set2Set.has(sk)
    const on4 = set4Set.has(sk)
    const isInfoOpen = Boolean(expandedInfo[sk])
    const setConds: LocalizedConditionalDef[] = condCatalog?.[sk]
      ? Object.values(condCatalog[sk]!)
      : []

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
      <div
        key={sk}
        className={`rounded-xl border overflow-hidden flex flex-col transition-colors ${
          on4 || on2
            ? 'border-giao-primary/70 ring-1 ring-giao-primary/35 bg-giao-card-hover'
            : 'border-giao-hairline bg-giao-card hover:border-giao-hairline-strong'
        }`}
      >
        <div className={`h-[2px] w-full shrink-0 ${topBar}`} />
        {/* Top Summary */}
        <div className="p-3 border-b border-giao-hairline flex items-center gap-2.5">
          <img
            src={safeArtifactIcon(sk, 'flower')}
            alt={sk}
            className="w-11 h-11 rounded-lg object-contain bg-giao-input border border-giao-hairline p-0.5 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-medium text-giao-text truncate">
                {getSetName(gameNames, sk, locale)}
              </span>
              <button
                type="button"
                onClick={() => setExpandedInfo((prev) => ({ ...prev, [sk]: !prev[sk] }))}
                title={locale === 'chs' ? '查看 2/4 件套效果说明' : 'View set bonuses'}
                className={`p-1 rounded-lg cursor-pointer shrink-0 transition-colors ${
                  isInfoOpen ? 'bg-giao-silver/10 text-giao-text' : 'text-giao-text-muted hover:text-giao-text'
                }`}
              >
                <Info className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="text-xs font-medium mt-0.5 flex items-center gap-1.5">
              <span className={starColor}>{rarities.map((r) => `${r}★`).join(' ')}</span>
              <span className="text-giao-text-muted">·</span>
              <span className="text-giao-text-secondary giao-num tabular-nums">
                {locale === 'chs' ? `库内 ${counts?.total ?? 0} 件` : `${counts?.total ?? 0} owned`}
              </span>
            </div>

            {/* 5-Slot Inventory Count Badges */}
            <div className="flex items-center gap-1 mt-1.5">
              {allArtifactSlotKeys.map((slot) => {
                const cnt = counts?.bySlot[slot] ?? 0
                return (
                  <span
                    key={slot}
                    className={`px-1.5 py-0.5 rounded text-xs leading-none giao-num tabular-nums font-medium ${
                      cnt > 0
                        ? 'bg-giao-silver/7 text-giao-text border border-giao-hairline-strong'
                        : 'border border-transparent text-giao-text-muted opacity-50'
                    }`}
                  >
                    {SLOT_SHORT_LABEL[slot][locale]} {cnt}
                  </span>
                )
              })}
            </div>
          </div>
        </div>

        {/* 2pc / 4pc Toggle Row */}
        <div className="grid grid-cols-2 divide-x divide-giao-hairline border-b border-giao-hairline text-xs">
          <button
            type="button"
            onClick={() => toggle2(sk)}
            className={`py-2 px-2.5 flex items-center justify-center gap-1.5 font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
              on2
                ? 'bg-giao-primary/20 text-giao-text'
                : 'hover:bg-giao-card-hover text-giao-text-muted hover:text-giao-text'
            }`}
          >
            <span
              className={`w-4 h-4 rounded border flex items-center justify-center ${
                on2 ? 'bg-giao-primary border-giao-primary text-giao-primary-ink' : 'border-giao-hairline-strong'
              }`}
            >
              {on2 && <Check className="w-3 h-3 stroke-[3]" />}
            </span>
            <span>{locale === 'chs' ? '2 件套' : '2-Piece'}</span>
          </button>

          <button
            type="button"
            onClick={() => toggle4(sk)}
            className={`py-2 px-2.5 flex items-center justify-center gap-1.5 font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
              on4
                ? 'bg-giao-primary/20 text-giao-text'
                : 'hover:bg-giao-card-hover text-giao-text-muted hover:text-giao-text'
            }`}
          >
            <span
              className={`w-4 h-4 rounded border flex items-center justify-center ${
                on4 ? 'bg-giao-primary border-giao-primary text-giao-primary-ink' : 'border-giao-hairline-strong'
              }`}
            >
              {on4 && <Check className="w-3 h-3 stroke-[3]" />}
            </span>
            <span>{locale === 'chs' ? '4 件套' : '4-Piece'}</span>
          </button>
        </div>

        {/* Optional Set Bonus Description */}
        {isInfoOpen && meta?.setEffects && (
          <div className="px-3 py-2 bg-giao-panel border-b border-giao-hairline text-xs text-giao-text-secondary space-y-1 leading-relaxed">
            {Object.entries(meta.setEffects[locale] ?? {}).map(([num, desc]) => (
              <div key={num}>
                <span className="text-giao-text font-medium">{num}{locale === 'chs' ? '件套：' : 'pc: '}</span>
                <span>{desc}</span>
              </div>
            ))}
          </div>
        )}

        {/* Inline 4-Piece Conditional Toggles right inside the card when selected */}
        {on4 && setConds.length > 0 && (() => {
          const isScroll = sk === 'ScrollOfTheHeroOfCinderCity'
          const { groups: eleGroups, ungrouped } = groupElementConditionals(
            isScroll ? setConds.filter((d) => d.sheet !== 'ScrollOfTheHeroOfCinderCity') : setConds
          )
          return (
            <div className="p-2.5 space-y-2 bg-giao-panel">
              <div className="text-xs font-medium text-giao-text flex items-center gap-1">
                <Sparkles className="w-3 h-3" />
                {locale === 'chs' ? '4 件套条件触发配置' : '4-Piece Conditionals'}
              </div>
              {isScroll && (
                <ScrollReactionSelector
                  locale={locale}
                  ownerElement={focusedElement}
                  getValue={(name) => condValues[`slot${focusedSlot}:ScrollOfTheHeroOfCinderCity:${name}`]}
                  onChange={(name, v) => onCondChange(`slot${focusedSlot}:ScrollOfTheHeroOfCinderCity:${name}`, v)}
                />
              )}
              {eleGroups.map((grp) => (
                <ElementCondGroupCard
                  key={`picker-grp-${sk}-${grp.id}`}
                  group={grp}
                  locale={locale}

                  getValue={(sheet, name) => condValues[`slot${focusedSlot}:${sheet}:${name}`]}
                  onChange={(sheet, name, val) => onCondChange(`slot${focusedSlot}:${sheet}:${name}`, val ?? 0)}
                />
              ))}
              {ungrouped.map((def) => {
                const k = `slot${focusedSlot}:${def.sheet}:${def.name}`
                return (
                  <BuffToggleCard
                    key={k}
                    def={def}
                    value={condValues[k]}
                    onChange={(v) => onCondChange(k, v)}
                    impact={buffImpacts[k]}
                    locale={locale}

                    compact
                  />
                )
              })}
            </div>
          )
        })()}
      </div>
    )
  }

  return (
    <div
      className="giao-modal-backdrop fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="giao-modal-panel w-full max-w-6xl max-h-[88vh] rounded-xl bg-giao-canvas border border-giao-hairline-strong shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-giao-hairline flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-semibold text-sm text-giao-text">
            <Layers className="w-4 h-4 text-giao-silver" />
            <span>{locale === 'chs' ? '圣遗物套装' : 'Artifact Sets'}</span>
            <span className="ml-1.5 text-xs font-medium text-giao-text-muted">
              {locale === 'chs' ? '5★ 置顶 · 可多选对比求解' : '5★ first · multi-select to compare'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-3 rounded-lg amg-primary-btn text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Check className="w-3.5 h-3.5" />
            {locale === 'chs' ? '完成并返回' : 'Done'}
          </button>
        </div>

        {/* Top Control Bar */}
        <div className="px-5 py-3 border-b border-giao-hairline bg-giao-panel space-y-2.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {/* 2-Piece Allowed */}
            <div className="p-2.5 rounded-lg bg-giao-card border border-giao-hairline flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-medium text-giao-text truncate">
                  {locale === 'chs' ? '2 件套组合' : '2-Piece Sets'}
                </div>
                <div className="text-xs text-giao-text-muted giao-num">
                  {fourPieceOnly
                    ? (locale === 'chs' ? '四件套限定中' : 'Four-piece requirement active')
                    : setFilter2.length === 0
                    ? locale === 'chs'
                      ? '不限套装 (2+2)'
                      : 'Any (2+2)'
                    : locale === 'chs'
                      ? `已选 ${setFilter2.length} 套`
                      : `${setFilter2.length} selected`}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {setFilter2.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onSetFilter2Change([])}
                    className="px-1.5 py-1 rounded-md bg-giao-input border border-giao-hairline hover:border-giao-hairline-strong text-giao-text-secondary text-xs cursor-pointer"
                  >
                    {locale === 'chs' ? '清空' : 'Any'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={fourPieceOnly}
                  onClick={() => onAllow2pcChange(!allow2pc)}
                  className={`px-2 py-1 rounded-md border text-xs font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
                    allow2pc
                      ? 'amg-selected-chip'
                      : 'bg-giao-input border-giao-hairline text-giao-text-muted'
                  }`}
                >
                  {allow2pc ? (locale === 'chs' ? '允许' : 'Allowed') : locale === 'chs' ? '排除' : 'Excluded'}
                </button>
              </div>
            </div>

            {/* 4-Piece Allowed */}
            <div className="p-2.5 rounded-lg bg-giao-card border border-giao-hairline flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-medium text-giao-text truncate">
                  {locale === 'chs' ? '4 件套组合' : '4-Piece Sets'}
                </div>
                <div className="text-xs text-giao-text-muted giao-num">
                  {setFilter4.length === 0
                    ? locale === 'chs'
                      ? '不限套装 (4+1 / 5)'
                      : 'Any (4+1 / 5)'
                    : locale === 'chs'
                      ? `已选 ${setFilter4.length} 套`
                      : `${setFilter4.length} selected`}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {setFilter4.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onSetFilter4Change([])}
                    className="px-1.5 py-1 rounded-md bg-giao-input border border-giao-hairline hover:border-giao-hairline-strong text-giao-text-secondary text-xs cursor-pointer"
                  >
                    {locale === 'chs' ? '清空' : 'Any'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onAllow4pcChange(!allow4pc)}
                  className={`px-2 py-1 rounded-md border text-xs font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
                    allow4pc
                      ? 'amg-selected-chip'
                      : 'bg-giao-input border-giao-hairline text-giao-text-muted'
                  }`}
                >
                  {allow4pc ? (locale === 'chs' ? '允许' : 'Allowed') : locale === 'chs' ? '排除' : 'Excluded'}
                </button>
              </div>
            </div>

            {/* 3-Rainbow */}
            <button
              type="button"
              disabled={!allow2pc || hasFourPieceFilter}
              onClick={() => onAllowRainbow3Change(!allowRainbow3)}
              className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 transition-colors ${
                !allow2pc
                  ? 'opacity-45 cursor-not-allowed bg-giao-input border-giao-hairline text-giao-text-muted'
                  : allow2pc && allowRainbow3
                    ? 'amg-selected-chip cursor-pointer'
                    : 'bg-giao-card border-giao-hairline text-giao-text-secondary hover:border-giao-hairline-strong cursor-pointer'
              }`}
            >
              <div className="text-left min-w-0">
                <div className="font-medium truncate">{locale === 'chs' ? '两件套配三散件' : '3-Rainbow'}</div>
                <div className="text-xs opacity-80 truncate">
                  {locale === 'chs' ? '2+1+1+1 / 3+1+1' : '2pc + 3 off-pieces'}
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-black/20 text-xs font-medium shrink-0">
                {allow2pc && allowRainbow3
                  ? locale === 'chs'
                    ? '允许'
                    : 'Allowed'
                  : locale === 'chs'
                    ? '排除'
                    : 'Excluded'}
              </span>
            </button>

            {/* 5-Rainbow */}
            <button
              type="button"
              disabled={hasFourPieceFilter}
              onClick={() => onAllowRainbow5Change(!allowRainbow5)}
              className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
                allowRainbow5
                  ? 'amg-selected-chip'
                  : 'bg-giao-card border-giao-hairline text-giao-text-secondary hover:border-giao-hairline-strong'
              }`}
            >
              <div className="text-left min-w-0">
                <div className="font-medium truncate">{locale === 'chs' ? '五散件' : '5-Rainbow'}</div>
                <div className="text-xs opacity-80 truncate">
                  {locale === 'chs' ? '1+1+1+1+1 全散件' : '5 off-pieces'}
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-md bg-black/20 text-xs font-medium shrink-0">
                {allowRainbow5 ? (locale === 'chs' ? '允许' : 'Allowed') : locale === 'chs' ? '排除' : 'Excluded'}
              </span>
            </button>
          </div>

          {hasFourPieceFilter && !fourPieceOnly && <p className="text-xs text-giao-text-secondary">
            {locale==='chs'?'仅比较所选四件套与所选两件套的 2＋2，第五件可用散件。':'Compare selected four-piece sets and 2+2 pairs from selected two-piece sets. The fifth piece is unrestricted.'}
          </p>}

          {fourPieceOnly && <p className="text-xs text-giao-text-secondary">
            {locale==='chs'?'仅搜索所选四件套，第五件可用散件。勾选两件套可加入指定的 2＋2 比较。':'Only selected four-piece sets are searched. Select two-piece sets to add 2+2 candidates.'}
          </p>}

          {!allow4pc && !allow2pc && !allowRainbow5 && (
            <div className="px-3 py-2 rounded-lg bg-giao-negative/15 border border-giao-negative/40 text-giao-negative-soft text-xs font-medium">
              {locale === 'chs'
                ? '警告：当前已排除全部套装形状（4件套、2件套、5彩虹均关闭），没有合法配装组合，请至少开启一项。'
                : 'Warning: All set shapes are excluded. Enable at least one option.'}
            </div>
          )}

          {hasFourPieceFilter && setFilter2.length===1 && <p className="text-xs text-giao-text-secondary">
            {locale==='chs'?'再选择至少另一套两件套，才能加入 2＋2 比较。':'Select another two-piece set to include 2+2 candidates.'}
          </p>}
          {allow2pc && setFilter2.length === 1 && !hasFourPieceFilter && (
            <div className="px-3 py-1.5 rounded-lg bg-giao-silver/7 border border-giao-hairline-strong text-giao-text-secondary text-xs">
              {locale === 'chs'
                ? '提示：当前仅指定了 1 套 2 件套，组成 2+2 时另一组 2 件套将不限套装（多选 2 套及以上则限定在所选套装内组合）。'
                : 'Tip: With 1 two-piece set selected, the second 2pc bonus can be any set.'}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-giao-text-muted absolute left-3 top-2.5" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  locale === 'chs'
                    ? '搜索圣遗物套装名或效果关键词（如：穹境、绝缘、剧团、暴击）...'
                    : 'Search artifact set name or bonus...'
                }
                className="w-full pl-9 pr-8 py-2 rounded-lg bg-giao-input border border-giao-hairline-strong text-xs text-giao-text placeholder:text-giao-text-muted outline-none focus:border-giao-primary"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-2.5 text-giao-text-muted hover:text-giao-text cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <label className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-giao-card border border-giao-hairline cursor-pointer text-giao-text-secondary">
              <input
                type="checkbox"
                checked={sortByOwned}
                onChange={(e) => setSortByOwned(e.target.checked)}
                className="accent-giao-primary"
              />
              <span>{locale === 'chs' ? '按库存件数优先' : 'Sort by Owned'}</span>
            </label>

            <label className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-giao-card border border-giao-hairline cursor-pointer text-giao-text-secondary">
              <input
                type="checkbox"
                checked={onlyOwned}
                onChange={(e) => setOnlyOwned(e.target.checked)}
                className="accent-giao-primary"
              />
              <span>{locale === 'chs' ? '仅显示仓库已有套装' : 'Owned Only'}</span>
            </label>
          </div>
        </div>

        {/* Scrollable Set Grid: 5★ Section First, 4★ & Below Section Second */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {fiveStarSets.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-giao-rarity-5">
                <span>★★★★★ {locale === 'chs' ? '五星圣遗物套装' : '5-Star Artifact Sets'}</span>
                <span className="px-1.5 py-0.5 rounded bg-giao-rarity-5/12 text-giao-rarity-5 giao-num tabular-nums text-xs">
                  {fiveStarSets.length}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {fiveStarSets.map(renderSetCard)}
              </div>
            </div>
          )}

          {fourStarSets.length > 0 && (
            <div className="space-y-2.5 pt-2 border-t border-giao-hairline">
              <div className="flex items-center gap-2 text-xs font-semibold text-giao-rarity-4">
                <span>★★★★ {locale === 'chs' ? '四星及以下圣遗物套装（教官 / 流放者 / 赌徒等）' : '4-Star & Below Artifact Sets'}</span>
                <span className="px-1.5 py-0.5 rounded bg-giao-rarity-4/12 text-giao-rarity-4 giao-num tabular-nums text-xs">
                  {fourStarSets.length}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {fourStarSets.map(renderSetCard)}
              </div>
            </div>
          )}

          {fiveStarSets.length === 0 && fourStarSets.length === 0 && (
            <div className="py-12 text-center text-sm text-giao-text-muted">
              {locale === 'chs' ? '没有匹配的圣遗物套装' : 'No matching artifact sets'}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
