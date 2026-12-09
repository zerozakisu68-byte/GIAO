import React, { useMemo, useState } from 'react'
import { ArrowRight, ChevronDown, ChevronUp, Copy, Plus, Shield, Sparkles, SlidersHorizontal, Swords, Trash2, Users } from 'lucide-react'
import {
  allCharacterKeys,
  charKeyToLocCharKey,
  getConditionalTeamLockReason,
  getEffectiveRosterTalents,
  getSheetLocalizedConditionals,
  getSupportBuffCapSuggestion,
  hasStellarFieldProvider,
  isDurinReactionConditional,
  isMoonsignCharacter,
  limitConditionalDef,
  MAX_REPLACE_CANDIDATES,
  resolveStellarField,
  type ArtifactSetKey,
  type CharacterKey,
  type CondCatalogMap,
  type ConditionalInput,
  type ElementKey,
  type GameNamesBundle,
  type ICachedArtifact,
  type ICachedWeapon,
  type ICharacter,
  type InvestmentReplacement,
  type LocalizedConditionalDef,
  type SupportCapStatKey,
  type TeammateInput,
  type TeammateStatOverrides,
  type UiLocale,
  type WeaponKey,
  type WeaponTypeKey,
} from '@giao/go-bridge'
import { ArtifactSetFilterModal } from '../pickers/ArtifactSetFilterModal'
import { CharacterPickerModal, ELEMENT_META } from '../pickers/CharacterPickerModal'
import { WeaponPickerModal } from '../pickers/WeaponPickerModal'
import { equipmentSummary } from '../../utils/equipmentSummary'
import {
  getCharName,
  getSetName,
  getWeaponName,
  safeCharIcon,
  safeWeaponIcon,
} from '../../utils/gameDisplay'
import { BuffToggleCard } from './BuffToggleCard'
import { PrecisionSelect } from '../common/PrecisionSelect'
import { ConditionalTypeGroups, conditionalTypeGroup } from './ConditionalTypeGroups'
import { DurinReactionSelector } from './DurinReactionSelector'
import { CHAR_LEVEL_MILESTONES, formatCharLevelAsc } from './LiveStatsPanel'
import { ScrollReactionSelector } from './ScrollReactionSelector'

const DEFAULT_SUPPORT_WEAPON: Record<WeaponTypeKey, WeaponKey> = {
  sword: 'FavoniusSword',
  claymore: 'FavoniusGreatsword',
  polearm: 'FavoniusLance',
  catalyst: 'ThrillingTalesOfDragonSlayers',
  bow: 'FavoniusWarbow',
}

const RECOMMENDED_SUPPORT_SETS: ArtifactSetKey[] = [
  'NoblesseOblige',
  'ViridescentVenerer',
  'TenacityOfTheMillelith',
  'DeepwoodMemories',
  'ScrollOfTheHeroOfCinderCity',
  'Instructor',
  'ArchaicPetra',
  'SongOfDaysPast',
]

const WEAPON_ASC_CAP = [20, 40, 50, 60, 70, 80, 90] as const

const WEAPON_LEVEL_ASC_MILESTONES: Array<{ label: string; level: number; ascension: 0 | 1 | 2 | 3 | 4 | 5 | 6 }> = [
  { label: 'Lv. 90', level: 90, ascension: 6 },
  { label: 'Lv. 80/90', level: 80, ascension: 6 },
  { label: 'Lv. 80/80', level: 80, ascension: 5 },
  { label: 'Lv. 70/80', level: 70, ascension: 5 },
  { label: 'Lv. 70/70', level: 70, ascension: 4 },
  { label: 'Lv. 60/70', level: 60, ascension: 4 },
  { label: 'Lv. 60/60', level: 60, ascension: 3 },
  { label: 'Lv. 50/60', level: 50, ascension: 3 },
  { label: 'Lv. 50/50', level: 50, ascension: 2 },
  { label: 'Lv. 40/50', level: 40, ascension: 2 },
  { label: 'Lv. 40/40', level: 40, ascension: 1 },
  { label: 'Lv. 20/40', level: 20, ascension: 1 },
  { label: 'Lv. 20/20', level: 20, ascension: 0 },
  { label: 'Lv. 1/20', level: 1, ascension: 0 },
]

const RESONANCE_INFO: Record<ElementKey, { chs: string; en: string }> = {
  pyro: { chs: '双火 · 攻击 +25%', en: 'Pyro · ATK +25%' },
  hydro: { chs: '双水 · 生命 +25%', en: 'Hydro · HP +25%' },
  cryo: { chs: '双冰 · 暴击 +15%', en: 'Cryo · CR +15%' },
  geo: { chs: '双岩 · 护盾增伤/减抗', en: 'Geo · Shield DMG/RES' },
  dendro: { chs: '双草 · 精通加成', en: 'Dendro · EM' },
  anemo: { chs: '双风 · 移速/减CD', en: 'Anemo · SPD/CD' },
  electro: { chs: '双雷 · 雷微粒', en: 'Electro · Particles' },
}

const STAT_OVERRIDE_FIELDS: Array<{ key: SupportCapStatKey; chs: string; en: string; placeholder: string | { chs: string; en: string } }> = [
  { key: 'hp', chs: '生命值', en: 'HP', placeholder: '40000' },
  { key: 'atk', chs: '攻击力', en: 'ATK', placeholder: '4000' },
  { key: 'def', chs: '防御力', en: 'DEF', placeholder: '3200' },
  { key: 'eleMas', chs: '元素精通', en: 'EM', placeholder: '1000' },
  { key: 'enerRech_', chs: '充能 (%)', en: 'ER (%)', placeholder: '200' },
  { key: 'baseAtk', chs: '基础攻击', en: 'Base ATK', placeholder: { chs: '自动', en: 'Auto' } },
]

export { clampWeaponAscension } from '../../utils/weaponLevel'
import { clampWeaponAscension } from '../../utils/weaponLevel'

function pickDefaultWeaponKey(weaponType: WeaponTypeKey, gameNames: GameNamesBundle | null): WeaponKey {
  const preferred = DEFAULT_SUPPORT_WEAPON[weaponType]
  if (!gameNames?.weapons || gameNames.weapons[preferred]) return preferred
  const fallback = (Object.entries(gameNames.weapons).find(([, m]) => m.weaponType === weaponType)?.[0] ?? preferred) as WeaponKey
  return fallback
}

function detectEquippedFourPieceSet(artifacts: readonly ICachedArtifact[]): ArtifactSetKey | '' {
  const counts = new Map<string, number>()
  for (const a of artifacts) counts.set(a.setKey, (counts.get(a.setKey) ?? 0) + 1)
  for (const [setKey, count] of counts) {
    if (count >= 4) return setKey as ArtifactSetKey
  }
  return ''
}

function hasAnyOverride(ov?: TeammateStatOverrides): boolean {
  if (!ov) return false
  return Object.values(ov).some((v) => v !== undefined && Number.isFinite(v))
}

function mergeCapOverrides(
  current: TeammateStatOverrides | undefined,
  capOverrides: TeammateStatOverrides
): TeammateStatOverrides | undefined {
  const next: TeammateStatOverrides = { ...(current ?? {}), ...capOverrides }
  return hasAnyOverride(next) ? next : undefined
}

function removeCapOverrides(
  current: TeammateStatOverrides | undefined,
  capOverrides: TeammateStatOverrides
): TeammateStatOverrides | undefined {
  if (!current) return undefined
  const next: TeammateStatOverrides = { ...current }
  for (const key of Object.keys(capOverrides) as SupportCapStatKey[]) {
    delete next[key]
  }
  return hasAnyOverride(next) ? next : undefined
}

function formatOverrideSummary(ov: TeammateStatOverrides, locale: UiLocale): string {
  const chs = locale === 'chs'
  const parts: string[] = []
  if (ov.hp !== undefined) parts.push(`${chs ? '生命' : 'HP'} ${Math.round(ov.hp)}`)
  if (ov.atk !== undefined) parts.push(`${chs ? '攻击' : 'ATK'} ${Math.round(ov.atk)}`)
  if (ov.def !== undefined) parts.push(`${chs ? '防御' : 'DEF'} ${Math.round(ov.def)}`)
  if (ov.eleMas !== undefined) parts.push(`${chs ? '精通' : 'EM'} ${Math.round(ov.eleMas)}`)
  if (ov.enerRech_ !== undefined) parts.push(`${chs ? '充能' : 'ER'} ${ov.enerRech_}%`)
  if (ov.baseAtk !== undefined) parts.push(`${chs ? '白攻' : 'Base ATK'} ${Math.round(ov.baseAtk)}`)
  return parts.join(' · ')
}

export interface ReplacementDraft {
  id: string
  slotIndex: 1 | 2 | 3
  replacement: InvestmentReplacement | null
  artMode: 'equipped' | 'manual'
  autoCapEnabled: boolean
}

let nextDraftSeq = 1

export function createEmptyReplacementDraft(slotIndex: 1 | 2 | 3 = 1): ReplacementDraft {
  return {
    id: `rep_draft_${nextDraftSeq++}`,
    slotIndex,
    replacement: null,
    artMode: 'manual',
    autoCapEnabled: false,
  }
}

interface Props {
  locale: UiLocale
  gameNames: GameNamesBundle | null
  condCatalog: CondCatalogMap | null
  characters: readonly ICharacter[]
  weapons: ICachedWeapon[]
  allArtifacts: readonly ICachedArtifact[]
  mainCharacter: ICharacter
  teammates: readonly TeammateInput[]
  baseTeamConditionals: readonly ConditionalInput[]
  reoptimize?: boolean
  managedScope?: boolean
  showTargetPreview?: boolean
  drafts: ReplacementDraft[]
  activeDraftId: string
  onSelectDraft: (id: string) => void
  onChangeDrafts: React.Dispatch<React.SetStateAction<ReplacementDraft[]>>
  disabled?: boolean
}

export function InvestmentReplacementPanel({
  locale,
  gameNames,
  condCatalog,
  characters,
  weapons,
  allArtifacts,
  mainCharacter,
  teammates,
  baseTeamConditionals,
  reoptimize = false,
  managedScope = false,
  showTargetPreview = false,
  drafts,
  activeDraftId,
  onSelectDraft,
  onChangeDrafts,
  disabled = false,
}: Props) {
  const chs = locale === 'chs'
  const hasFixedTarget = !managedScope || showTargetPreview || teammates.length === 1
  const [ownedOnly, setOwnedOnly] = useState(managedScope && characters.length > 0)
  const [condSectionOpen, setCondSectionOpen] = useState(true)
  const [charPickerOpen, setCharPickerOpen] = useState(false)
  const [weaponPickerOpen, setWeaponPickerOpen] = useState(false)
  const [setPickerOpen, setSetPickerOpen] = useState(false)

  const activeDraft = drafts.find((d) => d.id === activeDraftId) ?? drafts[0]
  const currentDraftId = activeDraft?.id ?? ''
  const slotIndex = activeDraft?.slotIndex ?? 1
  const artMode = activeDraft?.artMode ?? 'manual'
  const autoCapEnabled = activeDraft?.autoCapEnabled ?? false

  const updateActiveDraft = (updater: (draft: ReplacementDraft) => ReplacementDraft) => {
    onChangeDrafts((prev) => {
      const targetId = prev.some((d) => d.id === currentDraftId) ? currentDraftId : prev[0]?.id
      return prev.map((d) => (d.id === targetId ? updater(d) : d))
    })
  }

  const updateActiveReplacement = (
    updater: (prev: InvestmentReplacement | null) => InvestmentReplacement | null
  ) => {
    updateActiveDraft((draft) => ({
      ...draft,
      replacement: updater(draft.replacement),
    }))
  }

  const activeSlot: 1 | 2 | 3 = (
    teammates[slotIndex - 1] ? slotIndex : 1
  ) as 1 | 2 | 3

  const currentSlotMate = teammates[activeSlot - 1]
  const rep = activeDraft?.replacement ?? null

  const disabledCharKeys = useMemo(() => {
    const blocked = new Set<CharacterKey>()
    const keptChars =
      managedScope && !hasFixedTarget
        ? [mainCharacter, ...teammates.map((t) => t.character)]
        : [
            mainCharacter,
            ...teammates.filter((_, idx) => idx + 1 !== activeSlot).map((t) => t.character),
          ]
    const allKnown = Array.from(
      new Set<CharacterKey>([
        ...allCharacterKeys,
        ...((Object.keys(gameNames?.characters ?? {}) as CharacterKey[]) ?? []),
      ])
    )
    for (const kept of keptChars) {
      blocked.add(kept.key)
      const loc = charKeyToLocCharKey(kept.key)
      if (loc === 'Traveler') {
        for (const ck of allKnown) {
          if (charKeyToLocCharKey(ck) === 'Traveler') blocked.add(ck)
        }
      }
    }
    return Array.from(blocked)
  }, [mainCharacter, teammates, activeSlot, gameNames, managedScope, hasFixedTarget])

  const buildReplacementForCharacter = (
    charKey: CharacterKey,
    targetSlot: 1 | 2 | 3,
    prevTeamConds?: ConditionalInput[]
  ): { replacement: InvestmentReplacement; mode: 'equipped' | 'manual'; autoCap: boolean } => {
    const locKey = charKeyToLocCharKey(charKey)
    const dbChar = characters.find((c) => c.key === charKey)
    const charMeta = gameNames?.characters[charKey]
    const weaponType: WeaponTypeKey = charMeta?.weaponType ?? 'sword'
    const dbWeapon = weapons.find(
      (w) =>
        w.location === locKey &&
        (!gameNames?.weapons[w.key] || gameNames.weapons[w.key]?.weaponType === weaponType)
    )
    const weaponKey = dbWeapon?.key ?? pickDefaultWeaponKey(weaponType, gameNames)
    const weaponRarity = gameNames?.weapons[weaponKey]?.rarity ?? 4
    const maxWepAsc: 4 | 6 = weaponRarity <= 2 ? 4 : 6
    const maxWepLevel = maxWepAsc === 4 ? 70 : 90
    const weaponLevel = Math.min(maxWepLevel, dbWeapon?.level ?? maxWepLevel)
    const weaponAsc = clampWeaponAscension(weaponLevel, dbWeapon?.ascension, maxWepAsc)
    const equippedArts = allArtifacts.filter((a) => a.location === locKey)
    const useDbArts = equippedArts.length > 0
    const capSuggestion = getSupportBuffCapSuggestion(charKey, weaponKey)
    const autoCap = !useDbArts && hasAnyOverride(capSuggestion.overrides)

    return {
      mode: useDbArts ? 'equipped' : 'manual',
      autoCap,
      replacement: {
        slotIndex: targetSlot,
        owned: !!dbChar,
        ownedConstellation: dbChar?.constellation,
        maxConstellation: 6,
        baseWeaponOwnedId: dbWeapon && weaponRarity === 5 ? dbWeapon.id : undefined,
        teammate: {
          character: {
            key: charKey,
            level: dbChar?.level ?? 90,
            ascension: dbChar?.ascension ?? 6,
            constellation: dbChar?.constellation ?? 0,
            talent: {
              auto: Math.min(10, Math.max(1, dbChar?.talent.auto ?? 9)),
              skill: Math.min(10, Math.max(1, dbChar?.talent.skill ?? 9)),
              burst: Math.min(10, Math.max(1, dbChar?.talent.burst ?? 9)),
            },
          },
          weapon: {
            key: weaponKey,
            level: weaponLevel,
            ascension: weaponAsc,
            refinement: (dbWeapon?.refinement ?? 1) as 1 | 2 | 3 | 4 | 5,
            location: '',
            lock: false,
          },
          set4: '',
          artifacts: useDbArts ? equippedArts : [],
          ...(autoCap ? { statOverrides: { ...capSuggestion.overrides } } : {}),
        },
        conditionals: [],
        teamConditionals: prevTeamConds ?? baseTeamConditionals.map((c) => ({ ...c, src: 'all' as const })),
      },
    }
  }

  const handleSlotChange = (nextSlot: 1 | 2 | 3) => {
    updateActiveDraft((draft) => {
      const prev = draft.replacement
      if (!prev) return { ...draft, slotIndex: nextSlot }
      const nextKept = [
        mainCharacter,
        ...teammates.filter((_, idx) => idx + 1 !== nextSlot).map((t) => t.character),
      ]
      const repLoc = charKeyToLocCharKey(prev.teammate.character.key)
      const conflict = nextKept.some(
        (c) => c.key === prev.teammate.character.key || charKeyToLocCharKey(c.key) === repLoc
      )
      if (conflict) {
        return { ...draft, slotIndex: nextSlot, replacement: null, autoCapEnabled: false }
      }
      const nextSrc = String(nextSlot) as ConditionalInput['src']
      const nextKeysAfterSlot = [
        mainCharacter.key,
        ...teammates.map((t, i) => (i + 1 === nextSlot ? prev.teammate.character.key : t.character.key)),
      ]
      const keepsOutsiderMoonsign =
        nextKeysAfterSlot.filter((k) => isMoonsignCharacter(k)).length >= 2 &&
        !isMoonsignCharacter(prev.teammate.character.key)
      return {
        ...draft,
        slotIndex: nextSlot,
        replacement: {
          ...prev,
          slotIndex: nextSlot,
          conditionals: prev.conditionals
            .filter((c) => keepsOutsiderMoonsign || !(c.sheet === 'moonsign' && c.name === 'moonsignAfterSkillBurst'))
            .map((c) => ({ ...c, src: nextSrc })),
        },
      }
    })
  }

  const repChar = rep?.teammate.character
  const repWeapon = rep?.teammate.weapon
  const repCharMeta = repChar ? gameNames?.characters[repChar.key] : undefined
  const repWeaponMeta = repWeapon ? gameNames?.weapons[repWeapon.key] : undefined
  const repWeaponMaxAsc: 4 | 6 = (repWeaponMeta?.rarity ?? 4) <= 2 ? 4 : 6
  const repWeaponMaxLevel = repWeaponMaxAsc === 4 ? 70 : 90
  const repEquippedArts = useMemo(
    () => (repChar ? allArtifacts.filter((a) => a.location === charKeyToLocCharKey(repChar.key)) : []),
    [repChar?.key, allArtifacts]
  )
  const capSuggestion = useMemo(
    () => (repChar ? getSupportBuffCapSuggestion(repChar.key, repWeapon?.key) : null),
    [repChar?.key, repWeapon?.key]
  )
  const useDbEquipment = artMode === 'equipped' && repEquippedArts.length > 0
  const effectiveSet4: ArtifactSetKey | '' = rep
    ? rep.teammate.set4
      ? rep.teammate.set4
      : detectEquippedFourPieceSet(rep.teammate.artifacts ?? [])
    : ''

  const effectiveMaxConstellation = repChar?.constellation ?? 0

  const nextTeamKeys = useMemo(() => {
    if (!repChar) return [mainCharacter.key, ...teammates.map((t) => t.character.key)]
    return [
      mainCharacter.key,
      ...teammates.map((t, idx) => (idx + 1 === activeSlot ? repChar.key : t.character.key)),
    ]
  }, [mainCharacter.key, teammates, activeSlot, repChar])

  const nextElements = useMemo(
    () =>
      nextTeamKeys
        .map((k) => gameNames?.characters[k]?.element)
        .filter((e): e is ElementKey => Boolean(e)),
    [nextTeamKeys, gameNames]
  )

  const nextResonances = useMemo(() => {
    const counts: Partial<Record<ElementKey, number>> = {}
    for (const e of nextElements) counts[e] = (counts[e] ?? 0) + 1
    return (Object.entries(counts) as Array<[ElementKey, number]>)
      .filter(([, count]) => count >= 2)
      .map(([ele]) => ele)
  }, [nextElements])

  const resonanceToggleDefs = useMemo(() => {
    const defs: Array<{ def: LocalizedConditionalDef; sheet: string; name: string }> = []
    if (nextResonances.includes('cryo') && condCatalog?.static?.enemyFrozen) {
      defs.push({ def: condCatalog.static.enemyFrozen, sheet: 'static', name: 'enemyFrozen' })
    }
    if (nextResonances.includes('geo') && condCatalog?.static?.hasShield) {
      defs.push({ def: condCatalog.static.hasShield, sheet: 'static', name: 'hasShield' })
    }
    if (nextResonances.includes('dendro')) {
      if (condCatalog?.reso?.nearbyDendro1) {
        defs.push({ def: condCatalog.reso.nearbyDendro1, sheet: 'reso', name: 'nearbyDendro1' })
      }
      if (condCatalog?.reso?.nearbyDendro2) {
        defs.push({ def: condCatalog.reso.nearbyDendro2, sheet: 'reso', name: 'nearbyDendro2' })
      }
    }
    return defs
  }, [nextResonances, condCatalog])

  const nextTeamMembers = useMemo(() => {
    const base = [
      { key: mainCharacter.key, ascension: mainCharacter.ascension },
      ...teammates.map((t, idx) =>
        repChar && idx + 1 === activeSlot
          ? { key: repChar.key, ascension: repChar.ascension }
          : { key: t.character.key, ascension: t.character.ascension }
      ),
    ]
    return base
  }, [mainCharacter.key, mainCharacter.ascension, teammates, activeSlot, repChar?.key, repChar?.ascension])

  const showStellarField = hasStellarFieldProvider(nextTeamMembers)
  const teamConds = rep?.teamConditionals ?? baseTeamConditionals
  const stellarField = resolveStellarField(nextTeamMembers, teamConds)
  const nextMoonsignCount = useMemo(
    () => nextTeamKeys.filter((k) => isMoonsignCharacter(k)).length,
    [nextTeamKeys]
  )
  const moonsignAscendantDef = condCatalog?.moonsign?.moonsignAfterSkillBurst
  const isNonMoonsignOutsider = Boolean(repChar && nextMoonsignCount >= 2 && !isMoonsignCharacter(repChar.key))

  const getRepCond = (sheet: string, name: string) =>
    rep?.conditionals.find((c) => c.sheet === sheet && c.name === name)?.value

  const setRepCond = (sheet: string, name: string, nextVal: number | string) => {
    updateActiveReplacement((prev) => {
      if (!prev) return prev
      const src = String(prev.slotIndex) as ConditionalInput['src']
      const filtered = prev.conditionals.filter((c) => !(c.sheet === sheet && c.name === name))
      const nextConds =
        nextVal === 0 || nextVal === '0' || nextVal === ''
          ? filtered
          : [...filtered, { src, sheet, name, value: nextVal }]
      return { ...prev, conditionals: nextConds }
    })
  }

  const getTeamCond = (sheet: string, name: string) =>
    teamConds.find((c) => c.src === 'all' && c.sheet === sheet && c.name === name)?.value

  const setTeamCond = (sheet: string, name: string, nextVal: number | string) => {
    updateActiveReplacement((prev) => {
      if (!prev) return prev
      const currentList = prev.teamConditionals ?? baseTeamConditionals.map((c) => ({ ...c, src: 'all' as const }))
      const filtered = currentList.filter((c) => !(c.sheet === sheet && c.name === name))
      const nextList =
        nextVal === 0 || nextVal === '0' || nextVal === ''
          ? filtered
          : [...filtered, { src: 'all' as const, sheet, name, value: nextVal }]
      return { ...prev, teamConditionals: nextList }
    })
  }

  const repCharConds = useMemo(() => {
    if (!repChar) return []
    const owner = {
      key: repChar.key,
      constellation: effectiveMaxConstellation,
      ascension: repChar.ascension,
    }
    return getSheetLocalizedConditionals(repChar.key, { catalog: condCatalog ?? undefined }).map((def) =>
      limitConditionalDef(def, owner)
    )
  }, [repChar?.key, effectiveMaxConstellation, repChar?.ascension, condCatalog])

  const repWeaponConds = useMemo(
    () => (repWeapon ? getSheetLocalizedConditionals(repWeapon.key, { catalog: condCatalog ?? undefined }) : []),
    [repWeapon?.key, condCatalog]
  )

  const repSetConds = useMemo(
    () => (effectiveSet4 ? getSheetLocalizedConditionals(effectiveSet4, { catalog: condCatalog ?? undefined }) : []),
    [effectiveSet4, condCatalog]
  )

  const charLevelOptions = useMemo(() => {
    if (!repChar) return CHAR_LEVEL_MILESTONES
    if (CHAR_LEVEL_MILESTONES.some((m) => m.level === repChar.level && m.ascension === repChar.ascension)) {
      return CHAR_LEVEL_MILESTONES
    }
    return [
      {
        label: formatCharLevelAsc(repChar.level, repChar.ascension),
        level: repChar.level,
        ascension: repChar.ascension,
      },
      ...CHAR_LEVEL_MILESTONES,
    ]
  }, [repChar?.level, repChar?.ascension])

  const weaponLevelOptions = useMemo(() => {
    const baseOpts = WEAPON_LEVEL_ASC_MILESTONES.filter(
      (m) => m.level <= repWeaponMaxLevel && m.ascension <= repWeaponMaxAsc
    )
    if (!repWeapon) return baseOpts
    const curLv = Math.min(repWeaponMaxLevel, repWeapon.level)
    const curAsc = clampWeaponAscension(curLv, repWeapon.ascension, repWeaponMaxAsc)
    if (baseOpts.some((m) => m.level === curLv && m.ascension === curAsc)) return baseOpts
    const cap = WEAPON_ASC_CAP[curAsc] ?? repWeaponMaxLevel
    return [
      { label: `Lv. ${curLv}/${cap}`, level: curLv, ascension: curAsc },
      ...baseOpts,
    ]
  }, [repWeapon?.level, repWeapon?.ascension, repWeaponMaxLevel, repWeaponMaxAsc])

  if (teammates.length === 0) {
    return (
      <div className="p-4 rounded-xl border border-giao-warning/40 bg-giao-warning/10 text-sm text-giao-warning">
        {chs
          ? '当前为单人队伍，暂无可替换的队友。请先在第一步编入至少 1 名队友后再使用替换队友对比。'
          : 'No teammates in the current team. Add at least one teammate first to compare replacements.'}
      </div>
    )
  }

  const getCharCondLockReason = (def: LocalizedConditionalDef): string | undefined => {
    if (!repChar) return undefined
    if (def.minConstellation && effectiveMaxConstellation < def.minConstellation) {
      return chs ? `需 ${def.minConstellation} 命` : `Requires C${def.minConstellation}`
    }
    if (def.minAscension && repChar.ascension < def.minAscension) {
      return chs ? `需突破 ${def.minAscension}` : `Requires Asc ${def.minAscension}`
    }
    return managedScope ? undefined : getConditionalTeamLockReason(def.sheet, def.name, nextElements, locale)
  }

  const updateRepTeammate = (patch: Partial<TeammateInput>) => {
    updateActiveReplacement((prev) => (prev ? { ...prev, teammate: { ...prev.teammate, ...patch } } : prev))
  }

  const updateRepChar = (patch: Partial<ICharacter>) => {
    updateActiveReplacement((prev) => {
      if (!prev) return prev
      const nextChar = { ...prev.teammate.character, ...patch }
      return {
        ...prev,
        teammate: { ...prev.teammate, character: nextChar },
      }
    })
  }

  const updateRepWeapon = (patch: Partial<TeammateInput['weapon']>) => {
    updateActiveReplacement((prev) =>
      prev
        ? { ...prev, teammate: { ...prev.teammate, weapon: { ...prev.teammate.weapon, ...patch } } }
        : prev
    )
  }

  const updateStatOverride = (key: SupportCapStatKey, raw: string) => {
    const trimmed = raw.trim()
    const num = trimmed === '' ? undefined : Number(trimmed)
    updateActiveDraft((draft) => {
      const prev = draft.replacement
      if (!prev) return draft
      const nextOv: TeammateStatOverrides = { ...(prev.teammate.statOverrides ?? {}) }
      if (num === undefined || !Number.isFinite(num) || num <= 0) {
        delete nextOv[key]
      } else {
        nextOv[key] = num
      }
      const suggestion = getSupportBuffCapSuggestion(prev.teammate.character.key, prev.teammate.weapon.key)
      const capTarget = suggestion.overrides[key]
      const editedCappedKey = capTarget !== undefined && nextOv[key] !== capTarget
      return {
        ...draft,
        autoCapEnabled: editedCappedKey ? false : draft.autoCapEnabled,
        replacement: {
          ...prev,
          teammate: {
            ...prev.teammate,
            statOverrides: hasAnyOverride(nextOv) ? nextOv : undefined,
          },
        },
      }
    })
  }

  const toggleAutoCap = (enabled: boolean) => {
    updateActiveDraft((draft) => {
      const prev = draft.replacement
      if (!prev) return { ...draft, autoCapEnabled: enabled }
      const suggestion = getSupportBuffCapSuggestion(prev.teammate.character.key, prev.teammate.weapon.key)
      const nextOv = enabled
        ? hasAnyOverride(suggestion.overrides)
          ? mergeCapOverrides(prev.teammate.statOverrides, suggestion.overrides)
          : prev.teammate.statOverrides
        : removeCapOverrides(prev.teammate.statOverrides, suggestion.overrides)
      return {
        ...draft,
        autoCapEnabled: enabled,
        replacement: {
          ...prev,
          teammate: {
            ...prev.teammate,
            statOverrides: nextOv,
          },
        },
      }
    })
  }

  const handleAddDraft = () => {
    const next = createEmptyReplacementDraft(activeSlot)
    onChangeDrafts((prev) => [...prev, next])
    onSelectDraft(next.id)
  }

  const handleDuplicateDraft = () => {
    if (!activeDraft || !activeDraft.replacement) return
    const cloned = createEmptyReplacementDraft(activeSlot)
    const nextDraft: ReplacementDraft = {
      ...cloned,
      artMode: activeDraft.artMode,
      autoCapEnabled: activeDraft.autoCapEnabled,
      replacement: {
        ...structuredClone(activeDraft.replacement),
        id: cloned.id,
      },
    }
    onChangeDrafts((prev) => [...prev, nextDraft])
    onSelectDraft(nextDraft.id)
  }

  const handleRemoveDraft = (id: string) => {
    if (drafts.length <= 1) {
      updateActiveDraft((draft) => ({ ...draft, replacement: null, autoCapEnabled: false }))
      return
    }
    const idx = drafts.findIndex((d) => d.id === id)
    const remaining = drafts.filter((d) => d.id !== id)
    onChangeDrafts(remaining)
    if (id === currentDraftId && remaining.length > 0) {
      const nextFocus = remaining[Math.max(0, Math.min(idx, remaining.length - 1))]!
      onSelectDraft(nextFocus.id)
    }
  }

  const selectClass = 'h-8 bg-giao-input border border-giao-hairline-strong hover:border-giao-text-muted/40 rounded-lg px-2 text-xs text-giao-text focus:outline-none focus:border-giao-primary transition-colors'
  const btnClass = 'px-2.5 h-8 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover hover:border-giao-primary/60 text-xs font-medium text-giao-text-secondary hover:text-giao-text cursor-pointer disabled:opacity-40 transition-colors'
  const curWeaponLevel = repWeapon ? Math.min(repWeaponMaxLevel, repWeapon.level) : 90
  const curWeaponAsc = repWeapon ? clampWeaponAscension(curWeaponLevel, repWeapon.ascension, repWeaponMaxAsc) : 6
  const currentOverrides = rep?.teammate.statOverrides
  const hasCapSuggestion = Boolean(capSuggestion && hasAnyOverride(capSuggestion.overrides))
  const activeRepCondCount = rep?.conditionals.length ?? 0

  const configuredCount = drafts.filter((d) => d.replacement !== null).length

  return (
    <div className="investment-replacement-editor space-y-3">
      {/* Row 0: Multi-Candidate Replacement Queue Bar */}
      {(drafts.length > 1 || configuredCount > 0) && (
        <div
          aria-label={chs ? '替换对比方案列表' : 'Replacement candidate list'}
          className="p-2.5 rounded-xl border border-giao-hairline bg-giao-panel flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="text-xs font-medium text-giao-text-muted mr-1">
              {chs
                ? `对比方案 (${configuredCount}/${drafts.length})${managedScope ? ` · 最多 ${MAX_REPLACE_CANDIDATES} 名角色` : ''}`
                : `Candidates (${configuredCount}/${drafts.length})${managedScope ? ` · max ${MAX_REPLACE_CANDIDATES} chars` : ''}`}
            </span>
            {drafts.map((d, idx) => {
              const isSelected = d.id === currentDraftId
              const dRep = d.replacement
              const dMate = teammates[(dRep?.slotIndex ?? d.slotIndex) - 1]
              const dConstText = dRep
                ? dRep.constellations && dRep.constellations.length > 1
                  ? `C${Math.min(...dRep.constellations)}–C${Math.max(...dRep.constellations)}`
                  : `C${dRep.teammate.character.constellation}`
                : ''
              return (
                <div
                  key={d.id}
                  className={`inline-flex items-center rounded-lg border text-xs transition-colors ${
                    isSelected
                      ? 'amg-selected-chip'
                      : 'border-giao-hairline-strong bg-giao-input text-giao-text-secondary hover:bg-giao-card-hover'
                  }`}
                >
                  <button
                    type="button"
                    disabled={disabled}
                    aria-pressed={isSelected}
                    onClick={() => onSelectDraft(d.id)}
                    className="px-2.5 py-1 flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <span className="text-xs giao-num tabular-nums text-giao-text-muted">#{idx + 1}</span>
                    {dRep ? (
                      <>
                        <img
                          src={safeCharIcon(dRep.teammate.character.key)}
                          alt=""
                          className="w-4 h-4 rounded-full object-cover"
                        />
                        <span className="font-medium">
                          {hasFixedTarget && dMate ? `${getCharName(gameNames, dMate.character.key, locale)}→` : ''}
                          {getCharName(gameNames, dRep.teammate.character.key, locale)} {dConstText}
                        </span>
                        <span className="text-xs text-giao-text-muted hidden sm:inline">
                          · {getWeaponName(gameNames, dRep.teammate.weapon.key, locale)} R{dRep.teammate.weapon.refinement}
                        </span>
                      </>
                    ) : (
                      <span className="text-giao-text-muted">{chs ? '未选角色' : 'Empty'}</span>
                    )}
                  </button>
                  {drafts.length > 1 && (
                    <button
                      type="button"
                      disabled={disabled}
                      aria-label={chs ? `删除对比方案 ${idx + 1}` : `Remove candidate ${idx + 1}`}
                      onClick={() => handleRemoveDraft(d.id)}
                      className="px-1.5 py-1 text-giao-text-muted hover:text-giao-negative border-l border-giao-hairline cursor-pointer disabled:opacity-40"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )
            })}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {rep && (
              <button
                type="button"
                disabled={disabled || drafts.length >= 12}
                onClick={handleDuplicateDraft}
                className="px-2.5 h-7 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-xs text-giao-text-secondary hover:text-giao-text flex items-center gap-1 cursor-pointer disabled:opacity-40 transition-colors"
              >
                <Copy className="w-3 h-3" />
                <span>{chs ? '复制方案' : 'Duplicate'}</span>
              </button>
            )}
            <button
              type="button"
              disabled={disabled || drafts.length >= 12}
              onClick={handleAddDraft}
              className="px-2.5 h-7 rounded-lg border border-giao-primary/45 bg-giao-primary/12 hover:bg-giao-primary/22 text-xs font-medium text-giao-primary flex items-center gap-1 cursor-pointer disabled:opacity-40 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{chs ? '添加对比方案' : 'Add Candidate'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Row 1: Visual 4-Character Roster Bar + Swap Arrow Card */}
      <div className="p-3.5 rounded-xl border border-giao-hairline bg-giao-panel space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-medium text-giao-text">
            <Users className="w-3.5 h-3.5 text-giao-primary" />
            <span>{chs ? managedScope ? '候选角色配置（与金数分配共用）' : '点击要替换的队友位置，并选择替换角色' : 'Candidate settings'}</span>
          </div>
          <span className="text-xs text-giao-text-muted">
            {chs ? '仅对比计算，不修改角色库与当前队伍' : 'Comparison only; saved team stays untouched'}
          </span>
        </div>

        {/* Interactive 4-Slot Team Bar */}
        {!managedScope && <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {/* Slot 0: Focused Main DPS (Locked) */}
          <div className="p-2 rounded-xl border border-giao-primary/40 bg-giao-primary/8 flex items-center gap-2.5">
            <img
              src={safeCharIcon(mainCharacter.key)}
              alt={getCharName(gameNames, mainCharacter.key, locale)}
              className="w-9 h-9 rounded-full object-cover border border-giao-primary/60 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-xs font-medium text-giao-primary">{chs ? '计算目标' : 'Main DPS'}</div>
              <div className="text-xs font-medium text-giao-text truncate">
                {getCharName(gameNames, mainCharacter.key, locale)}
              </div>
              <div className="text-xs text-giao-text-muted giao-num tabular-nums">
                C{mainCharacter.constellation} · Lv.{mainCharacter.level}
              </div>
            </div>
          </div>

          {/* Slots 1..3: Selectable Teammate Cards */}
          {teammates.map((mate, idx) => {
            const s = (idx + 1) as 1 | 2 | 3
            const selected = activeSlot === s
            return (
              <button
                key={`${s}-${mate.character.key}`}
                type="button"
                disabled={disabled}
                aria-pressed={selected}
                onClick={() => handleSlotChange(s)}
                className={`p-2 rounded-xl border text-left flex items-center gap-2.5 transition-colors duration-150 cursor-pointer disabled:opacity-40 ${
                  selected
                    ? 'border-giao-primary/70 bg-giao-primary/12 ring-1 ring-giao-primary/35'
                    : 'border-giao-hairline bg-giao-card hover:bg-giao-card-hover'
                }`}
              >
                <img
                  src={safeCharIcon(mate.character.key)}
                  alt={getCharName(gameNames, mate.character.key, locale)}
                  className="w-9 h-9 rounded-full object-cover border border-giao-hairline-strong shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className={`text-xs font-medium ${selected ? 'text-giao-primary' : 'text-giao-text-muted'}`}>
                      {chs ? `队友 ${s}` : `Slot ${s}`}
                    </span>
                    {selected && (
                      <span className="px-1.5 py-0.5 rounded bg-giao-primary/18 text-xs leading-none font-medium text-giao-primary">
                        {chs ? '待替换' : 'Target'}
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-medium text-giao-text truncate">
                    {getCharName(gameNames, mate.character.key, locale)}
                  </div>
                  <div className="text-xs text-giao-text-muted giao-num tabular-nums truncate">
                    C{mate.character.constellation} · {getWeaponName(gameNames, mate.weapon.key, locale)}
                  </div>
                </div>
              </button>
            )
          })}
        </div>}

        {managedScope && <label className="inline-flex items-center gap-2 text-xs text-giao-text-secondary cursor-pointer"><input type="checkbox" aria-label={chs ? '仅显示已有替换角色' : 'Show owned replacement characters only'} checked={ownedOnly} onChange={e => setOwnedOnly(e.target.checked)} />{chs ? '仅显示已有角色（含四星）' : 'Owned characters only'}</label>}
        {/* Visual Swap Preview Strip: Original Teammate -> Replacement Character */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
          {hasFixedTarget && currentSlotMate && (() => {
            const oldEff = getEffectiveRosterTalents(
              currentSlotMate.character.key,
              currentSlotMate.character.constellation,
              currentSlotMate.character.talent,
              gameNames
            )
            return (
              <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-giao-hairline bg-giao-card flex-1 min-w-0">
                <img
                  src={safeCharIcon(currentSlotMate.character.key)}
                  alt={getCharName(gameNames, currentSlotMate.character.key, locale)}
                  className="w-9 h-9 rounded-full object-cover border border-giao-hairline-strong shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs text-giao-text-muted">{chs ? `原队友 ${activeSlot}` : `Current Slot ${activeSlot}`}</div>
                  <div className="text-xs font-medium text-giao-text truncate">
                    {getCharName(gameNames, currentSlotMate.character.key, locale)} · C{currentSlotMate.character.constellation}
                  </div>
                  <div
                    className="text-xs text-giao-text-muted giao-num tabular-nums truncate"
                    title={
                      oldEff.auto > currentSlotMate.character.talent.auto ||
                      oldEff.skill > currentSlotMate.character.talent.skill ||
                      oldEff.burst > currentSlotMate.character.talent.burst
                        ? chs
                          ? `基础天赋 ${currentSlotMate.character.talent.auto}/${currentSlotMate.character.talent.skill}/${currentSlotMate.character.talent.burst}（已含命座 +3）`
                          : `Base ${currentSlotMate.character.talent.auto}/${currentSlotMate.character.talent.skill}/${currentSlotMate.character.talent.burst} (includes C3/C5 +3)`
                        : undefined
                    }
                  >
                    Lv.{currentSlotMate.character.level} · {oldEff.auto}/{oldEff.skill}/{oldEff.burst} · {getWeaponName(gameNames, currentSlotMate.weapon.key, locale)} R{currentSlotMate.weapon.refinement}
                  </div>
                </div>
              </div>
            )
          })()}

          {hasFixedTarget && <div className="flex items-center justify-center shrink-0 text-giao-primary">
            <ArrowRight className="w-5 h-5 rotate-90 sm:rotate-0" />
          </div>}

          <div className="flex items-center gap-2 flex-1 min-w-0">
            <button
              type="button"
              disabled={disabled}
              aria-label={chs ? '选择替换角色' : 'Select replacement character'}
              onClick={() => setCharPickerOpen(true)}
              className={`flex-1 flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition-colors duration-150 cursor-pointer disabled:opacity-40 ${
                repChar
                  ? 'border-giao-primary/55 bg-giao-primary/10 hover:bg-giao-primary/14'
                  : 'border-dashed border-giao-primary/55 bg-giao-primary/[0.06] hover:bg-giao-primary/12'
              }`}
            >
              {repChar ? (
                <>
                  <img
                    src={safeCharIcon(repChar.key)}
                    alt={getCharName(gameNames, repChar.key, locale)}
                    className="w-9 h-9 rounded-full object-cover border border-giao-primary/60 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs text-giao-primary font-medium">{chs ? managedScope ? '候选角色（点击更换）' : '替换为（点击更换）' : 'Candidate (change)'}</div>
                    <div className="text-sm font-semibold text-giao-text truncate">
                      {getCharName(gameNames, repChar.key, locale)}
                    </div>
                  </div>
                </>
              ) : (
                <div className="py-1 text-sm font-medium text-giao-primary">
                  {chs ? '+ 点击选择替换角色' : '+ Choose replacement character'}
                </div>
              )}
            </button>
            {rep && (
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  updateActiveDraft((draft) => ({ ...draft, replacement: null, autoCapEnabled: false }))
                }}
                className={btnClass}
              >
                {chs ? '清空' : 'Clear'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Row 2: Replacement Character Stats, Multi-Constellation Ladder, Weapon & Artifacts */}
      {rep && repChar && repWeapon && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {/* Left Card: Character Build + Multi-Constellation Ladder */}
            <div className="p-3.5 rounded-xl border border-giao-hairline bg-giao-card space-y-3">
              <div className="flex items-center justify-between">
                <strong className="text-xs font-medium text-giao-text-secondary flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-giao-primary" />
                  {chs ? '替换角色练度与命座' : 'Character Stats & Constellations'}
                </strong>
                {repCharMeta?.element && (
                  <span className={`px-2 py-0.5 rounded-md border text-xs ${ELEMENT_META[repCharMeta.element].badge}`}>
                    {ELEMENT_META[repCharMeta.element][locale]}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <label className="space-y-1">
                  <span className="text-xs text-giao-text-muted block">{chs ? '等级 / 突破' : 'Level / Asc'}</span>
                  <PrecisionSelect
                    variant="well"
                    wrapperClassName="w-full"
                    aria-label={chs ? '替换角色等级突破' : 'Replacement level'}
                    disabled={disabled}
                    className="h-8 text-xs giao-num"
                    value={`${repChar.level}/${repChar.ascension}`}
                    onChange={(e) => {
                      const [lv, asc] = e.target.value.split('/').map(Number)
                      updateRepChar({ level: lv!, ascension: asc as 0 | 1 | 2 | 3 | 4 | 5 | 6 })
                    }}
                  >
                    {charLevelOptions.map((m) => (
                      <option key={`${m.level}/${m.ascension}`} value={`${m.level}/${m.ascension}`}>
                        {m.label}
                      </option>
                    ))}
                  </PrecisionSelect>
                </label>

                <label className="space-y-1">
                  <span className="text-xs text-giao-text-muted block">{chs ? '命座' : 'Constellation'}</span>
                  <PrecisionSelect
                    variant="well"
                    wrapperClassName="w-full"
                    aria-label={chs ? '替换角色命座' : 'Replacement constellation'}
                    disabled={disabled}
                    className="h-8 text-xs giao-num"
                    value={repChar.constellation}
                    onChange={(e) => updateRepChar({ constellation: Number(e.target.value) })}
                  >
                    {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                      <option key={n} value={n}>
                        C{n}
                      </option>
                    ))}
                  </PrecisionSelect>
                </label>
              </div>

              {(() => {
                const repEff = getEffectiveRosterTalents(
                  repChar.key,
                  repChar.constellation,
                  repChar.talent,
                  gameNames
                )
                return (
                  <div className="space-y-1">
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      {(
                        [
                          ['auto', chs ? '普攻 A' : 'Normal A'],
                          ['skill', chs ? '战技 E' : 'Skill E'],
                          ['burst', chs ? '爆发 Q' : 'Burst Q'],
                        ] as const
                      ).map(([field, labelText]) => {
                        const baseVal = repChar.talent[field]
                        const effVal = repEff[field]
                        const bonus = Math.max(0, effVal - baseVal)
                        return (
                          <label
                            key={field}
                            className="space-y-1"
                            title={
                              bonus > 0
                                ? chs
                                  ? `基础 Lv.${baseVal} + 命座 +${bonus} = 生效 Lv.${effVal}`
                                  : `Base Lv.${baseVal} + Constellation +${bonus} = Effective Lv.${effVal}`
                                : undefined
                            }
                          >
                            <span className="text-xs text-giao-text-muted flex items-center justify-between">
                              <span>{labelText}</span>
                              {bonus > 0 && (
                                <span className="text-xs giao-num font-semibold text-giao-primary">+{bonus}</span>
                              )}
                            </span>
                            <PrecisionSelect
                              variant="well"
                              wrapperClassName="w-full"
                              accent={bonus > 0}
                              aria-label={`${chs ? '替换角色' : 'Replacement '}${labelText}`}
                              disabled={disabled}
                              className={`h-8 text-xs giao-num ${bonus > 0 ? 'font-medium' : ''}`}
                              value={baseVal}
                              onChange={(e) =>
                                updateActiveReplacement((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        teammate: {
                                          ...prev.teammate,
                                          character: {
                                            ...prev.teammate.character,
                                            talent: { ...prev.teammate.character.talent, [field]: Number(e.target.value) },
                                          },
                                        },
                                      }
                                    : prev
                                )
                              }
                            >
                              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((lv) => (
                                <option key={lv} value={lv} className="bg-giao-panel text-giao-text">
                                  Lv.{lv + bonus}
                                </option>
                              ))}
                            </PrecisionSelect>
                          </label>
                        )
                      })}
                    </div>
                  </div>
                )
              })()}
            </div>

            {/* Right Card: Weapon & Artifact Set */}
            <div className="p-3.5 rounded-xl border border-giao-hairline bg-giao-card space-y-3">
              <strong className="text-xs font-medium text-giao-primary flex items-center gap-1.5">
                <Swords className="w-3.5 h-3.5" />
                {chs ? '替换角色武器与圣遗物' : 'Weapon & Artifacts'}
              </strong>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={chs ? '选择替换角色武器' : 'Select replacement weapon'}
                  onClick={() => setWeaponPickerOpen(true)}
                  className="flex-1 h-8 flex items-center gap-2 px-2.5 rounded-lg border border-giao-hairline-strong hover:border-giao-primary/60 bg-giao-input text-xs text-giao-text cursor-pointer disabled:opacity-40 transition-colors"
                >
                  <img
                    src={safeWeaponIcon(repWeapon.key)}
                    alt={getWeaponName(gameNames, repWeapon.key, locale)}
                    className="w-5 h-5 object-contain shrink-0"
                  />
                  <span className="truncate font-medium">
                    {getWeaponName(gameNames, repWeapon.key, locale)}
                  </span>
                </button>
                <PrecisionSelect
                  variant="well"
                  aria-label={chs ? '替换角色武器等级' : 'Replacement weapon level'}
                  disabled={disabled}
                  className="h-8 text-xs giao-num"
                  value={`${curWeaponLevel}/${curWeaponAsc}`}
                  onChange={(e) => {
                    const [lv, asc] = e.target.value.split('/').map(Number)
                    updateRepWeapon({
                      level: lv!,
                      ascension: clampWeaponAscension(lv!, asc, repWeaponMaxAsc),
                    })
                  }}
                >
                  {weaponLevelOptions.map((m) => (
                    <option key={`${m.level}/${m.ascension}`} value={`${m.level}/${m.ascension}`}>
                      {m.label}
                    </option>
                  ))}
                </PrecisionSelect>
                <PrecisionSelect
                  variant="well"
                  aria-label={chs ? '替换角色武器精炼' : 'Replacement weapon refinement'}
                  disabled={disabled}
                  className="h-8 text-xs giao-num"
                  value={repWeapon.refinement}
                  onChange={(e) =>
                    updateRepWeapon({ refinement: Number(e.target.value) as 1 | 2 | 3 | 4 | 5 })
                  }
                >
                  {[1, 2, 3, 4, 5].map((r) => (
                    <option key={r} value={r}>
                      R{r}
                    </option>
                  ))}
                </PrecisionSelect>
              </div>

              <div className="space-y-2 text-xs pt-2 border-t border-giao-hairline">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="replace-art-mode"
                      disabled={disabled || repEquippedArts.length === 0}
                      checked={useDbEquipment}
                      onChange={() => {
                        updateActiveDraft((draft) => {
                          const prev = draft.replacement
                          if (!prev) return { ...draft, artMode: 'equipped' }
                          const oldManualSet = prev.teammate.set4
                          const equippedSet4 = detectEquippedFourPieceSet(repEquippedArts)
                          return {
                            ...draft,
                            artMode: 'equipped',
                            replacement: {
                              ...prev,
                              teammate: { ...prev.teammate, artifacts: repEquippedArts, set4: '' },
                              conditionals:
                                oldManualSet && oldManualSet !== equippedSet4
                                  ? prev.conditionals.filter((c) => c.sheet !== oldManualSet)
                                  : prev.conditionals,
                            },
                          }
                        })
                      }}
                    />
                    <span>
                      {chs
                        ? `沿用角色库已装备 (${repEquippedArts.length} 件)`
                        : `Use equipped (${repEquippedArts.length})`}
                    </span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="replace-art-mode"
                      disabled={disabled}
                      checked={!useDbEquipment}
                      onChange={() => {
                        updateActiveDraft((draft) => ({
                          ...draft,
                          artMode: 'manual',
                          replacement: draft.replacement
                            ? {
                                ...draft.replacement,
                                teammate: {
                                  ...draft.replacement.teammate,
                                  artifacts: repEquippedArts,
                                  set4: effectiveSet4 || '',
                                },
                              }
                            : null,
                        }))
                      }}
                    />
                    <span>{chs ? '手动指定辅助 4 件套' : 'Manual 4pc support set'}</span>
                  </label>
                </div>

                {useDbEquipment ? (
                  <p className="text-xs text-giao-positive bg-giao-positive/10 border border-giao-positive/25 rounded-lg px-2.5 py-1.5">
                    {equipmentSummary(rep.teammate.artifacts ?? [], gameNames, locale)}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={disabled}
                        aria-label={chs ? '选择替换角色辅助套装' : 'Select replacement 4pc set'}
                        onClick={() => setSetPickerOpen(true)}
                        className={`${btnClass} flex-1 text-left text-giao-primary`}
                      >
                        {rep.teammate.set4
                          ? `${getSetName(gameNames, rep.teammate.set4, locale)}${chs ? '（4件套）' : ' (4pc)'}`
                          : chs
                            ? '未指定辅助 4 件套（点击选择）'
                            : 'No 4pc set (click to select)'}
                      </button>
                      {rep.teammate.set4 && (
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            updateActiveReplacement((prev) => {
                              if (!prev) return prev
                              const oldSet = prev.teammate.set4
                              return {
                                ...prev,
                                teammate: { ...prev.teammate, set4: '' },
                                conditionals: prev.conditionals.filter((c) => c.sheet !== oldSet),
                              }
                            })
                          }}
                          className={btnClass}
                        >
                          {chs ? '清除' : 'Clear'}
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-giao-text-muted">
                      {repEquippedArts.length > 0
                        ? chs
                          ? `保留角色库 ${repEquippedArts.length} 件装备主副词条，仅替换 4 件套效果。`
                          : `Preserving main/substats from ${repEquippedArts.length} equipped pieces; overriding 4pc set only.`
                        : chs
                          ? '该角色仓库暂无已穿装备，下方已按吃满规则就绪或可手填面板。'
                          : 'No equipped artifacts in inventory; use the stat override bar below if needed.'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Row 2.5: Compact Inline Stat Overrides & Auto-Cap Bar */}
          <div className="p-3.5 rounded-xl border border-giao-hairline bg-giao-panel space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-xs font-medium text-giao-silver flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-giao-primary" />
                  {chs ? '关键面板（转模吃满 / 手动微调）' : 'Stat Overrides (Auto-Cap / Manual)'}
                </strong>
                {currentOverrides && hasAnyOverride(currentOverrides) && (
                  <span className="px-2 py-0.5 rounded-md bg-giao-positive/15 border border-giao-positive/35 text-xs text-giao-positive giao-num">
                    {formatOverrideSummary(currentOverrides, locale)}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 text-xs">
                {hasCapSuggestion && (
                  <label className="flex items-center gap-1.5 cursor-pointer text-giao-positive">
                    <input
                      type="checkbox"
                      aria-label={chs ? '转模属性按上限吃满' : 'Auto-fill support buff caps'}
                      disabled={disabled}
                      checked={autoCapEnabled}
                      onChange={(e) => toggleAutoCap(e.target.checked)}
                    />
                    <span>{chs ? '转模属性按上限吃满' : 'Auto-fill buff caps'}</span>
                  </label>
                )}
                {currentOverrides && hasAnyOverride(currentOverrides) && (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      updateActiveDraft((draft) => ({
                        ...draft,
                        autoCapEnabled: false,
                        replacement: draft.replacement
                          ? { ...draft.replacement, teammate: { ...draft.replacement.teammate, statOverrides: undefined } }
                          : null,
                      }))
                    }}
                    className="text-giao-accent hover:underline cursor-pointer"
                  >
                    {chs ? '清空覆盖' : 'Reset'}
                  </button>
                )}
              </div>
            </div>

            {(capSuggestion?.notes.length || capSuggestion?.uncappedStats.length || isNonMoonsignOutsider) ? (
              <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs">
                {capSuggestion?.notes.length ? (
                  <span className="text-giao-positive/90">
                    {chs ? '官方吃满（仅填相关属性，保留其他手填值）：' : 'Official cap (only updates relevant stats): '}
                    {capSuggestion.notes.map((n) => n[locale]).join(chs ? '；' : '; ')}
                  </span>
                ) : null}
                {capSuggestion?.uncappedStats.length ? (
                  <span className="text-giao-warning/90">
                    {capSuggestion.uncappedStats.map((u) => u[locale]).join(chs ? '；' : '; ')}
                  </span>
                ) : null}
                {isNonMoonsignOutsider ? (
                  <span className="text-giao-accent/90">
                    {chs
                      ? '月兆满辉外地人增伤（上限 36%）实战较难吃满，请按实际面板手填对应属性（不自动吃满）。'
                      : 'Moonsign Ascendant non-Moonsign buff (max 36%) is kept manual — enter your actual stat above.'}
                  </span>
                ) : null}
              </div>
            ) : null}

            <div className="grid grid-cols-3 md:grid-cols-6 gap-2 text-xs">
              {STAT_OVERRIDE_FIELDS.map((field) => (
                <label key={field.key} className="space-y-0.5">
                  <span className="text-xs text-giao-text-muted block">{field[locale]}</span>
                  <input
                    type="number"
                    aria-label={`${chs ? '替换角色面板覆盖 ' : 'Replacement override '}${field[locale]}`}
                    disabled={disabled}
                    min={0}
                    step="any"
                    placeholder={typeof field.placeholder === 'string' ? field.placeholder : field.placeholder[locale]}
                    value={currentOverrides?.[field.key] ?? ''}
                    onChange={(e) => updateStatOverride(field.key, e.target.value)}
                    className={`${selectClass} w-full giao-num`}
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Row 3: Collapsible Replacement Conditionals + Post-Replacement Team Resonance */}
          <div className="rounded-xl border border-giao-hairline bg-giao-card overflow-hidden">
            <button
              type="button"
              onClick={() => setCondSectionOpen((v) => !v)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 bg-giao-panel hover:bg-giao-card-hover transition-colors cursor-pointer"
            >
              <div className="flex flex-wrap items-center gap-2 text-left">
                <strong className="text-xs font-medium text-giao-primary">
                  {chs
                    ? `${getCharName(gameNames, repChar.key, locale)} 触发条件（角色 / 武器 / 套装）`
                    : `${getCharName(gameNames, repChar.key, locale)} Conditionals`}
                </strong>
                <span className={`px-1.5 py-0.5 rounded text-xs giao-num tabular-nums font-medium ${activeRepCondCount > 0 ? 'bg-giao-primary/16 text-giao-primary' : 'bg-giao-input text-giao-text-muted'}`}>
                  {chs ? `已启用 ${activeRepCondCount} 项` : `${activeRepCondCount} active`}
                </span>
              </div>
              {condSectionOpen ? <ChevronUp className="w-4 h-4 text-giao-text-muted shrink-0" /> : <ChevronDown className="w-4 h-4 text-giao-text-muted shrink-0" />}
            </button>

            {condSectionOpen && (
              <div className="p-3 space-y-3 border-t border-giao-hairline">
                {repCharConds.length === 0 &&
                repWeaponConds.length === 0 &&
                repSetConds.length === 0 &&
                !(isNonMoonsignOutsider && moonsignAscendantDef) ? (
                  <p className="text-xs text-giao-text-muted">
                    {chs
                      ? '该替换角色、当前武器与套装暂无需要手动勾选的条件（常驻被动自动生效）。'
                      : 'No manual toggleable conditionals for this replacement character, weapon, or set.'}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 items-start">
                    <ConditionalTypeGroups
                      defs={repCharConds}
                      locale={locale}
                      constellation={effectiveMaxConstellation}
                      ascension={repChar.ascension}
                      getValue={(name) => getRepCond(repChar.key, name)}
                      onChange={(name, v) => setRepCond(repChar.key, name, v)}
                    />
                    {repCharConds
                      .filter((d) => !conditionalTypeGroup(d))
                      .map((def) => {
                        if (def.sheet === 'Durin' && isDurinReactionConditional(def.name)) {
                          return def.name === 'a1WhiteAnemo' ? (
                            <DurinReactionSelector
                              key="rep-durin-reactions"
                              locale={locale}
                              constellation={effectiveMaxConstellation}
                              getValue={(name) => getRepCond('Durin', name)}
                              onChange={(name, v) => setRepCond('Durin', name, v)}
                            />
                          ) : null
                        }
                        return (
                          <BuffToggleCard
                            key={`char:${def.name}`}
                            def={def}
                            value={getRepCond(def.sheet, def.name)}
                            onChange={(v) => setRepCond(def.sheet, def.name, v)}
                            locale={locale}
                            compact
                            sourceBadge={chs ? '角色' : 'Char'}
                            lockedReason={getCharCondLockReason(def)}
                          />
                        )
                      })}
                    {repWeaponConds.map((def) => (
                      <BuffToggleCard
                        key={`wep:${def.sheet}:${def.name}`}
                        def={def}
                        weaponRefinement={repWeapon.refinement}
                        value={getRepCond(def.sheet, def.name)}
                        onChange={(v) => setRepCond(def.sheet, def.name, v)}
                        locale={locale}
                        compact
                        sourceBadge={getWeaponName(gameNames, repWeapon.key, locale)}
                      />
                    ))}
                    {effectiveSet4 === 'ScrollOfTheHeroOfCinderCity' ? (
                      <ScrollReactionSelector
                        locale={locale}
                        ownerElement={repCharMeta?.element ?? ''}
                        getValue={(name) => getRepCond('ScrollOfTheHeroOfCinderCity', name)}
                        onChange={(name, v) => setRepCond('ScrollOfTheHeroOfCinderCity', name, v)}
                      />
                    ) : (
                      repSetConds.map((def) => (
                        <BuffToggleCard
                          key={`set:${def.sheet}:${def.name}`}
                          def={def}
                          value={getRepCond(def.sheet, def.name)}
                          onChange={(v) => setRepCond(def.sheet, def.name, v)}
                          locale={locale}
                          compact
                          sourceBadge={getSetName(gameNames, def.sheet, locale)}
                        />
                      ))
                    )}
                    {isNonMoonsignOutsider && moonsignAscendantDef && (
                      <BuffToggleCard
                        key="moonsign:moonsignAfterSkillBurst"
                        def={moonsignAscendantDef}
                        value={getRepCond('moonsign', 'moonsignAfterSkillBurst')}
                        onChange={(v) => setRepCond('moonsign', 'moonsignAfterSkillBurst', v)}
                        locale={locale}
                        compact
                        sourceBadge={chs ? '满辉' : 'Moonsign'}
                      />
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Row 4: Post-Replacement Team Resonance & Polestar Field */}
          <div className="p-3.5 rounded-xl border border-giao-hairline bg-giao-panel space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-xs font-medium text-giao-primary flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5" />
                {chs ? '替换后新队伍的元素共鸣与星辉领域' : 'Post-Replacement Resonances & Polestar Field'}
              </strong>
              <div className="flex flex-wrap gap-1.5">
                {nextMoonsignCount >= 1 && (
                  <span className="px-2 py-0.5 rounded-md border border-giao-accent/40 bg-giao-accent/15 text-xs text-giao-accent font-medium">
                    {nextMoonsignCount >= 2
                      ? chs
                        ? `月兆 · 满辉 (${nextMoonsignCount}人)`
                        : `Moonsign · Ascendant (${nextMoonsignCount})`
                      : chs
                        ? '月兆 · 初辉 (1人)'
                        : 'Moonsign · Nascent (1)'}
                  </span>
                )}
                {nextResonances.length > 0 ? (
                  nextResonances.map((ele) => (
                    <span
                      key={ele}
                      className={`px-2 py-0.5 rounded-md border text-xs ${ELEMENT_META[ele].badge}`}
                    >
                      {RESONANCE_INFO[ele][locale]}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-giao-text-muted">
                    {chs ? '无同元素共鸣' : 'No elemental resonance'}
                  </span>
                )}
              </div>
            </div>

            {showStellarField && (
              <div className="rounded-lg border border-giao-accent/40 bg-giao-accent/10 p-2.5 space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      aria-label={chs ? '替换后处于星辉领域' : 'Polestar Field after replacement'}
                      checked={stellarField.active}
                      onChange={(e) => setTeamCond('reaction', 'polestarActive', e.target.checked ? 1 : 0)}
                    />
                    <span>{chs ? '处于星辉领域' : 'Inside Polestar Field'}</span>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <span>{chs ? '领域层数' : 'Stacks'}</span>
                    <PrecisionSelect
                      variant="well"
                      aria-label={chs ? '替换后星辉领域层数' : 'Replacement Polestar stacks'}
                      disabled={!stellarField.active}
                      className="h-8 text-xs giao-num"
                      value={stellarField.stacks}
                      onChange={(e) => setTeamCond('reaction', 'polestarStacks', Number(e.target.value))}
                    >
                      {Array.from({ length: 13 }, (_, n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </PrecisionSelect>
                  </label>
                </div>
                {stellarField.active && (
                  <p className="text-giao-positive">
                    {chs
                      ? `当前生效（仅场上角色）：星超导倍率 +${(stellarField.multiplier * 100).toFixed(0)}% · 冰/雷伤 +${(stellarField.elementalBonus * 100).toFixed(0)}%`
                      : `Active: Stellar-Conduct +${(stellarField.multiplier * 100).toFixed(0)}% · Cryo/Electro DMG +${(stellarField.elementalBonus * 100).toFixed(0)}%`}
                    {stellarField.bonusStacks > 0 && (
                      <span className="ml-1.5 text-giao-accent">
                        {stellarField.effectiveStacks > stellarField.stacks
                          ? (chs
                              ? `（含安娜丝塔夏 A4 +1 → 有效 ${stellarField.effectiveStacks}/12 层）`
                              : ` (Anastasya A4 +1 → ${stellarField.effectiveStacks}/12 stacks)`)
                          : (chs
                              ? '（含安娜丝塔夏 A4 +1，已达 12 层上限）'
                              : ' (Anastasya A4 +1, capped at 12)')}
                      </span>
                    )}
                  </p>
                )}
              </div>
            )}

            {resonanceToggleDefs.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {resonanceToggleDefs.map(({ def, sheet, name }) => (
                  <BuffToggleCard
                    key={`team:${sheet}:${name}`}
                    def={def}
                    value={getTeamCond(sheet, name)}
                    onChange={(v) => setTeamCond(sheet, name, v)}
                    locale={locale}
                    compact
                  />
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* Sub-pickers */}
      <CharacterPickerModal
        open={charPickerOpen}
        title={chs ? '选择替换队友角色' : 'Select Replacement Teammate'}
        locale={locale}
        gameNames={gameNames}
        selectedKey={repChar?.key ?? ''}
        disabledKeys={disabledCharKeys}
        allowedKeys={managedScope ? Object.keys(gameNames?.characters ?? {}).filter(key => {
          const selected = new Set(drafts.flatMap(d => d.replacement ? [d.replacement.teammate.character.key] : []))
          return (!ownedOnly || characters.some(c => c.key === key)) && (selected.size < MAX_REPLACE_CANDIDATES || selected.has(key as CharacterKey))
        }) as CharacterKey[] : undefined}
        onSelect={(key) => {
          const built = buildReplacementForCharacter(key, activeSlot, rep?.teamConditionals)
          updateActiveDraft((draft) => ({
            ...draft,
            artMode: built.mode,
            autoCapEnabled: built.autoCap,
            replacement: { ...built.replacement, id: draft.id },
          }))
          setCharPickerOpen(false)
        }}
        onClose={() => setCharPickerOpen(false)}
      />

      {rep && repChar && repWeapon && (
        <WeaponPickerModal
          open={weaponPickerOpen}
          locale={locale}
          gameNames={gameNames}
          condCatalog={condCatalog}
          weaponType={repCharMeta?.weaponType ?? 'sword'}
          selectedKey={repWeapon.key}
          refinement={repWeapon.refinement}
          getConditions={(key) => rep.conditionals.filter((c) => c.sheet === key)}
          onSelect={(key, selectedConds) => {
            const rarity = gameNames?.weapons[key]?.rarity ?? 4
            const maxAsc: 4 | 6 = rarity <= 2 ? 4 : 6
            const maxLv = maxAsc === 4 ? 70 : 90
            const locKey = charKeyToLocCharKey(repChar.key)
            const ownedOnChar = weapons.find((w) => w.location === locKey && w.key === key)
            const nextCap = getSupportBuffCapSuggestion(repChar.key, key)
            updateActiveDraft((draft) => {
              const prev = draft.replacement
              if (!prev) return draft
              const prevWep = prev.teammate.weapon
              const oldWep = prevWep.key
              const sameWeapon = oldWep === key
              const prevRarity = gameNames?.weapons[oldWep]?.rarity ?? 4
              const prevCap = getSupportBuffCapSuggestion(repChar.key, oldWep)
              let nextLv: number
              let nextAsc: 0 | 1 | 2 | 3 | 4 | 5 | 6
              let nextRef: 1 | 2 | 3 | 4 | 5
              if (sameWeapon) {
                nextLv = Math.min(maxLv, prevWep.level)
                nextAsc = clampWeaponAscension(nextLv, prevWep.ascension, maxAsc)
                nextRef = prevWep.refinement
              } else if (ownedOnChar) {
                nextLv = Math.min(maxLv, ownedOnChar.level)
                nextAsc = clampWeaponAscension(nextLv, ownedOnChar.ascension, maxAsc)
                nextRef = ownedOnChar.refinement as 1 | 2 | 3 | 4 | 5
              } else {
                nextLv = maxLv
                nextAsc = maxAsc
                nextRef = rarity === 5 && prevRarity < 5 ? 1 : prevWep.refinement
              }
              const currentOv = prev.teammate.statOverrides
              const nextCapKeys = Object.keys(nextCap.overrides) as SupportCapStatKey[]
              const missingNextCapKey = nextCapKeys.some((k) => currentOv?.[k] === undefined)
              const shouldApplyAutoCap =
                draft.autoCapEnabled ||
                ((prev.teammate.artifacts?.length ?? 0) === 0 && hasAnyOverride(nextCap.overrides) && missingNextCapKey)
              let nextOv: TeammateStatOverrides | undefined = currentOv ? { ...currentOv } : undefined
              if (shouldApplyAutoCap) {
                const working: TeammateStatOverrides = { ...(currentOv ?? {}) }
                if (draft.autoCapEnabled && !sameWeapon) {
                  for (const oldKey of Object.keys(prevCap.overrides) as SupportCapStatKey[]) {
                    if (nextCap.overrides[oldKey] === undefined && working[oldKey] === prevCap.overrides[oldKey]) {
                      delete working[oldKey]
                    }
                  }
                }
                for (const [k, v] of Object.entries(nextCap.overrides) as Array<[SupportCapStatKey, number]>) {
                  if (draft.autoCapEnabled || working[k] === undefined) {
                    working[k] = v
                  }
                }
                nextOv = hasAnyOverride(working) ? working : undefined
              }
              const src = String(prev.slotIndex) as ConditionalInput['src']
              const kept = prev.conditionals.filter((c) => c.sheet !== oldWep && c.sheet !== key)
              const injected = (selectedConds ?? []).map((c) => ({ ...c, src, sheet: key }))
              return {
                ...draft,
                autoCapEnabled: shouldApplyAutoCap && hasAnyOverride(nextCap.overrides) ? true : hasAnyOverride(nextCap.overrides) ? draft.autoCapEnabled : false,
                replacement: {
                  ...prev,
                  teammate: {
                    ...prev.teammate,
                    weapon: { ...prevWep, key, level: nextLv, ascension: nextAsc, refinement: nextRef },
                    statOverrides: nextOv,
                  },
                  conditionals: [...kept, ...injected],
                },
              }
            })
            setWeaponPickerOpen(false)
          }}
          onClose={() => setWeaponPickerOpen(false)}
        />
      )}

      {rep && (
        <ArtifactSetFilterModal
          open={setPickerOpen}
          locale={locale}
          gameNames={gameNames}
          artifacts={[...allArtifacts]}
          mode="single"
          selectedSets={[]}
          onChange={() => {}}
          selectedSingle={rep.teammate.set4 || ''}
          allowClearSingle
          clearSingleLabel={chs ? '不指定 4 件套' : 'No 4pc Set'}
          recommendedSets={RECOMMENDED_SUPPORT_SETS}
          title={chs ? '选择替换队友辅助 4 件套' : 'Select Replacement Support 4pc Set'}
          onSelectSingle={(nextSet) => {
            updateActiveReplacement((prev) => {
              if (!prev) return prev
              const oldEffectiveSet =
                prev.teammate.set4 || detectEquippedFourPieceSet(prev.teammate.artifacts ?? [])
              return {
                ...prev,
                teammate: { ...prev.teammate, set4: nextSet },
                conditionals:
                  oldEffectiveSet && oldEffectiveSet !== nextSet
                    ? prev.conditionals.filter((c) => c.sheet !== oldEffectiveSet)
                    : prev.conditionals,
              }
            })
            setSetPickerOpen(false)
          }}
          onClose={() => setSetPickerOpen(false)}
        />
      )}
    </div>
  )
}
