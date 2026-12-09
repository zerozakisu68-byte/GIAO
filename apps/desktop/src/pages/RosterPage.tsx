import { normalizeTravelerKey } from '@giao/go-bridge'
import { isSelectableCharacterKey } from '@giao/go-bridge'
import React, { useEffect, useMemo, useState } from 'react'
import {
  Edit3,
  Lock,
  Plus,
  Search,
  Sparkles,
  Swords,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import {
  allArtifactSlotKeys,
  allCharacterKeys,
  allElementKeys,
  allWeaponKeys,
  charKeyToLocCharKey,
  getEffectiveRosterTalents,
  type ArtifactSetKey,
  type CharacterKey,
  type ElementKey,
  type ICachedWeapon,
  type WeaponKey,
  type WeaponTypeKey,
} from '@giao/go-bridge'
import { useAppStore } from '../stores/appStore'
import {
  getCharName,
  getSetName,
  getWeaponName,
  safeArtifactIcon,
  safeCharIcon,
  safeWeaponIcon,
} from '../utils/gameDisplay'
import { ELEMENT_META } from '../components/pickers/CharacterPickerModal'
import { PrecisionSelect } from '../components/common/PrecisionSelect'
import { SlidingSegment } from '../components/common/SlidingSegment'
import { SpotlightSurface } from '../components/common/SpotlightSurface'
import { elementDotStyle, elementWashStyle } from '../utils/elementAccent'
import { useEscapeClose } from '../utils/useEscapeClose'

const WEAPON_ASC_MIN_LEVEL = [1, 20, 40, 50, 60, 70, 80] as const
const WEAPON_ASC_MAX_LEVEL = [20, 40, 50, 60, 70, 80, 90] as const

export function clampWeaponAscensionForLevel(
  level: number,
  currentAsc: number
): 0 | 1 | 2 | 3 | 4 | 5 | 6 {
  const lv = Math.max(1, Math.min(90, Math.round(level)))
  const minAsc =
    lv > 80 ? 6 : lv > 70 ? 5 : lv > 60 ? 4 : lv > 50 ? 3 : lv > 40 ? 2 : lv > 20 ? 1 : 0
  const maxAsc =
    lv >= 80 ? 6 : lv >= 70 ? 5 : lv >= 60 ? 4 : lv >= 50 ? 3 : lv >= 40 ? 2 : lv >= 20 ? 1 : 0
  const cur = Number.isFinite(currentAsc) ? Math.round(currentAsc) : minAsc
  return Math.max(minAsc, Math.min(maxAsc, cur)) as 0 | 1 | 2 | 3 | 4 | 5 | 6
}

function formatWeaponLevel(level: number, ascension: number): string {
  const ascIdx = Math.max(0, Math.min(6, Math.round(ascension)))
  const cap = WEAPON_ASC_MAX_LEVEL[ascIdx] ?? 90
  return cap === 90 && level === 90 ? 'Lv.90' : `Lv.${level}/${cap}`
}

export function RosterPage() {
  const {
    locale,
    activeSlotId,
    gameNames,
    artifacts,
    characters,
    weapons,
    builds,
    jumpToOptimizerChar,
    upsertCharacter,
    upsertWeapon,
    deleteWeapon,
  } = useAppStore()

  const cardBg = 'amg-surface border-giao-hairline'
  const inputBg =
    'bg-giao-input border-giao-hairline-strong text-giao-text outline-none focus:border-giao-primary'
  const secondaryBtn =
    'px-3 h-8 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary hover:text-giao-text text-xs font-medium transition-colors duration-150 cursor-pointer'

  const [subTab, setSubTab] = useState<'chars' | 'weapons'>('chars')
  const [confirmDeleteWeaponId, setConfirmDeleteWeaponId] = useState<string | null>(null)
  useEffect(() => {
    setEditingChar(null)
    setEditingWep(null)
    setConfirmDeleteWeaponId(null)
  }, [activeSlotId])
  const [search, setSearch] = useState('')
  const [elementFilter, setElementFilter] = useState<ElementKey | 'all'>('all')
  const [onlyOwnedOrEquipped, setOnlyOwnedOrEquipped] = useState(true)

  const [wepTypeFilter, setWepTypeFilter] = useState<WeaponTypeKey | 'all'>('all')
  const [wepSearch, setWepSearch] = useState('')
  const [editingWep, setEditingWep] = useState<{
    id?: string
    key: WeaponKey
    level: number
    ascension: number
    refinement: number
    location: string
    lock: boolean
  } | null>(null)
  const [editingChar, setEditingChar] = useState<{
    key: CharacterKey
    level: number
    ascension: number
    constellation: number
    auto: number
    skill: number
    burst: number
  } | null>(null)

  const charByKey = useMemo(() => new Map([...characters].sort((a,b)=>Number(normalizeTravelerKey(a.key)===a.key)-Number(normalizeTravelerKey(b.key)===b.key)).map((c) => [normalizeTravelerKey(c.key), {...c,key:normalizeTravelerKey(c.key) as CharacterKey}])), [characters])

  const allCharKeysMerged = useMemo(() => {
    const keys = new Set<string>([
      ...allCharacterKeys,
      ...Object.keys(gameNames?.characters ?? {}),
      ...characters.map((c) => c.key),
    ])
    return Array.from(keys).filter((key) => isSelectableCharacterKey(key)) as CharacterKey[]
  }, [gameNames, characters])

  const filteredCharacters = useMemo(() => {
    const q = search.trim().toLowerCase()
    return allCharKeysMerged
      .map((ck) => {
        const meta = gameNames?.characters[ck]
        const dbChar = charByKey.get(ck)
        const loc = charKeyToLocCharKey(ck)
        const equippedArts = artifacts.filter((a) => a.location === loc)
        const equippedWep = weapons.find((w) => w.location === loc)
        const savedBuildCount = builds.filter((b) => normalizeTravelerKey(b.charKey) === ck).length
        return { ck, meta, dbChar, equippedArts, equippedWep, savedBuildCount }
      })
      .filter(({ ck, meta, dbChar, equippedArts, equippedWep, savedBuildCount }) => {
        if (onlyOwnedOrEquipped && !dbChar && equippedArts.length === 0 && !equippedWep && savedBuildCount === 0) {
          return false
        }
        if (elementFilter !== 'all' && meta?.element !== elementFilter) return false
        if (q) {
          const chs = (meta?.chs ?? '').toLowerCase()
          const en = (meta?.en ?? ck).toLowerCase()
          if (!chs.includes(q) && !en.includes(q) && !ck.toLowerCase().includes(q)) return false
        }
        return true
      })
      .sort((a, b) => {
        const scoreA = (a.equippedArts.length > 0 ? 10 : 0) + (a.dbChar ? 5 : 0)
        const scoreB = (b.equippedArts.length > 0 ? 10 : 0) + (b.dbChar ? 5 : 0)
        if (scoreA !== scoreB) return scoreB - scoreA
        return (b.dbChar?.level ?? 0) - (a.dbChar?.level ?? 0)
      })
  }, [allCharKeysMerged, gameNames, charByKey, artifacts, weapons, builds, onlyOwnedOrEquipped, elementFilter, search])

  const allWeaponChoices = useMemo(() => {
    const keys = new Set<string>([
      ...allWeaponKeys,
      ...Object.keys(gameNames?.weapons ?? {}),
    ])
    return (Array.from(keys).filter((key) => key !== 'QuantumCatalyst') as WeaponKey[]).sort((a, b) =>
      getWeaponName(gameNames, a, locale).localeCompare(getWeaponName(gameNames, b, locale))
    )
  }, [gameNames, locale])

  const filteredWeapons = useMemo(() => {
    const q = wepSearch.trim().toLowerCase()
    return weapons
      .filter((w) => {
        if (w.key === 'QuantumCatalyst') return false
        const meta = gameNames?.weapons[w.key]
        if (wepTypeFilter !== 'all' && meta?.weaponType !== wepTypeFilter) return false
        if (q) {
          const chs = (meta?.chs ?? '').toLowerCase()
          const en = (meta?.en ?? w.key).toLowerCase()
          const holder = w.location ? getCharName(gameNames, w.location, locale).toLowerCase() : ''
          if (!chs.includes(q) && !en.includes(q) && !holder.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => (b.location ? 1 : 0) - (a.location ? 1 : 0) || b.level - a.level || b.refinement - a.refinement)
  }, [weapons, gameNames, wepTypeFilter, wepSearch, locale])

  useEscapeClose(Boolean(editingChar || editingWep), () => {
    setEditingChar(null)
    setEditingWep(null)
  })

  return (
    <div className="h-full overflow-y-auto bg-giao-canvas flex flex-col">
      {/* Full-Bleed Architectural Header & Edge-to-Edge Filter Bar */}
      <header className="px-5 lg:px-6 pt-5 pb-4 border-b border-giao-hairline bg-giao-panel/45 space-y-3.5 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-base font-medium flex items-center gap-2 text-giao-text tracking-[-0.015em]">
              <Users className="w-4 h-4 text-giao-primary shrink-0" />
              {locale === 'chs' ? '角色与武器' : 'Characters & Weapons'}
            </h1>
            <p className="text-xs text-giao-text-muted mt-0.5 giao-num">
              {locale === 'chs'
                ? `${characters.length} 名已录入角色 · ${weapons.length} 把武器`
                : `${characters.length} characters · ${weapons.length} weapons`}
            </p>
          </div>

          <SlidingSegment
            role="group"
            ariaLabel={locale === 'chs' ? '库视图切换' : 'Roster view mode'}
            size="sm"
            tone="chrome"
            value={subTab}
            onChange={setSubTab}
            items={[
              {
                id: 'chars',
                label: locale === 'chs' ? `角色装备总览 (${filteredCharacters.length})` : `Characters (${filteredCharacters.length})`,
              },
              {
                id: 'weapons',
                label: locale === 'chs' ? `武器库 (${weapons.length})` : `Weapons (${weapons.length})`,
              },
            ]}
          />
        </div>

        {subTab === 'chars' ? (
          <div className="flex flex-wrap items-center gap-2.5 text-xs pt-0.5">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-giao-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={locale === 'chs' ? '搜索角色名...' : 'Search character...'}
                className={`w-full pl-8 pr-3 h-8 rounded-lg border text-xs ${inputBg}`}
              />
            </div>

            <div className="inline-flex flex-wrap items-center gap-1 p-0.5 rounded-lg bg-giao-input border border-giao-hairline">
              <button
                type="button"
                onClick={() => setElementFilter('all')}
                className={`px-2.5 h-7 rounded-md text-xs transition-colors cursor-pointer ${
                  elementFilter === 'all'
                    ? 'amg-selected-chip font-medium border'
                    : 'text-giao-text-secondary hover:bg-giao-card-hover hover:text-giao-text border border-transparent'
                }`}
              >
                {locale === 'chs' ? '全元素' : 'All'}
              </button>
              {allElementKeys.map((ele) => {
                const selected = elementFilter === ele
                return (
                  <button
                    key={ele}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setElementFilter(ele)}
                    className={`px-2 h-7 rounded-md text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer border ${
                      selected
                        ? `${ELEMENT_META[ele].badge} font-medium`
                        : 'border-transparent text-giao-text-secondary hover:bg-giao-card-hover hover:text-giao-text'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full shrink-0" style={elementDotStyle(ele)} />
                    <span>{ELEMENT_META[ele][locale]}</span>
                  </button>
                )
              })}
            </div>

            <label className="flex items-center gap-1.5 cursor-pointer select-none ml-auto text-giao-text-secondary hover:text-giao-text transition-colors">
              <input
                type="checkbox"
                checked={onlyOwnedOrEquipped}
                onChange={(e) => setOnlyOwnedOrEquipped(e.target.checked)}
              />
              <span>{locale === 'chs' ? '仅显示已录入/已穿装备角色' : 'Owned / Equipped Only'}</span>
            </label>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2.5 text-xs pt-0.5">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-giao-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={wepSearch}
                onChange={(e) => setWepSearch(e.target.value)}
                placeholder={locale === 'chs' ? '搜索武器名或装备角色...' : 'Search weapon or holder...'}
                className={`w-full pl-8 pr-3 h-8 rounded-lg border text-xs ${inputBg}`}
              />
            </div>

            <PrecisionSelect
              variant="toolbar"
              accent={wepTypeFilter !== 'all'}
              aria-label={locale === 'chs' ? '武器类型筛选' : 'Weapon Type Filter'}
              value={wepTypeFilter}
              onChange={(e) => setWepTypeFilter(e.target.value as WeaponTypeKey | 'all')}
              className="h-8 text-xs"
            >
              <option value="all">{locale === 'chs' ? '全部武器类型' : 'All Types'}</option>
              <option value="sword">{locale === 'chs' ? '单手剑' : 'Sword'}</option>
              <option value="claymore">{locale === 'chs' ? '双手剑' : 'Claymore'}</option>
              <option value="polearm">{locale === 'chs' ? '长柄武器' : 'Polearm'}</option>
              <option value="bow">{locale === 'chs' ? '弓' : 'Bow'}</option>
              <option value="catalyst">{locale === 'chs' ? '法器' : 'Catalyst'}</option>
            </PrecisionSelect>

            <button
              type="button"
              onClick={() =>
                setEditingWep({
                  key: allWeaponChoices[0] ?? 'EngulfingLightning',
                  level: 90,
                  ascension: 6,
                  refinement: 1,
                  location: '',
                  lock: false,
                })
              }
              className="amg-primary-btn px-3 h-8 rounded-lg flex items-center gap-1.5 cursor-pointer ml-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              {locale === 'chs' ? '添加武器' : 'Add Weapon'}
            </button>
          </div>
        )}
      </header>

      <div className="flex-1 px-5 lg:px-6 py-5">
      {subTab === 'chars' ? (
        <>
          {filteredCharacters.length === 0 ? (
            <div className="py-16 text-center text-xs text-giao-text-muted border border-dashed border-giao-hairline rounded-xl">
              {locale === 'chs'
                ? '没有匹配的角色，你可以取消勾选「仅显示已录入/已穿装备角色」查看全部角色。'
                : 'No matching characters found.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {filteredCharacters.map(({ ck, meta, dbChar, equippedArts, equippedWep, savedBuildCount }) => {
                const setCounts = new Map<ArtifactSetKey, number>()
                for (const a of equippedArts) {
                  setCounts.set(a.setKey, (setCounts.get(a.setKey) ?? 0) + 1)
                }
                const activeSets = Array.from(setCounts.entries()).filter(([, cnt]) => cnt >= 2)

                return (
                  <SpotlightSurface
                    key={ck}
                    tone="silver"
                    className={`rounded-xl border p-3.5 flex flex-col overflow-hidden transition-colors duration-150 hover:border-giao-hairline-strong ${cardBg}`}
                  >
                    {/* Header band with subtle elemental light refraction */}
                    <div
                      style={meta?.element ? elementWashStyle(meta.element) : undefined}
                      className={`${meta?.element ? 'studio-element-wash' : ''} -mx-3.5 -mt-3.5 px-3.5 pt-3.5 pb-3 flex items-start justify-between gap-2`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={safeCharIcon(ck)}
                          alt={ck}
                          className="w-11 h-11 rounded-lg bg-giao-input border border-giao-hairline shrink-0 object-cover"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium text-[13.5px] text-giao-text truncate">
                              {getCharName(gameNames, ck, locale)}
                            </span>
                            {meta?.element && (
                              <span className="inline-flex items-center gap-1 text-[11px] text-giao-text-muted shrink-0">
                                <span className="w-1.5 h-1.5 rounded-full" style={elementDotStyle(meta.element)} />
                                {ELEMENT_META[meta.element][locale]}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-giao-text-muted giao-num mt-0.5">
                            {dbChar
                              ? (() => {
                                  const eff = getEffectiveRosterTalents(
                                    ck,
                                    dbChar.constellation,
                                    dbChar.talent,
                                    gameNames
                                  )
                                  const renderVal = (
                                    baseV: number,
                                    effV: number,
                                    label: string
                                  ) => (
                                    <span
                                      className={effV > baseV ? 'text-giao-accent font-medium' : 'text-giao-silver'}
                                      title={
                                        effV > baseV
                                          ? locale === 'chs'
                                            ? `${label}：基础 ${baseV} + 命座 ${effV - baseV} = ${effV}`
                                            : `${label}: Base ${baseV} + C +${effV - baseV} = ${effV}`
                                          : undefined
                                      }
                                    >
                                      {effV}
                                    </span>
                                  )
                                  return (
                                    <span>
                                      Lv.{dbChar.level} · <span className="text-giao-silver">C{dbChar.constellation}</span> ·{' '}
                                      {renderVal(dbChar.talent.auto, eff.auto, 'A')}/
                                      {renderVal(dbChar.talent.skill, eff.skill, 'E')}/
                                      {renderVal(dbChar.talent.burst, eff.burst, 'Q')}
                                    </span>
                                  )
                                })()
                              : locale === 'chs'
                                ? '尚未录入等级命座'
                                : 'Not in DB'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setEditingChar({
                              key: ck,
                              level: dbChar?.level ?? 90,
                              ascension: dbChar?.ascension ?? 6,
                              constellation: dbChar?.constellation ?? 0,
                              auto: dbChar?.talent.auto ?? 9,
                              skill: dbChar?.talent.skill ?? 9,
                              burst: dbChar?.talent.burst ?? 9,
                            })
                          }
                          className="w-7 h-7 rounded-lg border border-giao-hairline bg-giao-input/85 hover:bg-giao-card-hover hover:border-giao-hairline-strong text-giao-text-secondary hover:text-giao-text flex items-center justify-center transition-colors cursor-pointer"
                          title={locale === 'chs' ? '编辑角色数据' : 'Edit Character'}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => jumpToOptimizerChar(ck)}
                          title={
                            locale === 'chs'
                              ? '以该角色在 1 号位新建单人模拟（不影响已保存队伍）'
                              : 'Start a solo simulation with this character in Slot 1'
                          }
                          className="px-2.5 h-7 rounded-lg border border-giao-primary/40 bg-giao-primary/10 text-giao-primary hover:bg-giao-primary/18 text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <Swords className="w-3.5 h-3.5" />
                          {locale === 'chs' ? '单人优化' : 'Solo Opt'}
                        </button>
                      </div>
                    </div>

                    {/* Weapon & Saved Builds (Seamless hairline band) */}
                    <div className="-mx-3.5 px-3.5 py-2.5 border-t border-giao-hairline flex items-center justify-between gap-2 text-xs min-h-[38px]">
                      {equippedWep ? (
                        <div className="flex items-center gap-2 min-w-0">
                          <img
                            src={safeWeaponIcon(equippedWep.key)}
                            alt={equippedWep.key}
                            className="w-6 h-6 rounded-md bg-giao-input border border-giao-hairline shrink-0 object-contain"
                          />
                          <span className="truncate font-medium text-giao-text">
                            {getWeaponName(gameNames, equippedWep.key, locale)}
                          </span>
                          <span className="giao-num text-xs text-giao-silver shrink-0">
                            {formatWeaponLevel(equippedWep.level, equippedWep.ascension)} R{equippedWep.refinement}
                          </span>
                        </div>
                      ) : (
                        <span className="text-giao-text-muted text-xs">
                          {locale === 'chs' ? '未装备武器' : 'No weapon equipped'}
                        </span>
                      )}
                      {savedBuildCount > 0 && (
                        <span className="text-xs giao-num text-giao-accent shrink-0">
                          {locale === 'chs' ? `${savedBuildCount} 套方案` : `${savedBuildCount} builds`}
                        </span>
                      )}
                    </div>

                    {/* 5 Artifact Slots (Continuous 1px hairline matrix strip) */}
                    <div className="mt-auto -mx-3.5 -mb-3.5 px-3.5 py-2.5 border-t border-giao-hairline bg-giao-panel/55 flex items-center justify-between gap-2">
                      <div className="inline-grid grid-cols-5 divide-x divide-giao-hairline border border-giao-hairline rounded-lg overflow-hidden bg-giao-input shrink-0">
                        {allArtifactSlotKeys.map((slot) => {
                          const art = equippedArts.find((a) => a.slotKey === slot)
                          return (
                            <div
                              key={slot}
                              className={`w-7 h-7 flex items-center justify-center relative ${
                                art ? '' : 'opacity-35'
                              }`}
                              title={
                                art
                                  ? `${getSetName(gameNames, art.setKey, locale)} +${art.level}`
                                  : slot
                              }
                            >
                              {art ? (
                                <>
                                  <img
                                    src={safeArtifactIcon(art.setKey, slot)}
                                    alt={slot}
                                    className="w-5 h-5 object-contain"
                                  />
                                  <span className="absolute bottom-0 right-0.5 text-[9px] font-medium giao-num tabular-nums text-giao-silver leading-none drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]">
                                    {art.level}
                                  </span>
                                </>
                              ) : (
                                <Sparkles className="w-2.5 h-2.5 text-giao-text-muted" />
                              )}
                            </div>
                          )
                        })}
                      </div>

                      <div className="flex flex-wrap justify-end gap-1 min-w-0">
                        {activeSets.map(([sk, cnt]) => (
                          <span
                            key={sk}
                            className="px-1.5 py-0.5 rounded bg-giao-positive/10 text-giao-positive text-[11px] font-medium truncate max-w-[240px]"
                            title={getSetName(gameNames, sk, locale)}
                          >
                            {cnt >= 4 ? '4×' : '2×'} {getSetName(gameNames, sk, locale)}
                          </span>
                        ))}
                      </div>
                    </div>
                  </SpotlightSurface>
                )
              })}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {filteredWeapons.map((w: ICachedWeapon) => {
              const holderIcon = w.location ? safeCharIcon(w.location) : ''
              return (
                <SpotlightSurface
                  key={w.id}
                  tone="silver"
                  className={`p-3.5 rounded-xl border flex items-center justify-between gap-2.5 text-xs transition-colors duration-150 hover:border-giao-hairline-strong ${cardBg}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={safeWeaponIcon(w.key)}
                      alt={w.key}
                      className="w-11 h-11 rounded-lg bg-giao-input border border-giao-hairline shrink-0 object-contain p-1"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-medium text-[13px] text-giao-text truncate">
                          {getWeaponName(gameNames, w.key, locale)}
                        </span>
                        {w.lock && (
                          <Lock
                            className="w-3 h-3 text-giao-negative/85 shrink-0"
                            aria-label={locale === 'chs' ? '已锁定' : 'Locked'}
                          />
                        )}
                      </div>
                      <div className="text-xs giao-num text-giao-silver mt-0.5">
                        {formatWeaponLevel(w.level, w.ascension)} ·{' '}
                        {locale === 'chs' ? `精炼 ${w.refinement}` : `R${w.refinement}`}
                      </div>
                      <div className="text-xs text-giao-text-muted mt-0.5 flex items-center gap-1.5">
                        {w.location ? (
                          <>
                            {holderIcon && (
                              <img
                                src={holderIcon}
                                alt={w.location}
                                className="w-4 h-4 rounded-full bg-giao-input shrink-0"
                              />
                            )}
                            <span className="truncate text-giao-text-secondary">
                              {locale === 'chs' ? '装备于：' : 'Holder: '}
                              {getCharName(gameNames, w.location, locale)}
                            </span>
                          </>
                        ) : (
                          <span>{locale === 'chs' ? '未装备' : 'Unequipped'}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingWep({
                          id: w.id,
                          key: w.key,
                          level: w.level,
                          ascension: w.ascension,
                          refinement: w.refinement,
                          location: w.location,
                          lock: Boolean(w.lock),
                        })
                      }
                      className="w-7 h-7 rounded-lg border border-giao-hairline bg-giao-input hover:bg-giao-card-hover hover:border-giao-hairline-strong text-giao-text-secondary hover:text-giao-text flex items-center justify-center transition-colors cursor-pointer"
                      title={locale === 'chs' ? '编辑武器' : 'Edit Weapon'}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    {confirmDeleteWeaponId === w.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            void deleteWeapon(w.id)
                            setConfirmDeleteWeaponId(null)
                          }}
                          className="h-7 px-2 rounded-lg bg-giao-negative hover:bg-giao-negative-hover text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {locale === 'chs' ? '确认删除' : 'Delete'}
                        </button>
                        <button
                          type="button"
                          aria-label={locale === 'chs' ? '取消删除武器' : 'Cancel delete weapon'}
                          onClick={() => setConfirmDeleteWeaponId(null)}
                          className="h-7 px-2 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary text-xs transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {locale === 'chs' ? '取消' : 'Cancel'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-label={locale === 'chs' ? `删除武器 ${getWeaponName(gameNames, w.key, locale)}` : `Delete weapon ${getWeaponName(gameNames, w.key, locale)}`}
                        onClick={() => setConfirmDeleteWeaponId(w.id)}
                        className="w-7 h-7 rounded-lg border border-giao-hairline bg-giao-input hover:border-giao-negative/40 hover:bg-giao-negative/15 text-giao-text-muted hover:text-giao-negative flex items-center justify-center transition-colors cursor-pointer"
                        title={locale === 'chs' ? '删除武器' : 'Delete Weapon'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </SpotlightSurface>
              )
            })}
          </div>
        </>
      )}
      </div>

      {/* Edit Character Modal */}
      {editingChar && (() => {
        const editMeta = gameNames?.characters[editingChar.key]
        return (
          <div
            className="giao-modal-backdrop fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setEditingChar(null)}
          >
            <div
              className="giao-modal-panel w-full max-w-md rounded-xl border border-giao-hairline-strong bg-giao-card overflow-hidden text-xs shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div
                style={editMeta?.element ? elementWashStyle(editMeta.element) : undefined}
                className={`${editMeta?.element ? 'studio-element-wash' : ''} px-5 py-4 flex items-center justify-between border-b border-giao-hairline`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={safeCharIcon(editingChar.key)}
                    alt={editingChar.key}
                    className="w-8 h-8 rounded-lg bg-giao-input border border-giao-hairline shrink-0 object-cover"
                  />
                  <h3 className="font-medium text-sm text-giao-text truncate">
                    {getCharName(gameNames, editingChar.key, locale)}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingChar(null)}
                  aria-label={locale === 'chs' ? '关闭' : 'Close'}
                  className="p-1 rounded-lg text-giao-text-muted hover:text-giao-text hover:bg-giao-card-hover transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-4">
                <div className="studio-inspector-strip grid grid-cols-3">
                  <label className="px-2.5 py-2 space-y-1">
                    <span className="text-[11px] font-medium text-giao-text-muted block">
                      {locale === 'chs' ? '等级 (1-100)' : 'Level'}
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={editingChar.level}
                      onChange={(e) => setEditingChar({ ...editingChar, level: Number(e.target.value) || 90 })}
                      className="w-full h-7 bg-transparent text-xs font-medium text-giao-text giao-num outline-none"
                    />
                  </label>
                  <label className="px-2.5 py-2 space-y-1">
                    <span className="text-[11px] font-medium text-giao-text-muted block">
                      {locale === 'chs' ? '突破 (0-6)' : 'Ascension'}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={6}
                      value={editingChar.ascension}
                      onChange={(e) => setEditingChar({ ...editingChar, ascension: Number(e.target.value) || 0 })}
                      className="w-full h-7 bg-transparent text-xs font-medium text-giao-text giao-num outline-none"
                    />
                  </label>
                  <label className="px-2.5 py-2 space-y-1">
                    <span className="text-[11px] font-medium text-giao-text-muted block">
                      {locale === 'chs' ? '命座 (0-6)' : 'Constellation'}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={6}
                      value={editingChar.constellation}
                      onChange={(e) => setEditingChar({ ...editingChar, constellation: Number(e.target.value) || 0 })}
                      className="w-full h-7 bg-transparent text-xs font-medium text-giao-text giao-num outline-none"
                    />
                  </label>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-giao-text-muted block">
                    {locale === 'chs' ? '基础普攻 / E / Q (1-10)' : 'Base Talents (A/E/Q)'}
                  </span>
                  <div className="studio-inspector-strip grid grid-cols-3">
                    {([
                      ['auto', 'A'],
                      ['skill', 'E'],
                      ['burst', 'Q'],
                    ] as const).map(([tk, lbl]) => (
                      <label key={tk} className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-giao-text-muted">{lbl}</span>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={editingChar[tk]}
                          onChange={(e) =>
                            setEditingChar({ ...editingChar, [tk]: Math.min(10, Math.max(1, Number(e.target.value) || 1)) })
                          }
                          className="w-full h-7 bg-transparent text-right text-xs font-medium text-giao-text giao-num outline-none"
                        />
                      </label>
                    ))}
                  </div>
                  {(() => {
                    const eff = getEffectiveRosterTalents(
                      editingChar.key,
                      editingChar.constellation,
                      {
                        auto: editingChar.auto,
                        skill: editingChar.skill,
                        burst: editingChar.burst,
                      },
                      gameNames
                    )
                    const parts: string[] = []
                    if (eff.auto > editingChar.auto) {
                      parts.push(
                        locale === 'chs'
                          ? `A: 基础${editingChar.auto}+命座3=${eff.auto}`
                          : `NA: ${editingChar.auto}+3=${eff.auto}`
                      )
                    }
                    if (eff.skill > editingChar.skill) {
                      parts.push(
                        locale === 'chs'
                          ? `E: 基础${editingChar.skill}+命座3=${eff.skill}`
                          : `E: ${editingChar.skill}+3=${eff.skill}`
                      )
                    }
                    if (eff.burst > editingChar.burst) {
                      parts.push(
                        locale === 'chs'
                          ? `Q: 基础${editingChar.burst}+命座3=${eff.burst}`
                          : `Q: ${editingChar.burst}+3=${eff.burst}`
                      )
                    }
                    if (parts.length === 0) return null
                    return (
                      <div className="text-xs giao-num text-giao-accent pt-0.5">
                        {parts.join(' · ')}
                      </div>
                    )
                  })()}
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-giao-hairline">
                  <button
                    type="button"
                    onClick={() => setEditingChar(null)}
                    className={secondaryBtn}
                  >
                    {locale === 'chs' ? '取消' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void upsertCharacter({
                        key: editingChar.key,
                        level: editingChar.level,
                        ascension: editingChar.ascension as 0 | 1 | 2 | 3 | 4 | 5 | 6,
                        constellation: editingChar.constellation,
                        talent: {
                          auto: editingChar.auto,
                          skill: editingChar.skill,
                          burst: editingChar.burst,
                        },
                      }).then(() => setEditingChar(null))
                    }}
                    className="amg-primary-btn px-3.5 h-8 rounded-lg cursor-pointer"
                  >
                    {locale === 'chs' ? '保存' : 'Save'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )
      })()}

      {/* Edit / Add Weapon Modal */}
      {editingWep && (
        <div
          className="giao-modal-backdrop fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setEditingWep(null)}
        >
          <div
            className="giao-modal-panel w-full max-w-md rounded-xl border border-giao-hairline-strong bg-giao-card overflow-hidden text-xs shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 flex items-center justify-between border-b border-giao-hairline bg-giao-panel/60">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={safeWeaponIcon(editingWep.key)}
                  alt={editingWep.key}
                  className="w-8 h-8 rounded-lg bg-giao-input border border-giao-hairline object-contain p-0.5 shrink-0"
                />
                <h3 className="font-medium text-sm text-giao-text">
                  {editingWep.id
                    ? locale === 'chs'
                      ? '编辑武器'
                      : 'Edit Weapon'
                    : locale === 'chs'
                      ? '添加武器'
                      : 'Add Weapon'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingWep(null)}
                aria-label={locale === 'chs' ? '关闭' : 'Close'}
                className="p-1 rounded-lg text-giao-text-muted hover:text-giao-text hover:bg-giao-card-hover transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-giao-text-muted">
                  {locale === 'chs' ? '武器' : 'Weapon'}
                </span>
                <PrecisionSelect
                  variant="well"
                  wrapperClassName="w-full"
                  value={editingWep.key}
                  onChange={(e) => setEditingWep({ ...editingWep, key: e.target.value as WeaponKey })}
                  className="h-8 text-xs"
                >
                  {allWeaponChoices.map((wk) => (
                    <option key={wk} value={wk}>
                      {getWeaponName(gameNames, wk, locale)}
                    </option>
                  ))}
                </PrecisionSelect>
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                <label className="space-y-1">
                  <span className="text-xs font-medium text-giao-text-muted">
                    {locale === 'chs' ? '等级 (1-90)' : 'Level'}
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={editingWep.level}
                    onChange={(e) => {
                      const nextLevel = Math.max(1, Math.min(90, Number(e.target.value) || 1))
                      setEditingWep({ ...editingWep, level: nextLevel })
                    }}
                    className={`w-full px-2.5 h-8 rounded-lg border giao-num ${inputBg}`}
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-giao-text-muted">
                    {locale === 'chs' ? '突破 (0-6)' : 'Ascension'}
                  </span>
                  <PrecisionSelect
                    variant="well"
                    wrapperClassName="w-full"
                    value={editingWep.ascension}
                    onChange={(e) => {
                      const nextAsc = Math.max(0, Math.min(6, Number(e.target.value) || 0))
                      const minLv = WEAPON_ASC_MIN_LEVEL[nextAsc] ?? 1
                      const maxLv = WEAPON_ASC_MAX_LEVEL[nextAsc] ?? 90
                      const nextLv = Math.max(minLv, Math.min(maxLv, editingWep.level))
                      setEditingWep({ ...editingWep, ascension: nextAsc, level: nextLv })
                    }}
                    className="h-8 text-xs giao-num"
                  >
                    {WEAPON_ASC_MAX_LEVEL.map((cap, idx) => (
                      <option key={idx} value={idx}>
                        {locale === 'chs' ? `突破 ${idx} (/${cap})` : `A${idx} (/${cap})`}
                      </option>
                    ))}
                  </PrecisionSelect>
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-giao-text-muted">
                    {locale === 'chs' ? '精炼 (1-5)' : 'Refinement'}
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={editingWep.refinement}
                    onChange={(e) =>
                      setEditingWep({ ...editingWep, refinement: Math.min(5, Math.max(1, Number(e.target.value) || 1)) })
                    }
                    className={`w-full px-2.5 h-8 rounded-lg border giao-num ${inputBg}`}
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-giao-text-muted">
                  {locale === 'chs' ? '装备角色' : 'Equipped By'}
                </span>
                <PrecisionSelect
                  variant="well"
                  wrapperClassName="w-full"
                  value={editingWep.location}
                  onChange={(e) => setEditingWep({ ...editingWep, location: e.target.value })}
                  className="h-8 text-xs"
                >
                  <option value="">{locale === 'chs' ? '未装备' : 'Unequipped'}</option>
                  {allCharKeysMerged.map((ck) => (
                    <option key={ck} value={charKeyToLocCharKey(ck)}>
                      {getCharName(gameNames, ck, locale)}
                    </option>
                  ))}
                </PrecisionSelect>
              </label>
              <label className="flex items-center gap-2 pt-0.5 cursor-pointer select-none text-giao-text-secondary">
                <input
                  type="checkbox"
                  checked={editingWep.lock}
                  onChange={(e) => setEditingWep({ ...editingWep, lock: e.target.checked })}
                />
                <span>{locale === 'chs' ? '锁定武器' : 'Lock weapon'}</span>
              </label>
              <div className="flex justify-end gap-2 pt-3 border-t border-giao-hairline">
                <button
                  type="button"
                  onClick={() => setEditingWep(null)}
                  className={secondaryBtn}
                >
                  {locale === 'chs' ? '取消' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const safeLevel = Math.max(1, Math.min(90, Math.round(editingWep.level) || 1))
                    const asc = clampWeaponAscensionForLevel(safeLevel, editingWep.ascension)
                    void upsertWeapon(
                      {
                        key: editingWep.key,
                        level: safeLevel,
                        ascension: asc,
                        refinement: editingWep.refinement as 1 | 2 | 3 | 4 | 5,
                        location: editingWep.location as ICachedWeapon['location'],
                        lock: editingWep.lock,
                      },
                      editingWep.id
                    ).then(() => setEditingWep(null))
                  }}
                  className="amg-primary-btn px-3.5 h-8 rounded-lg cursor-pointer"
                >
                  {locale === 'chs' ? '保存' : 'Save'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
