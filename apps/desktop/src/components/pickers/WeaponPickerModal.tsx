import React, { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { getSheetLocalizedConditionals, type CondCatalogMap, type ConditionalInput } from '@giao/go-bridge'
import { BuffToggleCard } from '../optimizer/BuffToggleCard'
import { Search, X } from 'lucide-react'
import {
  allWeaponKeys,
  type GameNamesBundle,
  type UiLocale,
  type WeaponKey,
  type WeaponTypeKey,
} from '@giao/go-bridge'
import { getWeaponName, safeWeaponIcon } from '../../utils/gameDisplay'
import { useEscapeClose } from '../../utils/useEscapeClose'
import { WEAPON_TYPE_LABEL } from './CharacterPickerModal'

interface WeaponPickerModalProps {
  open: boolean
  locale: UiLocale
  gameNames: GameNamesBundle | null
  weaponType: WeaponTypeKey
  selectedKey: WeaponKey
  onSelect: (key: WeaponKey, conditions?: ConditionalInput[]) => void
  condCatalog?: CondCatalogMap | null
  getConditions?: (key: WeaponKey) => readonly ConditionalInput[]
  onClose: () => void
  refinement?: number
  onlyRarity?: number
  /** When set, 5★ weapons are restricted to this set of owned keys (1–4★ stay unrestricted). */
  allowedFiveStarKeys?: ReadonlySet<WeaponKey>
  /** Optional guidance note shown below the search bar. */
  hint?: string
}

export function WeaponPickerModal({
  open,
  locale,
  gameNames,
  weaponType,
  selectedKey,
  onSelect,
  onClose,
  refinement = 1,
  onlyRarity,
  allowedFiveStarKeys,
  hint,
  condCatalog,
  getConditions,
}: WeaponPickerModalProps) {
  const [pendingKey, setPendingKey] = useState<WeaponKey | null>(null)
  const [conditions, setConditions] = useState<ConditionalInput[]>([])
  useEffect(() => { setPendingKey(null); setConditions([]) }, [open])
  const definitions = (key: WeaponKey) => getSheetLocalizedConditionals(key, { catalog: condCatalog ?? undefined })
  const [query, setQuery] = useState('')
  const [rarityFilter, setRarityFilter] = useState<number>(0)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const keys = Array.from(
      new Set([
        ...allWeaponKeys,
        ...((Object.keys(gameNames?.weapons ?? {}) as WeaponKey[]) ?? []),
      ])
    )
    return keys
      .filter((wk) => {
        if (wk === 'QuantumCatalyst') return false
        const meta = gameNames?.weapons[wk]
        if (onlyRarity && meta?.rarity !== onlyRarity) return false
        if (allowedFiveStarKeys && (meta?.rarity ?? 4) === 5 && !allowedFiveStarKeys.has(wk)) return false
        if (meta && meta.weaponType !== weaponType) return false
        if (!onlyRarity && rarityFilter > 0 && (meta?.rarity ?? 4) !== rarityFilter) return false
        if (q) {
          const chs = (meta?.chs ?? wk).toLowerCase()
          const en = (meta?.en ?? wk).toLowerCase()
          if (!chs.includes(q) && !en.includes(q) && !wk.toLowerCase().includes(q)) return false
        }
        return true
      })
      .sort((a, b) => {
        const ra = gameNames?.weapons[a]?.rarity ?? 4
        const rb = gameNames?.weapons[b]?.rarity ?? 4
        if (rb !== ra) return rb - ra
        return getWeaponName(gameNames, a, locale).localeCompare(
          getWeaponName(gameNames, b, locale)
        )
      })
  }, [query, rarityFilter, weaponType, gameNames, locale, onlyRarity, allowedFiveStarKeys])

  useEscapeClose(open, () => {
    if (pendingKey) setPendingKey(null)
    else onClose()
  })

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
        role="dialog"
        aria-modal="true"
        aria-label={locale === 'chs' ? '选择武器' : 'Select Weapon'}
        className="giao-modal-panel w-full max-w-3xl max-h-[82vh] min-h-0 rounded-xl bg-giao-canvas border border-giao-hairline-strong shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 px-5 py-3.5 border-b border-giao-hairline bg-giao-panel flex items-center justify-between">
          <div className="font-medium text-sm text-giao-text flex items-center gap-2">
            <span>{locale === 'chs' ? '选择武器' : 'Select Weapon'}</span>
            <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-giao-silver/7 text-giao-text-secondary border border-giao-hairline-strong">
              {locale === 'chs'
                ? WEAPON_TYPE_LABEL[weaponType].chs
                : WEAPON_TYPE_LABEL[weaponType].en}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={locale === 'chs' ? '关闭' : 'Close'}
            className="p-1.5 rounded-lg text-giao-text-muted hover:text-giao-text hover:bg-giao-card-hover transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {pendingKey ? <div className="min-h-0 p-5 overflow-y-auto space-y-3">
          <h3 className="text-giao-text font-semibold">{getWeaponName(gameNames, pendingKey, locale)}</h3>
          <p className="text-xs text-giao-text-muted">{locale === 'chs' ? '设置武器被动触发条件，确认后一起应用。' : 'Set passive conditions, then confirm the weapon.'}</p>
          {definitions(pendingKey).map(def => <BuffToggleCard key={def.name} def={def} weaponRefinement={refinement} locale={locale} value={conditions.find(c => c.name === def.name)?.value} onChange={value => setConditions(prev => [...prev.filter(c => c.name !== def.name), { src: '0', sheet: pendingKey, name: def.name, value }])} />)}
          <div className="flex gap-2 pt-2 border-t border-giao-hairline"><button type="button" className="px-3 h-8 border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary hover:text-giao-text text-xs font-medium rounded-lg transition-colors cursor-pointer" onClick={() => setPendingKey(null)}>{locale === 'chs' ? '返回武器列表' : 'Back'}</button><button type="button" className="px-3.5 h-8 amg-primary-btn rounded-lg text-xs font-medium transition-colors cursor-pointer" onClick={() => { onSelect(pendingKey, conditions); onClose() }}>{locale === 'chs' ? '确认武器与被动' : 'Confirm weapon and passives'}</button></div>
        </div> : <>
        <div className="shrink-0 px-5 py-3 border-b border-giao-hairline flex flex-wrap items-center gap-2.5 bg-giao-sidebar">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-giao-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                locale === 'chs'
                  ? '输入武器名称搜索（已自动按角色武器类型过滤）...'
                  : 'Search weapon name...'
              }
              className="w-full pl-9 pr-3 h-8 rounded-lg bg-giao-input border border-giao-hairline-strong text-xs text-giao-text outline-none focus:border-giao-primary"
            />
          </div>
          <div className="flex gap-1 text-xs">
            {(onlyRarity
              ? [onlyRarity]
              : allowedFiveStarKeys && allowedFiveStarKeys.size === 0
                ? [0, 4, 3]
                : [0, 5, 4, 3]
            ).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRarityFilter(r)}
                className={`px-2.5 h-8 rounded-lg border font-medium giao-num transition-colors cursor-pointer ${
                  rarityFilter === r
                    ? 'amg-selected-chip'
                    : 'bg-giao-input border-giao-hairline-strong text-giao-text-secondary hover:bg-giao-card-hover hover:text-giao-text'
                }`}
              >
                {r === 0 ? (locale === 'chs' ? '全部' : 'All') : `${r}★`}
              </button>
            ))}
          </div>
          {hint && (
            <p className="w-full text-xs text-giao-text-secondary bg-giao-silver/7 border border-giao-hairline-strong rounded-lg px-2.5 py-1.5">
              {hint}
            </p>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
            {filtered.map((wk) => {
              const meta = gameNames?.weapons[wk]
              const rarity = meta?.rarity ?? 4
              const icon = safeWeaponIcon(wk)
              const isSelected = wk === selectedKey
              const borderCls =
                rarity === 5
                  ? 'border-giao-silver/25 hover:border-giao-silver/50'
                  : rarity === 4
                    ? 'border-giao-rarity-4/25 hover:border-giao-rarity-4/50'
                    : 'border-giao-rarity-3/25 hover:border-giao-rarity-3/50'
              const topBarCls =
                rarity === 5
                  ? 'bg-giao-rarity-5/60'
                  : rarity === 4
                    ? 'bg-giao-rarity-4/75'
                    : 'bg-giao-rarity-3/70'
              const starCls =
                rarity === 5
                  ? 'text-giao-rarity-5'
                  : rarity === 4
                    ? 'text-giao-rarity-4'
                    : 'text-giao-rarity-3'

              return (
                <button
                  key={wk}
                  type="button"
                  onClick={() => {
                    if (definitions(wk).length) {
                      setConditions([...(getConditions?.(wk) ?? [])].map(c => ({ ...c, sheet: wk })))
                      setPendingKey(wk)
                    } else { onSelect(wk, []); onClose() }
                  }}
                  className={`overflow-hidden rounded-xl border flex flex-col text-left bg-giao-card hover:bg-giao-card-hover transition-colors duration-150 cursor-pointer ${borderCls} ${
                    isSelected ? 'ring-2 ring-giao-primary border-giao-primary bg-giao-card-hover' : ''
                  }`}
                >
                  <div className={`h-[2px] w-full shrink-0 ${topBarCls}`} />
                  <div className="p-2.5 flex items-center gap-2.5 w-full min-w-0">
                    {icon ? (
                      <img
                        src={icon}
                        alt={wk}
                        className="w-10 h-10 rounded-lg object-contain bg-giao-input border border-giao-hairline p-0.5 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-giao-input border border-giao-hairline shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-giao-text line-clamp-2 leading-tight" title={getWeaponName(gameNames, wk, locale)}>
                        {getWeaponName(gameNames, wk, locale)}
                      </div>
                      <div className={`text-xs tracking-tight mt-0.5 ${starCls}`}>
                        {'★'.repeat(rarity)}
                      </div>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
        </>}
      </div>
    </div>, document.body
  )
}
