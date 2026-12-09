import { isPullableFiveStar, isSelectableCharacterKey } from '@giao/go-bridge'
import React, { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Search, Trash2, X } from 'lucide-react'
import {
  allCharacterKeys,
  allElementKeys,
  allWeaponTypeKeys,
  type CharacterKey,
  type ElementKey,
  type GameNamesBundle,
  type UiLocale,
  type WeaponTypeKey,
} from '@giao/go-bridge'
import { getCharName, safeCharIcon } from '../../utils/gameDisplay'
import { useEscapeClose } from '../../utils/useEscapeClose'

export const ELEMENT_META: Record<
  ElementKey,
  { chs: string; en: string; badge: string; border: string; glow: string; topBar: string }
> = {
  pyro: {
    chs: '火',
    en: 'Pyro',
    badge: 'bg-giao-pyro/16 text-giao-pyro-soft border-giao-pyro/45',
    border: 'border-giao-pyro/35 hover:border-giao-pyro/70',
    glow: 'from-giao-pyro/18 via-giao-pyro/6 to-transparent',
    topBar: 'bg-giao-pyro/80',
  },
  hydro: {
    chs: '水',
    en: 'Hydro',
    badge: 'bg-giao-hydro/16 text-giao-hydro-soft border-giao-hydro/45',
    border: 'border-giao-hydro/35 hover:border-giao-hydro/70',
    glow: 'from-giao-hydro/18 via-giao-hydro/6 to-transparent',
    topBar: 'bg-giao-hydro/80',
  },
  electro: {
    chs: '雷',
    en: 'Electro',
    badge: 'bg-giao-electro/16 text-giao-electro-soft border-giao-electro/45',
    border: 'border-giao-electro/35 hover:border-giao-electro/70',
    glow: 'from-giao-electro/18 via-giao-electro/6 to-transparent',
    topBar: 'bg-giao-electro/80',
  },
  cryo: {
    chs: '冰',
    en: 'Cryo',
    badge: 'bg-giao-cryo/16 text-giao-cryo-soft border-giao-cryo/45',
    border: 'border-giao-cryo/35 hover:border-giao-cryo/70',
    glow: 'from-giao-cryo/18 via-giao-cryo/6 to-transparent',
    topBar: 'bg-giao-cryo/80',
  },
  anemo: {
    chs: '风',
    en: 'Anemo',
    badge: 'bg-giao-anemo/16 text-giao-anemo-soft border-giao-anemo/45',
    border: 'border-giao-anemo/35 hover:border-giao-anemo/70',
    glow: 'from-giao-anemo/18 via-giao-anemo/6 to-transparent',
    topBar: 'bg-giao-anemo/80',
  },
  geo: {
    chs: '岩',
    en: 'Geo',
    badge: 'bg-giao-geo/16 text-giao-geo-soft border-giao-geo/45',
    border: 'border-giao-geo/35 hover:border-giao-geo/70',
    glow: 'from-giao-geo/18 via-giao-geo/6 to-transparent',
    topBar: 'bg-giao-geo/80',
  },
  dendro: {
    chs: '草',
    en: 'Dendro',
    badge: 'bg-giao-dendro/16 text-giao-dendro-soft border-giao-dendro/45',
    border: 'border-giao-dendro/35 hover:border-giao-dendro/70',
    glow: 'from-giao-dendro/18 via-giao-dendro/6 to-transparent',
    topBar: 'bg-giao-dendro/80',
  },
}

export const WEAPON_TYPE_LABEL: Record<WeaponTypeKey, { chs: string; en: string }> = {
  sword: { chs: '单手剑', en: 'Sword' },
  claymore: { chs: '双手剑', en: 'Claymore' },
  polearm: { chs: '长柄武器', en: 'Polearm' },
  catalyst: { chs: '法器', en: 'Catalyst' },
  bow: { chs: '弓', en: 'Bow' },
}

interface CharacterPickerModalProps {
  open: boolean
  title: string
  locale: UiLocale
  gameNames: GameNamesBundle | null
  selectedKey?: CharacterKey | ''
  disabledKeys?: CharacterKey[]
  allowedKeys?: readonly CharacterKey[]
  onlyRarity?: 4 | 5
  /** Restrict to gacha-pullable 5★ characters (excludes non-pullable 5★ such as Traveler and Aloy). */
  onlyPullableFiveStar?: boolean
  allowClear?: boolean
  onSelect: (key: CharacterKey) => void
  onClear?: () => void
  onClose: () => void
}

export function CharacterPickerModal({
  open,
  title,
  locale,
  gameNames,
  selectedKey,
  disabledKeys = [],
  allowedKeys,
  onlyRarity,
  onlyPullableFiveStar = false,
  allowClear = false,
  onSelect,
  onClear,
  onClose,
}: CharacterPickerModalProps) {
  const [query, setQuery] = useState('')
  const [eleFilter, setEleFilter] = useState<ElementKey | 'all'>('all')
  const [wepFilter, setWepFilter] = useState<WeaponTypeKey | 'all'>('all')

  const disabledSet = useMemo(() => new Set(disabledKeys), [disabledKeys])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const keys = Array.from(
      new Set([
        ...allCharacterKeys,
        ...((Object.keys(gameNames?.characters ?? {}) as CharacterKey[]) ?? []),
      ])
    )
    return keys
      .filter((ck) => {
        if (allowedKeys !== undefined && !allowedKeys.includes(ck)) return false
        if (!isSelectableCharacterKey(ck)) return false
        const meta = gameNames?.characters[ck]
        if (onlyPullableFiveStar) {
          if (!isPullableFiveStar(ck, gameNames ?? undefined)) return false
        } else if (onlyRarity !== undefined && meta?.rarity !== onlyRarity) {
          return false
        }
        if (eleFilter !== 'all' && meta?.element !== eleFilter) return false
        if (wepFilter !== 'all' && meta?.weaponType !== wepFilter) return false
        if (q) {
          const chs = (meta?.chs ?? ck).toLowerCase()
          const en = (meta?.en ?? ck).toLowerCase()
          if (!chs.includes(q) && !en.includes(q) && !ck.toLowerCase().includes(q)) return false
        }
        return true
      })
      .sort((a, b) => {
        const ra = gameNames?.characters[a]?.rarity ?? 4
        const rb = gameNames?.characters[b]?.rarity ?? 4
        if (rb !== ra) return rb - ra
        return getCharName(gameNames, a, locale).localeCompare(
          getCharName(gameNames, b, locale)
        )
      })
  }, [query, eleFilter, wepFilter, onlyRarity, onlyPullableFiveStar, gameNames, locale, allowedKeys])

  useEscapeClose(open, onClose)

  if (!open) return null

  return createPortal(
    <div
      className="giao-modal-backdrop fixed inset-0 z-[60] backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        e.stopPropagation()
        onClose()
      }}
    >
      <div
        className="giao-modal-panel w-full max-w-4xl max-h-[85vh] min-h-0 rounded-xl bg-giao-canvas border border-giao-hairline-strong shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 px-5 py-3.5 border-b border-giao-hairline bg-giao-panel flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="font-medium text-sm text-giao-text">{title}</span>
            {(onlyPullableFiveStar || onlyRarity === 5) && (
              <span className="px-2 py-0.5 rounded-md border border-giao-rarity-5/40 bg-giao-rarity-5/10 text-xs font-medium text-giao-rarity-5">
                {onlyPullableFiveStar
                  ? locale === 'chs'
                    ? '仅限可抽取五星'
                    : 'Pullable 5★ Only'
                  : locale === 'chs'
                    ? '仅限五星'
                    : '5★ Only'}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {allowClear && onClear && (
              <button
                type="button"
                onClick={() => {
                  onClear()
                  onClose()
                }}
                className="px-2.5 h-7 rounded-lg bg-giao-negative/12 hover:bg-giao-negative/22 border border-giao-negative/35 text-giao-negative-soft text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {locale === 'chs' ? '清空槽位' : 'Clear Slot'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={locale === 'chs' ? '关闭' : 'Close'}
              className="p-1.5 rounded-lg text-giao-text-muted hover:text-giao-text hover:bg-giao-card-hover transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search & Element / Weapon Filters */}
        <div className="shrink-0 px-5 py-3 border-b border-giao-hairline space-y-2.5 bg-giao-sidebar">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-giao-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                locale === 'chs'
                  ? '输入角色中文名或英文名秒搜（例如：雷电、芙宁娜、Hu Tao、Vesna）...'
                  : 'Search character by English or Chinese name...'
              }
              className="w-full pl-9 pr-3 h-8 rounded-lg bg-giao-input border border-giao-hairline-strong text-xs text-giao-text outline-none focus:border-giao-primary"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setEleFilter('all')}
                className={`px-2.5 h-7 rounded-lg border font-medium transition-colors cursor-pointer ${
                  eleFilter === 'all'
                    ? 'amg-selected-chip'
                    : 'bg-giao-input border-giao-hairline-strong text-giao-text-secondary hover:bg-giao-card-hover hover:text-giao-text'
                }`}
              >
                {locale === 'chs' ? '全元素' : 'All'}
              </button>
              {allElementKeys.map((ele) => (
                <button
                  key={ele}
                  type="button"
                  onClick={() => setEleFilter(eleFilter === ele ? 'all' : ele)}
                  className={`px-2.5 h-7 rounded-lg border font-medium transition-colors cursor-pointer ${
                    eleFilter === ele
                      ? ELEMENT_META[ele].badge
                      : 'bg-giao-input border-giao-hairline-strong text-giao-text-secondary hover:bg-giao-card-hover hover:text-giao-text'
                  }`}
                >
                  {locale === 'chs' ? ELEMENT_META[ele].chs : ELEMENT_META[ele].en}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-1">
              {allWeaponTypeKeys.map((wt) => (
                <button
                  key={wt}
                  type="button"
                  onClick={() => setWepFilter(wepFilter === wt ? 'all' : wt)}
                  className={`px-2 h-7 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    wepFilter === wt
                      ? 'amg-selected-chip'
                      : 'bg-giao-input border-giao-hairline-strong text-giao-text-secondary hover:bg-giao-card-hover hover:text-giao-text'
                  }`}
                >
                  {locale === 'chs' ? WEAPON_TYPE_LABEL[wt].chs : WEAPON_TYPE_LABEL[wt].en}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Visual Avatar Grid (Flat cards + 2px top element edge, non-overlapping element badge) */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4">
          <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2.5">
            {filtered.map((ck) => {
              const meta = gameNames?.characters[ck]
              const ele = meta?.element ?? 'anemo'
              const icon = safeCharIcon(ck)
              const isSelected = selectedKey === ck
              const isDisabled = disabledSet.has(ck) && !isSelected

              return (
                <button
                  key={ck}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => {
                    onSelect(ck)
                    onClose()
                  }}
                  className={`group overflow-hidden rounded-xl border flex flex-col text-center transition-colors duration-150 cursor-pointer bg-giao-card ${
                    isSelected
                      ? 'ring-2 ring-giao-primary border-giao-primary bg-giao-card-hover'
                      : isDisabled
                        ? 'opacity-35 cursor-not-allowed border-giao-hairline'
                        : 'border-giao-hairline hover:bg-giao-card-hover hover:border-giao-hairline-strong'
                  }`}
                >
                  <div className={`h-[2px] w-full shrink-0 ${ELEMENT_META[ele].topBar}`} />
                  <div className="relative p-2.5 pt-2 flex flex-col items-center gap-1.5 w-full">
                    <span
                      className={`absolute top-1.5 right-1.5 text-xs leading-none font-medium px-1 py-0.5 rounded border ${ELEMENT_META[ele].badge}`}
                    >
                      {locale === 'chs' ? ELEMENT_META[ele].chs : ele.slice(0, 2).toUpperCase()}
                    </span>
                    {icon ? (
                      <img
                        src={icon}
                        alt={ck}
                        className="w-14 h-14 object-contain"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-lg bg-giao-input border border-giao-hairline" />
                    )}
                    <div className="text-xs font-medium text-giao-text truncate w-full">
                      {getCharName(gameNames, ck, locale)}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}
