import { BuffConditionSection, groupCharacterBuffs } from '../optimizer/BuffConditionSection'
import { ConditionalTypeGroups, conditionalTypeGroup } from '../optimizer/ConditionalTypeGroups'
import { DurinReactionSelector } from '../optimizer/DurinReactionSelector'
import { ScrollReactionSelector } from '../optimizer/ScrollReactionSelector'
import { isDurinReactionConditional } from '@giao/go-bridge'
import React, { useMemo, useState } from 'react'
import { RotateCcw, Search, SlidersHorizontal, Sparkles, Swords, Users, X } from 'lucide-react'
import {
  getConditionalTeamLockReason,
  isTeamInfusionConditional,
  type ArtifactSetKey,
  type BuffImpactPreview,
  type CharacterKey,
  type CustomBonusBuffs,
  type ElementKey,
  type GameNamesBundle,
  type LiveTeamSnapshotResponse,
  type LocalizedConditionalDef,
  type ReactionMode,
  type ReactionOptionInfo,
  type UiLocale,
  type WeaponKey,
} from '@giao/go-bridge'
import { BonusStatsBar } from '../optimizer/BonusStatsBar'
import { BuffToggleCard } from '../optimizer/BuffToggleCard'
import { InfusionBadge } from '../optimizer/InfusionBadge'
import { ElementCondGroupCard, groupElementConditionals } from '../optimizer/ElementCondGroupCard'
import { getCharName, getSetName, getWeaponName } from '../../utils/gameDisplay'
import { useEscapeClose } from '../../utils/useEscapeClose'

export interface BuffModalTeammateGroup {
  idx: number
  src: '1' | '2' | '3'
  charKey: CharacterKey
  ascension: number
  constellation: number
  weaponRefinement?: number
  weaponKey: WeaponKey
  set4: ArtifactSetKey | ''
  charDefs: LocalizedConditionalDef[]
  weaponDefs: LocalizedConditionalDef[]
  setDefs: LocalizedConditionalDef[]
}

export interface BuffModalResonanceItem {
  id: string
  src: 'all'
  sheet: string
  def: LocalizedConditionalDef
}

interface BuffTriggerModalProps {
  isOpen: boolean
  locale: UiLocale
  gameNames: GameNamesBundle
  focusedChar: CharacterKey
  focusedAscension: number
  focusedConstellation: number
  focusedWeaponRefinement?: number
  focusedWeapon: WeaponKey
  teamElements?: ElementKey[]
  activeSets: Array<{ setKey: ArtifactSetKey; count: number }>
  selfConditionals: LocalizedConditionalDef[]
  weaponConditionals: LocalizedConditionalDef[]
  setConditionalGroups: Array<{
    setKey: ArtifactSetKey
    count: number
    defs: LocalizedConditionalDef[]
  }>
  teammateBuffGroups: BuffModalTeammateGroup[]
  resonanceItems: BuffModalResonanceItem[]
  customBuffs: CustomBonusBuffs
  onUpdateCustomBuffs: (patch: Partial<CustomBonusBuffs>) => void
  onSetCustomBuffs?: (next: CustomBonusBuffs) => void
  onResetAllBuffs: () => void
  getCondValue: (
    src: '0' | '1' | '2' | '3' | 'all',
    sheet: string,
    name: string
  ) => number | string | undefined
  setCondValue: (
    src: '0' | '1' | '2' | '3' | 'all',
    sheet: string,
    name: string,
    val: number | string | undefined
  ) => void
  buffImpacts: Record<string, BuffImpactPreview>
  liveSnapshot: LiveTeamSnapshotResponse | null
  reaction: ReactionMode
  availableReactions: ReactionOptionInfo[]
  onChangeReaction: (mode: ReactionMode) => void
  onClose: () => void
}

type BuffScopeTab = 'all' | 'self' | 'teammates' | 'global'

function getCondLockReason(
  def: LocalizedConditionalDef,
  member: { ascension: number; constellation: number },
  locale: UiLocale
): string | undefined {
  if (def.minAscension !== undefined && member.ascension < def.minAscension) {
    return def.minAscension <= 1
      ? locale === 'chs'
        ? '需突破1 (Lv.20/40+)'
        : 'Asc 1 (20/40+)'
      : locale === 'chs'
        ? '需突破4 (Lv.60/70+)'
        : 'Asc 4 (60/70+)'
  }
  if (def.minConstellation !== undefined && member.constellation < def.minConstellation) {
    return locale === 'chs' ? `需 ${def.minConstellation} 命` : `Requires C${def.minConstellation}`
  }
  return undefined
}

const INFUSION_LABELS: Record<string, { chs: string; en: string }> = {
  pyro: { chs: '火附魔', en: 'Pyro Infusion' },
  hydro: { chs: '水附魔', en: 'Hydro Infusion' },
  cryo: { chs: '冰附魔', en: 'Cryo Infusion' },
  electro: { chs: '雷附魔', en: 'Electro Infusion' },
  anemo: { chs: '风附魔', en: 'Anemo Infusion' },
  geo: { chs: '岩附魔', en: 'Geo Infusion' },
  dendro: { chs: '草附魔', en: 'Dendro Infusion' },
}

export const BuffTriggerModal: React.FC<BuffTriggerModalProps> = ({
  isOpen,
  locale,
  gameNames,
  focusedChar,
  focusedAscension,
  focusedConstellation,
  focusedWeapon,
  focusedWeaponRefinement,
  teamElements = [],
  activeSets,
  selfConditionals,
  weaponConditionals,
  setConditionalGroups,
  teammateBuffGroups,
  resonanceItems,
  customBuffs,
  onUpdateCustomBuffs,
  onSetCustomBuffs,
  onResetAllBuffs,
  getCondValue,
  setCondValue,
  buffImpacts,
  liveSnapshot,
  reaction,
  availableReactions,
  onChangeReaction,
  onClose,
}) => {
  const [search, setSearch] = useState('')
  const [scope, setScope] = useState<BuffScopeTab>('all')
  const [activeOnly, setActiveOnly] = useState(false)

  const q = search.trim().toLowerCase()

  const matchesDef = (
    src: '0' | '1' | '2' | '3' | 'all',
    def: LocalizedConditionalDef
  ): boolean => {
    const val = getCondValue(src, def.sheet, def.name)
    const isActive = val !== undefined && ![0, '0', '', 'none'].includes(val)
    if (activeOnly && !isActive) return false
    if (!q) return true
    const haystack = [
      def.label.chs,
      def.label.en,
      def.sectionTitle.chs,
      def.sectionTitle.en,
      def.sheet,
      def.name,
    ]
      .join(' ')
      .toLowerCase()
    return haystack.includes(q)
  }

  const filteredSelf = useMemo(
    () => selfConditionals.filter((d) => matchesDef('0', d)),
    [selfConditionals, q, activeOnly, getCondValue]
  )
  const filteredWeapon = useMemo(
    () => weaponConditionals.filter((d) => matchesDef('0', d)),
    [weaponConditionals, q, activeOnly, getCondValue]
  )
  const filteredSets = useMemo(
    () =>
      setConditionalGroups
        .map((g) => ({ ...g, defs: g.defs.filter((d) => matchesDef('0', d)) }))
        .filter((g) => g.defs.length > 0),
    [setConditionalGroups, q, activeOnly, getCondValue]
  )
  const filteredMates = useMemo(
    () =>
      teammateBuffGroups
        .map((g) => ({
          ...g,
          charDefs: g.charDefs.filter((d) => matchesDef(g.src, d)),
          weaponDefs: g.weaponDefs.filter((d) => matchesDef(g.src, d)),
          setDefs: g.setDefs.filter((d) => matchesDef(g.src, d)),
        }))
        .filter((g) => g.charDefs.length + g.weaponDefs.length + g.setDefs.length > 0),
    [teammateBuffGroups, q, activeOnly, getCondValue]
  )
  const filteredResonance = useMemo(
    () => resonanceItems.filter((item) => matchesDef('all', item.def)),
    [resonanceItems, q, activeOnly, getCondValue]
  )

  useEscapeClose(isOpen, onClose)

  if (!isOpen) return null

  const activeInfusion = liveSnapshot?.activeInfusion
  const infusionLabel = activeInfusion ? INFUSION_LABELS[activeInfusion] : undefined
  const focusedCharName = getCharName(gameNames, focusedChar, locale)

  return (
    <div
      className="giao-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog" aria-modal="true" aria-label={locale === 'chs' ? '天赋与 Buff 触发' : 'Talents & Buff Triggers'}
        className="buff-trigger-workbench [&_input[type=checkbox]]:size-3.5 [&>div:first-child_button]:min-h-[30px] giao-modal-panel flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-giao-hairline-strong bg-giao-canvas shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="border-b border-giao-hairline bg-giao-panel px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <Sparkles className="h-5 w-5 text-giao-silver" />
              <h2 className="text-base font-semibold text-giao-text">
                {locale === 'chs' ? '天赋与 Buff 触发' : 'Talents & Buff Triggers'}
              </h2>
              <span className="rounded-lg border border-giao-hairline-strong bg-giao-card px-2.5 py-0.5 text-xs font-medium text-giao-text">
                {focusedCharName}
              </span>
              {infusionLabel && activeInfusion && activeInfusion !== 'physical' && (
                <InfusionBadge
                  element={activeInfusion as ElementKey}
                  locale={locale}
                  label={locale === 'chs' ? infusionLabel.chs : infusionLabel.en}
                  className="rounded-full px-2.5"
                />
              )}
            </div>

            <div className="flex items-center gap-3">
              {liveSnapshot && (
                <div className="rounded-lg border border-giao-primary/30 bg-giao-primary/10 px-3 py-1 text-right">
                  <span className="mr-2 text-xs text-giao-text-secondary">
                    {locale === 'chs' ? '实时目标伤害' : 'Live Target DMG'}
                  </span>
                  <span className="giao-num tabular-nums text-sm font-semibold text-giao-text">
                    {Math.round(liveSnapshot.targetValue).toLocaleString()}
                  </span>
                </div>
              )}
              <button
                type="button"
                onClick={onResetAllBuffs}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-giao-hairline-strong bg-giao-card px-2.5 text-xs text-giao-text-secondary transition-colors hover:border-giao-hairline-strong hover:bg-giao-card-hover hover:text-giao-text cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {locale === 'chs' ? '重置' : 'Reset'}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label={locale === 'chs' ? '关闭' : 'Close'}
                className="rounded-lg p-1.5 text-giao-text-muted transition-colors hover:bg-giao-card-hover hover:text-giao-text cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Reaction Quick Bar + Search + Scope Filters */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-giao-text-muted">
                {locale === 'chs' ? '反应:' : 'Reaction:'}
              </span>
              {availableReactions.map((opt) => {
                const selected = reaction === opt.mode
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    onClick={() => onChangeReaction(opt.mode)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      selected
                        ? 'amg-selected-chip'
                        : 'border-giao-hairline bg-giao-card text-giao-text-secondary hover:border-giao-hairline-strong'
                    }`}
                  >
                    {locale === 'chs' ? opt.labelChs : opt.labelEn}
                  </button>
                )
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-giao-text-muted" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={locale === 'chs' ? '搜索 Buff...' : 'Search buffs...'}
                  className="w-48 rounded-lg border border-giao-hairline-strong bg-giao-input py-1 pr-2.5 pl-8 text-xs text-giao-text placeholder:text-giao-text-muted focus:border-giao-primary focus:outline-none"
                />
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-giao-hairline bg-giao-card px-2.5 py-1 text-xs text-giao-text-secondary">
                <input
                  type="checkbox"
                  checked={activeOnly}
                  onChange={(e) => setActiveOnly(e.target.checked)}
                  className="accent-giao-primary"
                />
                {locale === 'chs' ? '仅看已启用' : 'Active Only'}
              </label>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {(
              [
                ['all', locale === 'chs' ? '全部' : 'All'],
                ['self', locale === 'chs' ? '自身天赋/装备' : 'Self Talents & Gear'],
                ['teammates', locale === 'chs' ? '队友 Buff / 附魔' : 'Teammate Buffs'],
                ['global', locale === 'chs' ? '共鸣与自定义' : 'Resonance & Custom'],
              ] as Array<[BuffScopeTab, string]>
            ).map(([tabId, tabLabel]) => (
              <button
                key={tabId}
                type="button"
                onClick={() => setScope(tabId)}
                className={`rounded-lg border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  scope === tabId
                    ? 'amg-selected-chip'
                    : 'border-giao-hairline bg-giao-card text-giao-text-muted hover:bg-giao-card-hover hover:text-giao-text'
                }`}
              >
                {tabLabel}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {(scope === 'all' || scope === 'self') && (
            <section className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium tracking-wide text-giao-text-secondary uppercase">
                <Swords className="h-4 w-4 text-giao-silver" />
                {locale === 'chs'
                  ? `自身天赋、命座与武器 (${focusedCharName})`
                  : `Self Talents, Constellations & Weapon (${focusedCharName})`}
              </div>

              <div className="buff-character-groups [&>.buff-condition-section]:mt-0 grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
              {groupCharacterBuffs(filteredSelf, locale).map(group => (
                <BuffConditionSection key={group.key} title={group.title}>
                <div className="space-y-2">
                  {group.defs.some(d => d.sheet === 'Durin' && isDurinReactionConditional(d.name))&&<DurinReactionSelector locale={locale} constellation={focusedConstellation} getValue={name=>getCondValue('0','Durin',name)} onChange={(name,v)=>setCondValue('0','Durin',name,v)}/>}
                  <ConditionalTypeGroups defs={group.defs} allDefs={selfConditionals} getImpact={name=>buffImpacts[`0:${focusedChar}:${name}`]} locale={locale} constellation={focusedConstellation} ascension={focusedAscension} getValue={name=>getCondValue('0',focusedChar,name)} onChange={(name,v)=>setCondValue('0',focusedChar,name,v)}/>
                  {group.defs.filter(d=>!conditionalTypeGroup(d)&&!(d.sheet==='Durin'&&isDurinReactionConditional(d.name))).map((def) => (
                    <BuffToggleCard
                      key={`self-${def.sheet}-${def.name}`}
                      def={def}
                      weaponRefinement={focusedWeaponRefinement}
                      value={getCondValue('0', def.sheet, def.name)}
                      onChange={(v) => setCondValue('0', def.sheet, def.name, v)}
                      impact={buffImpacts[`0:${def.sheet}:${def.name}`]}
                      locale={locale}
                      lockedReason={
                        getConditionalTeamLockReason(def.sheet, def.name, teamElements, locale) ??
                        getCondLockReason(
                          def,
                          { ascension: focusedAscension, constellation: focusedConstellation },
                          locale
                        )
                      }
                    />
                  ))}
                </div>
                </BuffConditionSection>
              ))}
              </div>

              {filteredWeapon.length > 0 && (
                <BuffConditionSection title={`${locale === 'chs' ? '武器' : 'Weapon'} · ${getWeaponName(gameNames, focusedWeapon, locale)}`}>
                  <div className="grid grid-cols-1 items-start gap-2 md:grid-cols-2">
                    {filteredWeapon.map((def) => (
                      <BuffToggleCard
                        key={`wep-${def.sheet}-${def.name}`}
                        def={def}
                      weaponRefinement={focusedWeaponRefinement}
                        value={getCondValue('0', def.sheet, def.name)}
                        onChange={(v) => setCondValue('0', def.sheet, def.name, v)}
                        impact={buffImpacts[`0:${def.sheet}:${def.name}`]}
                        locale={locale}
                      />
                    ))}
                  </div>
                </BuffConditionSection>
              )}

              {filteredSets.map((group) => {
                const { groups: eleGroups, ungrouped } = groupElementConditionals(group.defs.filter(d=>d.sheet!=='ScrollOfTheHeroOfCinderCity'))
                return (
                  <div key={group.setKey} className="space-y-1.5">
                    <div className="text-xs font-medium text-giao-text-muted">
                      {getSetName(gameNames, group.setKey, locale)} ({group.count}pc)
                    </div>
                    {group.setKey==='ScrollOfTheHeroOfCinderCity'&&<ScrollReactionSelector locale={locale} ownerElement={gameNames.characters[focusedChar]?.element??''} getValue={name=>getCondValue('0',group.setKey,name)} onChange={(name,v)=>setCondValue('0',group.setKey,name,v)}/>}
                      {eleGroups.map((grp) => (
                      <ElementCondGroupCard
                        key={`set-grp-${group.setKey}-${grp.id}`}
                        group={grp}
                        locale={locale}
                        getValue={(sheet, name) => getCondValue('0', sheet, name)}
                        onChange={(sheet, name, val) => setCondValue('0', sheet, name, val)}
                      />
                    ))}
                    {ungrouped.length > 0 && (
                      <div className="grid grid-cols-1 items-start gap-2 md:grid-cols-2">
                        {ungrouped.map((def) => (
                          <BuffToggleCard
                            key={`set-${group.setKey}-${def.name}`}
                            def={def}
                      weaponRefinement={focusedWeaponRefinement}
                            value={getCondValue('0', def.sheet, def.name)}
                            onChange={(v) => setCondValue('0', def.sheet, def.name, v)}
                            impact={buffImpacts[`0:${def.sheet}:${def.name}`]}
                            locale={locale}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}

              {filteredSelf.length === 0 &&
                filteredWeapon.length === 0 &&
                filteredSets.length === 0 &&
                activeSets.length >= 0 && (
                  <p className="text-xs text-giao-text-muted">
                    {locale === 'chs' ? '暂无匹配的自身 Buff' : 'No matching self buffs'}
                  </p>
                )}
            </section>
          )}

          {(scope === 'all' || scope === 'teammates') && (
            <section className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium tracking-wide text-giao-text-secondary uppercase">
                <Users className="h-4 w-4 text-giao-silver" />
                {locale === 'chs' ? '队友提供 Buff 与附魔' : 'Teammate Buffs & Infusions'}
              </div>

              {filteredMates.length === 0 ? (
                <p className="text-xs text-giao-text-muted">
                  {locale === 'chs' ? '暂无匹配的队友 Buff' : 'No matching teammate buffs'}
                </p>
              ) : (
                <div className="space-y-3">
                  {filteredMates.map((mate) => {
                    const mateName = getCharName(gameNames, mate.charKey, locale)
                    return (
                      <div
                        key={mate.src}
                        className="rounded-xl border border-giao-hairline bg-giao-card p-3"
                      >
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-xs font-medium text-giao-text-secondary">
                            {mateName} · C{mate.constellation}
                          </span>
                          <span className="text-xs text-giao-text-muted">
                            {getWeaponName(gameNames, mate.weaponKey, locale)}
                            {mate.set4 ? ` · ${getSetName(gameNames, mate.set4, locale)}` : ''}
                          </span>
                        </div>
                        {(() => {
                          const renderCard = (def: LocalizedConditionalDef) => <BuffToggleCard
                            key={`${mate.src}-${def.sheet}-${def.name}`}
                            def={def}
                            weaponRefinement={mate.weaponRefinement}
                            value={getCondValue(mate.src, def.sheet, def.name)}
                            onChange={v => setCondValue(mate.src, def.sheet, def.name, v)}
                            impact={buffImpacts[`${mate.src}:${def.sheet}:${def.name}`]}
                            locale={locale} 
                            sourceBadge={isTeamInfusionConditional(def.sheet, def.name) ? (locale === 'chs' ? '附魔触发（解锁对应反应）' : 'Infusion (Unlocks Reactions)') : undefined}
                            lockedReason={getConditionalTeamLockReason(def.sheet, def.name, teamElements, locale) ?? (def.sheet === mate.charKey ? getCondLockReason(def, mate, locale) : undefined)}
                          />
                          const { groups, ungrouped } = groupElementConditionals(mate.setDefs.filter(d=>d.sheet!=='ScrollOfTheHeroOfCinderCity'))
                          return <div className="space-y-4">
                            {groupCharacterBuffs(mate.charDefs, locale).map(group => <BuffConditionSection key={group.key} title={group.title}>
                              <div className="grid grid-cols-1 items-start gap-2 md:grid-cols-2">
                                {group.defs.some(d=>d.sheet==='Durin'&&isDurinReactionConditional(d.name)) && <DurinReactionSelector locale={locale} constellation={mate.constellation} getValue={name=>getCondValue(mate.src,'Durin',name)} onChange={(name,v)=>setCondValue(mate.src,'Durin',name,v)}/>}
                                <ConditionalTypeGroups defs={group.defs} allDefs={teammateBuffGroups.find(m=>m.src===mate.src)?.charDefs} getImpact={name=>buffImpacts[`${mate.src}:${mate.charKey}:${name}`]} locale={locale} constellation={mate.constellation} ascension={mate.ascension} getValue={name=>getCondValue(mate.src,mate.charKey,name)} onChange={(name,v)=>setCondValue(mate.src,mate.charKey,name,v)}/>
                                {group.defs.filter(d=>!conditionalTypeGroup(d)&&!(d.sheet==='Durin'&&isDurinReactionConditional(d.name))).map(renderCard)}
                              </div>
                            </BuffConditionSection>)}
                            {mate.weaponDefs.length > 0 && <BuffConditionSection title={locale === 'chs' ? '武器' : 'Weapon'}>
                              <div className="grid grid-cols-1 items-start gap-2 md:grid-cols-2">{mate.weaponDefs.map(renderCard)}</div>
                            </BuffConditionSection>}
                            {mate.setDefs.length > 0 && <BuffConditionSection title={locale === 'chs' ? '圣遗物' : 'Artifacts'}>
                              {mate.set4==='ScrollOfTheHeroOfCinderCity'&&<ScrollReactionSelector locale={locale} ownerElement={gameNames.characters[mate.charKey]?.element??''} getValue={name=>getCondValue(mate.src,'ScrollOfTheHeroOfCinderCity',name)} onChange={(name,v)=>setCondValue(mate.src,'ScrollOfTheHeroOfCinderCity',name,v)}/>}
                              {groups.map(grp=><ElementCondGroupCard key={`${mate.src}-${grp.id}`} group={grp} locale={locale} sourceBadge={mate.set4?getSetName(gameNames,mate.set4,locale):undefined} getValue={(sheet,name)=>getCondValue(mate.src,sheet,name)} onChange={(sheet,name,val)=>setCondValue(mate.src,sheet,name,val)}/>)}
                              <div className="grid grid-cols-1 items-start gap-2 md:grid-cols-2">{ungrouped.map(renderCard)}</div>
                            </BuffConditionSection>}
                          </div>
                        })()}
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          )}

          {(scope === 'all' || scope === 'global') && (
            <section className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-medium tracking-wide text-giao-text-secondary uppercase">
                <SlidersHorizontal className="h-4 w-4 text-giao-silver" />
                {locale === 'chs' ? '元素共鸣、月兆与自定义加成' : 'Resonance, Moonsign & Custom Bonus'}
              </div>

              {filteredResonance.length > 0 && (
                <div className="grid grid-cols-1 items-start gap-2 md:grid-cols-2">
                  {filteredResonance.map((item) => (
                    <BuffToggleCard
                      key={item.id}
                      def={item.def}
                      value={getCondValue(item.src, item.sheet, item.def.name)}
                      onChange={(v) => setCondValue(item.src, item.sheet, item.def.name, v)}
                      impact={buffImpacts[`${item.src}:${item.sheet}:${item.def.name}`]}
                      locale={locale}
                    />
                  ))}
                </div>
              )}

              <BonusStatsBar
                locale={locale}
                customBuffs={customBuffs}
                onChange={(next) => {
                  if (onSetCustomBuffs) {
                    onSetCustomBuffs(next)
                  } else {
                    onUpdateCustomBuffs(next)
                  }
                }}
              />
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
