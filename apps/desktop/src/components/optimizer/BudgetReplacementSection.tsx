import React, { useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, Plus, Shield, SlidersHorizontal, Sparkles, Swords, Trash2, Users } from 'lucide-react'
import {
  allCharacterKeys,
  isStandardFiveStarWeapon,
  isPullableFiveStar,
  charKeyToLocCharKey,
  getConditionalTeamLockReason,
  getEffectiveRosterTalents,
  getSheetLocalizedConditionals,
  getSupportBuffCapSuggestion,
  hasStellarFieldProvider,
  isDurinReactionConditional,
  isMoonsignCharacter,
  limitConditionalDef,
  MAX_BUDGET_REPLACEMENTS,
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
  type InvestmentCandidate,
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
import { clampWeaponAscension } from './InvestmentReplacementPanel'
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

function pickDefaultWeaponKey(weaponType: WeaponTypeKey, gameNames: GameNamesBundle | null): WeaponKey {
  const preferred = DEFAULT_SUPPORT_WEAPON[weaponType]
  if (!gameNames?.weapons || gameNames.weapons[preferred]) return preferred
  return (Object.entries(gameNames.weapons).find(([, m]) => m.weaponType === weaponType)?.[0] ?? preferred) as WeaponKey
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

function combinedCapSuggestion(
  charKey: CharacterKey,
  baseWeaponKey?: WeaponKey,
  candidateWeaponKey?: WeaponKey
) {
  const baseSug = getSupportBuffCapSuggestion(charKey, baseWeaponKey)
  if (!candidateWeaponKey || candidateWeaponKey === baseWeaponKey) return baseSug
  const candSug = getSupportBuffCapSuggestion(charKey, candidateWeaponKey)
  const mergedOverrides: TeammateStatOverrides = { ...baseSug.overrides }
  for (const [k, v] of Object.entries(candSug.overrides) as Array<[SupportCapStatKey, number]>) {
    mergedOverrides[k] = mergedOverrides[k] !== undefined ? Math.max(mergedOverrides[k]!, v) : v
  }
  const notesMap = new Map<string, (typeof baseSug.notes)[number]>()
  for (const n of [...baseSug.notes, ...candSug.notes]) notesMap.set(`${n.stat}:${n.value}`, n)
  const uncappedMap = new Map<string, (typeof baseSug.uncappedStats)[number]>()
  for (const u of [...baseSug.uncappedStats, ...candSug.uncappedStats]) uncappedMap.set(u.stat, u)
  return {
    overrides: mergedOverrides,
    notes: Array.from(notesMap.values()),
    uncappedStats: Array.from(uncappedMap.values()),
  }
}

export interface BudgetReplacementDraft {
  id: string
  replacement: InvestmentReplacement | null
  artMode: 'equipped' | 'manual'
  autoCapEnabled: boolean
}

let nextBudgetDraftSeq = 1

export function createEmptyBudgetReplacementDraft(): BudgetReplacementDraft {
  return {
    id: `budget_rep_${nextBudgetDraftSeq++}`,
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
  autoTeamSelection?: boolean
  scopedPool?: boolean
  targetSlot: 1 | 2 | 3
  onChangeTargetSlot: (slot: 1 | 2 | 3) => void
  drafts: BudgetReplacementDraft[]
  activeDraftId: string
  onSelectDraft: (id: string) => void
  onChangeDrafts: React.Dispatch<React.SetStateAction<BudgetReplacementDraft[]>>
  disabled?: boolean
}

export function BudgetReplacementSection({
  locale,
  gameNames,
  condCatalog,
  characters,
  weapons,
  allArtifacts,
  mainCharacter,
  teammates,
  baseTeamConditionals,
  targetSlot,
  autoTeamSelection = false,
  scopedPool = false,
  onChangeTargetSlot,
  drafts,
  activeDraftId,
  onSelectDraft,
  onChangeDrafts,
  disabled = false,
}: Props) {
  const chs = locale === 'chs'
  const [ownedOnly, setOwnedOnly] = useState(false)
  const [charPickerOpen, setCharPickerOpen] = useState(false)
  const [baseWeaponPickerOpen, setBaseWeaponPickerOpen] = useState(false)
  const [candWeaponPickerOpen, setCandWeaponPickerOpen] = useState(false)
  const [setPickerOpen, setSetPickerOpen] = useState(false)
  const [advancedOpen, setAdvancedOpen] = useState(false)

  const activeSlot = Math.min(Math.max(1, targetSlot), Math.max(1, teammates.length)) as 1 | 2 | 3
  const activeDraft = drafts.find((d) => d.id === activeDraftId) ?? drafts[0]
  const currentDraftId = activeDraft?.id ?? ''
  const rep = activeDraft?.replacement ?? null
  const repChar = rep?.teammate.character
  const repWeapon = rep?.teammate.weapon
  const artMode = activeDraft?.artMode ?? 'manual'
  const autoCapEnabled = activeDraft?.autoCapEnabled ?? false

  const updateActiveDraft = (updater: (draft: BudgetReplacementDraft) => BudgetReplacementDraft) => {
    onChangeDrafts((prev) => {
      const targetId = prev.some((d) => d.id === currentDraftId) ? currentDraftId : prev[0]?.id
      return prev.map((d) => (d.id === targetId ? updater(d) : d))
    })
  }

  const updateActiveReplacement = (updater: (prev: InvestmentReplacement | null) => InvestmentReplacement | null) => {
    updateActiveDraft((draft) => ({ ...draft, replacement: updater(draft.replacement) }))
  }

  // Disabled characters in 5-star picker: main DPS, all teammates (including replaced slot itself so candidate differs from original),
  // and characters already selected in other budget replacement drafts.
  const disabledCharKeys = useMemo(() => {
    const blocked = new Set<CharacterKey>()
    const allKnown = Array.from(
      new Set([
        ...allCharacterKeys,
        ...((Object.keys(gameNames?.characters ?? {}) as CharacterKey[]) ?? []),
      ])
    )
    const addWithTraveler = (key: CharacterKey) => {
      blocked.add(key)
      const loc = charKeyToLocCharKey(key)
      if (loc === 'Traveler') {
        for (const ck of allKnown) {
          if (charKeyToLocCharKey(ck) === 'Traveler') blocked.add(ck)
        }
      }
    }
    addWithTraveler(mainCharacter.key)
    for (const t of teammates) addWithTraveler(t.character.key)
    for (const d of drafts) {
      if (d.id === currentDraftId || !d.replacement) continue
      addWithTraveler(d.replacement.teammate.character.key)
    }
    return Array.from(blocked)
  }, [mainCharacter.key, teammates, drafts, currentDraftId, gameNames])

  const buildReplacementForCharacter = (
    charKey: CharacterKey,
    slot: 1 | 2 | 3,
    prevTeamConds?: ConditionalInput[]
  ): { replacement: InvestmentReplacement; mode: 'equipped' | 'manual'; autoCap: boolean } => {
    const locKey = charKeyToLocCharKey(charKey)
    const dbChar = characters.find((c) => c.key === charKey)
    const isOwnedInRoster = Boolean(dbChar)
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
    const capSug = getSupportBuffCapSuggestion(charKey, weaponKey)
    const autoCap = !useDbArts && hasAnyOverride(capSug.overrides)
    const baseConst = dbChar ? Math.max(0, Math.min(6, Math.floor(dbChar.constellation))) : 0

    return {
      mode: useDbArts ? 'equipped' : 'manual',
      autoCap,
      replacement: {
        slotIndex: slot,
        owned: isOwnedInRoster,
        ownedConstellation: dbChar?.constellation,
        maxConstellation: 6,
        baseWeaponOwnedId: dbWeapon && weaponRarity === 5 ? dbWeapon.id : undefined,
        teammate: {
          character: {
            key: charKey,
            level: dbChar?.level ?? 90,
            ascension: dbChar?.ascension ?? 6,
            constellation: baseConst,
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
          artifacts: equippedArts,
          set4: '',
          statOverrides: autoCap ? { ...capSug.overrides } : undefined,
        },
        conditionals: [],
        teamConditionals: prevTeamConds ? [...prevTeamConds] : undefined,
      },
    }
  }

  const handleSlotChange = (nextSlot: 1 | 2 | 3) => {
    if (nextSlot === activeSlot) return
    onChangeTargetSlot(nextSlot)
    const src = String(nextSlot) as ConditionalInput['src']
    const nextReplacedMate = teammates[nextSlot - 1]
    const nextReplacedLoc = nextReplacedMate ? charKeyToLocCharKey(nextReplacedMate.character.key) : ''
    onChangeDrafts((prev) =>
      prev.map((d) => {
        if (!d.replacement) return d
        const charKey = d.replacement.teammate.character.key
        const charLoc = charKeyToLocCharKey(charKey)
        // If this candidate happens to match the newly targeted teammate or any remaining teammate, clear it.
        const conflicts =
          charKey === mainCharacter.key ||
          charKeyToLocCharKey(mainCharacter.key) === charLoc ||
          teammates.some((t) => t.character.key === charKey || charKeyToLocCharKey(t.character.key) === charLoc)
        if (conflicts) {
          return { ...d, replacement: null, autoCapEnabled: false }
        }
        let nextBaseWeapon = d.replacement.teammate.weapon
        let nextBaseOwnedId = d.replacement.baseWeaponOwnedId
        let droppedBaseWeaponKey: string | undefined
        if (nextBaseOwnedId) {
          const ownedCopy = weapons.find((w) => w.id === nextBaseOwnedId)
          const stillAvailable =
            ownedCopy && (!ownedCopy.location || ownedCopy.location === charLoc || ownedCopy.location === nextReplacedLoc)
          if (!stillAvailable) {
            droppedBaseWeaponKey = nextBaseWeapon.key
            const wType = gameNames?.characters[charKey]?.weaponType ?? 'sword'
            const fallbackKey = pickDefaultWeaponKey(wType, gameNames)
            nextBaseWeapon = { key: fallbackKey, level: 90, ascension: 6, refinement: 1, location: '', lock: false }
            nextBaseOwnedId = undefined
          }
        }
        const updatedTeamKeys = [
          mainCharacter.key,
          ...teammates.map((t, idx) => (idx + 1 === nextSlot ? charKey : t.character.key)),
        ]
        const nextMoonsign = updatedTeamKeys.filter((k) => isMoonsignCharacter(k)).length
        const allowMoonsign = nextMoonsign >= 2 && !isMoonsignCharacter(charKey)
        const nextConds = d.replacement.conditionals
          .filter(
            (c) =>
              (allowMoonsign || !(c.sheet === 'moonsign' && c.name === 'moonsignAfterSkillBurst')) &&
              (!droppedBaseWeaponKey || c.sheet !== droppedBaseWeaponKey)
          )
          .map((c) => ({ ...c, src }))
        let nextCandidate = d.replacement.candidate
          ? {
              ...d.replacement.candidate,
              conditionals: d.replacement.candidate.conditionals.map((c) => ({ ...c, src })),
            }
          : undefined
        if (nextCandidate?.ownedWeaponId) {
          const candCopy = weapons.find((w) => w.id === nextCandidate!.ownedWeaponId)
          const candAvailable =
            candCopy && (!candCopy.location || candCopy.location === charLoc || candCopy.location === nextReplacedLoc)
          if (!candAvailable) {
            nextCandidate = {
              ...nextCandidate,
              cost: 1,
              ownedWeaponId: undefined,
              weapon: { ...nextCandidate.weapon, level: 90, ascension: 6, refinement: 1, location: '', lock: false },
            }
          }
        }
        return {
          ...d,
          replacement: {
            ...d.replacement,
            slotIndex: nextSlot,
            baseWeaponOwnedId: nextBaseOwnedId,
            teammate: { ...d.replacement.teammate, weapon: nextBaseWeapon },
            conditionals: nextConds,
            candidate: nextCandidate,
          },
        }
      })
    )
  }

  const dbCharForRep = repChar ? characters.find((c) => c.key === repChar.key) : undefined
  const repCharMeta = repChar ? gameNames?.characters[repChar.key] : undefined
  const repWeaponMeta = repWeapon ? gameNames?.weapons[repWeapon.key] : undefined
  const repWeaponMaxAsc: 4 | 6 = (repWeaponMeta?.rarity ?? 4) <= 2 ? 4 : 6
  const repWeaponMaxLevel = repWeaponMaxAsc === 4 ? 70 : 90
  const repEquippedArts = useMemo(
    () => (repChar ? allArtifacts.filter((a) => a.location === charKeyToLocCharKey(repChar.key)) : []),
    [repChar?.key, allArtifacts]
  )
  const capSuggestion = useMemo(
    () => (repChar ? combinedCapSuggestion(repChar.key, repWeapon?.key, rep?.candidate?.weapon.key) : null),
    [repChar?.key, repWeapon?.key, rep?.candidate?.weapon.key]
  )
  const useDbEquipment = artMode === 'equipped' && repEquippedArts.length > 0
  const effectiveSet4: ArtifactSetKey | '' = rep
    ? rep.teammate.set4
      ? rep.teammate.set4
      : detectEquippedFourPieceSet(rep.teammate.artifacts ?? [])
    : ''

  const fixedFourStar = !!(scopedPool && repChar && !isPullableFiveStar(repChar.key, gameNames ?? undefined))
  const isOwned = Boolean(rep?.owned && dbCharForRep)
  const baseConst = isOwned ? Math.max(0, Math.min(6, Math.floor(dbCharForRep!.constellation))) : 0
  const maxConst = Math.max(baseConst, Math.min(6, Math.floor(rep?.maxConstellation ?? 6)))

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

  const nextTeamMembers = useMemo(
    () => [
      { key: mainCharacter.key, ascension: mainCharacter.ascension },
      ...teammates.map((t, idx) =>
        repChar && idx + 1 === activeSlot
          ? { key: repChar.key, ascension: repChar.ascension }
          : { key: t.character.key, ascension: t.character.ascension }
      ),
    ],
    [mainCharacter.key, mainCharacter.ascension, teammates, activeSlot, repChar?.key, repChar?.ascension]
  )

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
      const filtered = currentList.filter((c) => !(c.src === 'all' && c.sheet === sheet && c.name === name))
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
      constellation: maxConst,
      ascension: repChar.ascension,
    }
    return getSheetLocalizedConditionals(repChar.key, { catalog: condCatalog ?? undefined }).map((def) =>
      limitConditionalDef(def, owner)
    )
  }, [repChar?.key, maxConst, repChar?.ascension, condCatalog])

  const repWeaponConds = useMemo(
    () => (repWeapon ? getSheetLocalizedConditionals(repWeapon.key, { catalog: condCatalog ?? undefined }) : []),
    [repWeapon?.key, condCatalog]
  )

  const repSetConds = useMemo(
    () => (effectiveSet4 ? getSheetLocalizedConditionals(effectiveSet4, { catalog: condCatalog ?? undefined }) : []),
    [effectiveSet4, condCatalog]
  )

  const candWeaponConds = useMemo(
    () =>
      rep?.candidate?.weapon.key
        ? getSheetLocalizedConditionals(rep.candidate.weapon.key, { catalog: condCatalog ?? undefined })
        : [],
    [rep?.candidate?.weapon.key, condCatalog]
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
    return [{ label: `Lv. ${curLv}/${[20, 40, 50, 60, 70, 80, 90][curAsc]}`, level: curLv, ascension: curAsc }, ...baseOpts]
  }, [repWeapon?.level, repWeapon?.ascension, repWeaponMaxLevel, repWeaponMaxAsc])

  const getCharCondLockReason = (def: LocalizedConditionalDef): string | undefined => {
    if (!repChar) return undefined
    if (def.minAscension !== undefined && repChar.ascension < def.minAscension) {
      return chs ? `需突破 ${def.minAscension}` : `Requires A${def.minAscension}`
    }
    return autoTeamSelection ? undefined : getConditionalTeamLockReason(def.sheet, def.name, nextElements, locale)
  }

  const updateRepChar = (patch: Partial<ICharacter>) => {
    updateActiveReplacement((prev) =>
      prev ? { ...prev, teammate: { ...prev.teammate, character: { ...prev.teammate.character, ...patch } } } : prev
    )
  }

  const updateRepWeapon = (patch: Partial<TeammateInput['weapon']>) => {
    updateActiveReplacement((prev) =>
      prev ? { ...prev, teammate: { ...prev.teammate, weapon: { ...prev.teammate.weapon, ...patch } } } : prev
    )
  }

  const updateCandidateWeapon = (nextCandidate: InvestmentCandidate | undefined) => {
    updateActiveDraft((draft) => {
      const prev = draft.replacement
      if (!prev) return draft
      const prevCap = combinedCapSuggestion(prev.teammate.character.key, prev.teammate.weapon.key, prev.candidate?.weapon.key)
      const nextCap = combinedCapSuggestion(prev.teammate.character.key, prev.teammate.weapon.key, nextCandidate?.weapon.key)
      const currentOv = prev.teammate.statOverrides
      const nextCapKeys = Object.keys(nextCap.overrides) as SupportCapStatKey[]
      const missingNextCapKey = nextCapKeys.some((k) => currentOv?.[k] === undefined)
      const shouldApplyAutoCap =
        draft.autoCapEnabled ||
        ((prev.teammate.artifacts?.length ?? 0) === 0 && hasAnyOverride(nextCap.overrides) && missingNextCapKey)
      let nextOv: TeammateStatOverrides | undefined = currentOv ? { ...currentOv } : undefined
      if (shouldApplyAutoCap) {
        const working: TeammateStatOverrides = { ...(currentOv ?? {}) }
        if (draft.autoCapEnabled) {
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
      return {
        ...draft,
        autoCapEnabled: shouldApplyAutoCap && hasAnyOverride(nextCap.overrides) ? true : hasAnyOverride(nextCap.overrides) ? draft.autoCapEnabled : false,
        replacement: {
          ...prev,
          candidate: nextCandidate,
          teammate: { ...prev.teammate, statOverrides: nextOv },
        },
      }
    })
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
      const sug = combinedCapSuggestion(prev.teammate.character.key, prev.teammate.weapon.key, prev.candidate?.weapon.key)
      const capTarget = sug.overrides[key]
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
      const sug = combinedCapSuggestion(prev.teammate.character.key, prev.teammate.weapon.key, prev.candidate?.weapon.key)
      const nextOv = enabled
        ? hasAnyOverride(sug.overrides)
          ? mergeCapOverrides(prev.teammate.statOverrides, sug.overrides)
          : prev.teammate.statOverrides
        : removeCapOverrides(prev.teammate.statOverrides, sug.overrides)
      return {
        ...draft,
        autoCapEnabled: enabled,
        replacement: {
          ...prev,
          teammate: { ...prev.teammate, statOverrides: nextOv },
        },
      }
    })
  }

  const handleAddDraft = () => {
    if (drafts.length >= MAX_BUDGET_REPLACEMENTS) return
    const next = createEmptyBudgetReplacementDraft()
    onChangeDrafts((prev) => [...prev, next])
    onSelectDraft(next.id)
  }

  const handleRemoveDraft = (id: string) => {
    if (drafts.length <= 1) {
      updateActiveDraft((d) => ({ ...d, replacement: null, autoCapEnabled: false }))
      return
    }
    const idx = drafts.findIndex((d) => d.id === id)
    const remaining = drafts.filter((d) => d.id !== id)
    onChangeDrafts(remaining)
    if (id === currentDraftId && remaining.length > 0) {
      onSelectDraft(remaining[Math.max(0, Math.min(idx, remaining.length - 1))]!.id)
    }
  }

  if (teammates.length === 0) {
    return (
      <div className="p-3 rounded-xl border border-giao-warning/35 bg-giao-warning/10 text-xs text-giao-warning">
        {chs ? '当前为单人队伍，暂无可替换的队友。请先编入至少 1 名队友。' : 'Solo team has no teammate slots to replace.'}
      </div>
    )
  }

  const selectClass =
    'h-8 bg-giao-input border border-giao-hairline-strong hover:border-giao-text-muted/40 rounded-lg px-2 text-xs text-giao-text focus:outline-none focus:border-giao-primary transition-colors'
  const btnClass =
    'px-2.5 h-8 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover hover:border-giao-primary/60 text-xs font-medium text-giao-text-secondary hover:text-giao-text cursor-pointer disabled:opacity-40 transition-colors'
  const curWeaponLevel = repWeapon ? Math.min(repWeaponMaxLevel, repWeapon.level) : 90
  const curWeaponAsc = repWeapon ? clampWeaponAscension(curWeaponLevel, repWeapon.ascension, repWeaponMaxAsc) : 6
  const currentOverrides = rep?.teammate.statOverrides
  const hasCapSuggestion = Boolean(capSuggestion && hasAnyOverride(capSuggestion.overrides))
  const configuredCount = drafts.filter((d) => d.replacement !== null).length
  const repLocKey = repChar ? charKeyToLocCharKey(repChar.key) : ''
  const replacedOrigMate = teammates[activeSlot - 1]
  const replacedOrigLocKey = replacedOrigMate ? charKeyToLocCharKey(replacedOrigMate.character.key) : ''
  const availableOwnedFiveStarWeapons = repCharMeta
    ? weapons.filter(
        (w) =>
          gameNames?.weapons[w.key]?.rarity === 5 &&
          gameNames?.weapons[w.key]?.weaponType === repCharMeta.weaponType &&
          (autoTeamSelection || !w.location || w.location === repLocKey || w.location === replacedOrigLocKey)
      )
    : []
  const allowedBaseFiveStarKeys = new Set<WeaponKey>([...availableOwnedFiveStarWeapons.map(w => w.key), ...Object.keys(gameNames?.weapons ?? {}).filter(isStandardFiveStarWeapon) as WeaponKey[]])
  const matchingOwnedBaseFiveStars =
    repWeapon && rep?.baseWeaponOwnedId
      ? availableOwnedFiveStarWeapons.filter((w) => w.key === repWeapon.key)
      : []
  const matchingOwnedCandidateWeapons = rep?.candidate
    ? weapons.filter(
        (w) =>
          w.key === rep.candidate!.weapon.key &&
          w.id !== rep.baseWeaponOwnedId &&
          (autoTeamSelection || !w.location || w.location === repLocKey || w.location === replacedOrigLocKey)
      )
    : []

  return (
    <section
      aria-label={chs ? '金数分配备选角色配置' : 'Budget replacement setup'}
      className="investment-candidates p-3.5 rounded-xl border border-giao-primary/30 bg-giao-panel space-y-3"
    >
      {/* Header + Target Teammate Slot Picker */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-medium text-giao-primary">
          <Users className="w-4 h-4 shrink-0" />
          <span>{chs ? `备选角色 · 最多 ${MAX_BUDGET_REPLACEMENTS} 人` : `Candidates · max ${MAX_BUDGET_REPLACEMENTS}`}</span>
        </div>
        <details className="investment-candidate-rules text-xs text-giao-text-muted"><summary>{chs ? '计金规则' : 'Cost rules'}</summary><span>
          {chs ? '新抽五星 0 命算 1 金；角色库已有则换上 0 金、补命 +1 金／命；同步与原队方案混排对比' : 'Unowned 5★ C0 = 1 Cost; owned starts at 0 Cost (+1 Cost/con) and ranks alongside the original team'}
        </span></details>
      </div>

      {/* Teammate Slot Selector */}
      {!autoTeamSelection && <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-giao-text-muted shrink-0">{chs ? '替换位置：' : 'Replace slot:'}</span>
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
              className={`px-2.5 h-8 rounded-lg border text-xs flex items-center gap-2 transition-colors duration-150 cursor-pointer disabled:opacity-40 ${
                selected
                  ? 'amg-selected-chip font-medium'
                  : 'border-giao-hairline-strong bg-giao-input text-giao-text-secondary hover:bg-giao-card-hover'
              }`}
            >
              <img src={safeCharIcon(mate.character.key)} alt="" className="w-5 h-5 rounded-full object-cover" />
              <span>
                {chs ? `队友 ${s} · ` : `Slot ${s} · `}
                {getCharName(gameNames, mate.character.key, locale)} C{mate.character.constellation}
              </span>
            </button>
          )
        })}
      </div>}

      {autoTeamSelection && <details className="investment-candidate-rules text-xs text-giao-text-muted"><summary>{chs ? '共用设置说明' : 'Shared settings'}</summary><p className="leading-relaxed">{chs ? '按上方人数与位置比较队伍；角色、武器与 Buff 配置在两个页签间共用。圣遗物和 Buff 沿用各角色配置，共用队伍条件需保持一致。' : 'Compares teams using the count and slots above. Character, weapon, and buff configs are shared between both tabs; artifacts and buffs follow each character, while shared team conditions stay synced.'}</p></details>}
      {scopedPool && <label className="inline-flex items-center gap-2 text-xs text-giao-text-secondary cursor-pointer"><input type="checkbox" aria-label={chs ? '仅显示已有备选角色' : 'Show owned candidates only'} checked={ownedOnly} onChange={e => setOwnedOnly(e.target.checked)} />{chs ? '仅显示已有角色（含四星）' : 'Owned characters only'}</label>}
      {/* Candidate Pills (max 3) */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-giao-hairline">
        <div className="flex flex-wrap items-center gap-1.5">
          {drafts.map((d, idx) => {
            const isSelected = d.id === currentDraftId
            const dRep = d.replacement
            const dCostTag = dRep
              ? dRep.owned
                ? chs
                  ? `已有 C${dRep.ownedConstellation ?? dRep.teammate.character.constellation}`
                  : `Owned C${dRep.teammate.character.constellation}`
                : chs
                  ? '新抽 1金起'
                  : 'New 1+ Cost'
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
                  <span className="text-xs giao-num tabular-nums text-giao-text-muted">{chs ? `备选 ${idx + 1}` : `Option ${idx + 1}`}</span>
                  {dRep ? (
                    <>
                      <img src={safeCharIcon(dRep.teammate.character.key)} alt="" className="w-4 h-4 rounded-full object-cover" />
                      <span className="font-medium">{getCharName(gameNames, dRep.teammate.character.key, locale)}</span>
                      <span className="px-1 rounded bg-giao-panel border border-giao-hairline text-xs text-giao-primary giao-num tabular-nums">{dCostTag}</span>
                      {dRep.candidate && (
                        <span className="px-1 rounded bg-giao-silver/12 text-xs text-giao-silver">
                          +{getWeaponName(gameNames, dRep.candidate.weapon.key, locale)}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-giao-text-muted">{chs ? '未选角色' : 'Empty'}</span>
                  )}
                </button>
                {(drafts.length > 1 || dRep) && (
                  <button
                    type="button"
                    disabled={disabled}
                    aria-label={chs ? `删除备选五星 ${idx + 1}` : `Remove candidate ${idx + 1}`}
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
        <button
          type="button"
          disabled={disabled || drafts.length >= MAX_BUDGET_REPLACEMENTS}
          onClick={handleAddDraft}
          className="px-2.5 h-7 rounded-lg border border-giao-primary/45 bg-giao-primary/12 hover:bg-giao-primary/22 text-xs font-medium text-giao-primary flex items-center gap-1 cursor-pointer disabled:opacity-40 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{chs ? `添加备选角色 (${configuredCount}/${MAX_BUDGET_REPLACEMENTS})` : `Add Candidate (${configuredCount}/${MAX_BUDGET_REPLACEMENTS})`}</span>
        </button>
      </div>

      {configuredCount > MAX_BUDGET_REPLACEMENTS ? (
        <p role="note" className="text-xs text-giao-warning px-2.5 py-2 rounded-lg border border-giao-warning/35 bg-giao-warning/10">
          {chs
            ? `从「替换队友」带入了 ${configuredCount} 名备选角色；「金数分配」最多支持 ${MAX_BUDGET_REPLACEMENTS} 名，请先点击上方删除按钮移除 ${configuredCount - MAX_BUDGET_REPLACEMENTS} 项后再计算，或切回「替换队友」。`
            : `${configuredCount} candidates carried over; Cost Budget supports up to ${MAX_BUDGET_REPLACEMENTS}. Remove ${configuredCount - MAX_BUDGET_REPLACEMENTS} above or switch back to Teammate Swap.`}
        </p>
      ) : drafts.length > MAX_BUDGET_REPLACEMENTS ? (
        <p role="note" className="text-xs text-giao-text-muted px-2.5 py-1.5 rounded-lg border border-giao-hairline bg-giao-card">
          {chs
            ? `当前保留了 ${drafts.length} 个备选槽位（有效 ${configuredCount} 名）；「金数分配」最多支持 ${MAX_BUDGET_REPLACEMENTS} 名备选。`
            : `${drafts.length} draft slots kept (${configuredCount} configured); Cost Budget supports up to ${MAX_BUDGET_REPLACEMENTS}.`}
        </p>
      ) : null}

      {/* Active Candidate Configuration */}
      <div className="p-3.5 rounded-xl border border-giao-hairline bg-giao-card space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={disabled}
            aria-label={chs ? '选择备选角色' : 'Select candidate character'}
            onClick={() => setCharPickerOpen(true)}
            className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition-colors duration-150 cursor-pointer disabled:opacity-40 min-w-[200px] ${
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
                  <div className="text-xs text-giao-primary font-medium">{chs ? '备选角色（点击更换）' : 'Candidate (change)'}</div>
                  <div className="text-sm font-semibold text-giao-text truncate">
                    {getCharName(gameNames, repChar.key, locale)}
                  </div>
                </div>
              </>
            ) : (
              <span className="text-xs font-medium text-giao-primary py-1">
                {chs ? '+ 点击选择备选角色（已有四星 / 五星）' : '+ Choose replacement character'}
              </span>
            )}
          </button>

          {rep && repChar && (
            <>
              <label className="text-xs space-y-1 flex-1 min-w-[210px]">
                <span className="text-xs text-giao-text-muted block">{chs ? '角色获取方式（计金规则）' : 'Acquisition & Cost'}</span>
                <PrecisionSelect
                  variant="well"
                  wrapperClassName="w-full"
                  aria-label={chs ? '备选角色获取方式' : 'Candidate acquisition mode'}
                  disabled={disabled || fixedFourStar}
                  className="h-8 text-xs"
                  value={isOwned ? 'owned' : 'new'}
                  onChange={(e) => {
                    const nextOwned = e.target.value === 'owned' && Boolean(dbCharForRep)
                    const nextBaseC = nextOwned ? Math.max(0, Math.min(6, Math.floor(dbCharForRep!.constellation))) : 0
                    updateActiveReplacement((prev) =>
                      prev
                        ? {
                            ...prev,
                            owned: nextOwned,
                            ownedConstellation: nextOwned ? nextBaseC : undefined,
                            maxConstellation: Math.max(nextBaseC, prev.maxConstellation ?? 6),
                            teammate: {
                              ...prev.teammate,
                              character: { ...prev.teammate.character, constellation: nextBaseC },
                            },
                          }
                        : prev
                    )
                  }}
                >
                  {dbCharForRep && (
                    <option value="owned">
                      {chs
                        ? `角色库已有 C${dbCharForRep.constellation}（换上 0 金${fixedFourStar ? ' · 命座手动固定' : ' · 补命 +1金/命'}）`
                        : `Owned C${dbCharForRep.constellation} (0 Cost swap${fixedFourStar ? ', fixed con' : ', +1 Cost/con'})`}
                    </option>
                  )}
                  <option value="new">
                    {chs ? '未拥有 / 新抽（0 命算 1 金 · 每多一命 +1 金）' : 'Unowned / New Pull (C0 = 1 Cost, +1 Cost/con)'}
                  </option>
                </PrecisionSelect>
              </label>

              <label className="text-xs space-y-1 min-w-[125px]">
                <span className="text-xs text-giao-text-muted block">{chs ? (fixedFourStar ? '模拟命座（0 金）' : '最多抽至') : (fixedFourStar ? 'Constellation (0 Cost)' : 'Max Constellation')}</span>
                <PrecisionSelect
                  variant="well"
                  wrapperClassName="w-full"
                  aria-label={chs ? '备选角色最多抽至' : 'Candidate max constellation'}
                  disabled={disabled}
                  className="h-8 text-xs giao-num"
                  value={fixedFourStar ? rep.teammate.character.constellation : maxConst}
                  onChange={(e) => {
                    const nextMax = Number(e.target.value)
                    updateActiveReplacement((prev) => (prev ? { ...prev, maxConstellation: nextMax, ...(fixedFourStar ? { owned: true, teammate: { ...prev.teammate, character: { ...prev.teammate.character, constellation: nextMax } } } : {}) } : prev))
                  }}
                >
                  {[0, 1, 2, 3, 4, 5, 6]
                    .filter((n) => fixedFourStar || n >= baseConst)
                    .map((n) => {
                      const cost = fixedFourStar ? 0 : isOwned ? n - baseConst : n + 1
                      return (
                        <option key={n} value={n}>
                          {chs ? `C${n} (${cost}金)` : `C${n} (${cost} Cost)`}
                        </option>
                      )
                    })}
                </PrecisionSelect>
              </label>
            </>
          )}
        </div>

        {rep && repChar && repWeapon && (
          <>
            {/* Weapons Row: Baseline 0-gold weapon + Optional Candidate 5-star weapon */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2.5 border-t border-giao-hairline items-start">
              {/* Baseline 0-gold Weapon */}
              <div className="p-3 rounded-xl border border-giao-hairline bg-giao-panel space-y-2">
                <div className="text-xs font-medium text-giao-text-secondary flex items-center justify-between gap-1.5">
                  <span className="flex items-center gap-1.5">
                    <Swords className="w-3.5 h-3.5 text-giao-text-muted" />
                    <span>{chs ? '基础武器（0 金 · 换上默认携带）' : 'Base Weapon (0 Cost default)'}</span>
                  </span>
                  {rep.baseWeaponOwnedId && (
                    <span className="px-1.5 py-0.5 rounded bg-giao-positive/15 border border-giao-positive/35 text-xs font-medium text-giao-positive">
                      {chs ? '库存五星 0金' : 'Owned 5★ · 0 Cost'}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={disabled}
                    aria-label={chs ? '选择备选角色初始武器' : 'Select candidate base weapon'}
                    onClick={() => setBaseWeaponPickerOpen(true)}
                    className="flex-1 min-w-[140px] h-8 flex items-center gap-2 px-2.5 rounded-lg border border-giao-hairline-strong hover:border-giao-primary/60 bg-giao-input text-xs text-giao-text cursor-pointer disabled:opacity-40 transition-colors"
                  >
                    <img src={safeWeaponIcon(repWeapon.key)} alt="" className="w-5 h-5 object-contain shrink-0" />
                    <span className="truncate font-medium">{getWeaponName(gameNames, repWeapon.key, locale)}</span>
                  </button>
                  {rep.baseWeaponOwnedId && matchingOwnedBaseFiveStars.length > 0 ? (
                    <PrecisionSelect
                      variant="well"
                      aria-label={chs ? '备选角色初始库存五星副本' : 'Candidate owned 5-star copy'}
                      disabled={disabled}
                      className="h-8 text-xs"
                      value={rep.baseWeaponOwnedId}
                      onChange={(e) => {
                        const copy = matchingOwnedBaseFiveStars.find((w) => w.id === e.target.value)
                        if (!copy) return
                        updateActiveReplacement((prev) =>
                          prev
                            ? {
                                ...prev,
                                baseWeaponOwnedId: copy.id,
                                candidate:
                                  prev.candidate?.ownedWeaponId === copy.id
                                    ? {
                                        ...prev.candidate,
                                        cost: 1,
                                        ownedWeaponId: undefined,
                                        weapon: {
                                          ...prev.candidate.weapon,
                                          level: 90,
                                          ascension: 6,
                                          refinement: 1,
                                          location: '',
                                          lock: false,
                                        },
                                      }
                                    : prev.candidate,
                                teammate: {
                                  ...prev.teammate,
                                  weapon: {
                                    ...prev.teammate.weapon,
                                    level: Math.min(90, copy.level),
                                    ascension: clampWeaponAscension(copy.level, copy.ascension, 6),
                                    refinement: copy.refinement,
                                  },
                                },
                              }
                            : prev
                        )
                      }}
                    >
                      {matchingOwnedBaseFiveStars.map((w, idx) => (
                        <option key={w.id} value={w.id}>
                          {chs ? `库存 #${idx + 1} · Lv.${w.level} R${w.refinement} · 0金` : `Owned #${idx + 1} · Lv.${w.level} R${w.refinement} · 0 Cost`}
                        </option>
                      ))}
                    </PrecisionSelect>
                  ) : (
                    <>
                      <PrecisionSelect
                        variant="well"
                        aria-label={chs ? '备选角色初始武器等级' : 'Candidate base weapon level'}
                        disabled={disabled}
                        className="h-8 text-xs giao-num"
                        value={`${curWeaponLevel}/${curWeaponAsc}`}
                        onChange={(e) => {
                          const [lv, asc] = e.target.value.split('/').map(Number)
                          updateRepWeapon({ level: lv!, ascension: clampWeaponAscension(lv!, asc, repWeaponMaxAsc) })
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
                        aria-label={chs ? '备选角色初始武器精炼' : 'Candidate base weapon refinement'}
                        disabled={disabled}
                        className="h-8 text-xs giao-num"
                        value={repWeapon.refinement}
                        onChange={(e) => updateRepWeapon({ refinement: Number(e.target.value) as 1 | 2 | 3 | 4 | 5 })}
                      >
                        {[1, 2, 3, 4, 5].map((r) => (
                          <option key={r} value={r}>
                            R{r}
                          </option>
                        ))}
                      </PrecisionSelect>
                    </>
                  )}
                </div>
                <p className="text-xs text-giao-text-muted">
                  {chs
                    ? '1–4★ 可自由选择；常驻五星与库存武器不计金数；新抽限定五星请在右侧添加（每把 1 金）。'
                    : '1–4★ unrestricted; standard 5★ and inventory weapons are 0 Cost (add newly pulled limited 5★ on the right for 1 Cost).'}
                </p>
              </div>

              {/* Candidate 5-Star Weapon (0 or 1 gold) */}
              <div className="p-3 rounded-xl border border-giao-hairline bg-giao-panel space-y-2">
                <div className="text-xs font-medium text-giao-text-secondary flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-giao-primary" />
                  <span>{chs ? '候选五星武器（参与金数分配 · 可选）' : 'Candidate 5★ Weapon (optional)'}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={disabled}
                    aria-label={chs ? '备选角色候选五星武器' : 'Select candidate 5-star weapon'}
                    onClick={() => setCandWeaponPickerOpen(true)}
                    className={`${btnClass} flex-1 text-left flex items-center gap-2 ${rep.candidate ? 'text-giao-text' : 'text-giao-text-secondary'}`}
                  >
                    {rep.candidate && (
                      <img src={safeWeaponIcon(rep.candidate.weapon.key)} alt="" className="w-5 h-5 object-contain shrink-0" />
                    )}
                    <span className="truncate">
                      {rep.candidate
                        ? getWeaponName(gameNames, rep.candidate.weapon.key, locale)
                        : chs
                          ? '选择五星武器（如专武）'
                          : 'Choose 5★ weapon'}
                    </span>
                  </button>
                  {rep.candidate && (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => updateCandidateWeapon(undefined)}
                      className={btnClass}
                    >
                      {chs ? '移除' : 'Remove'}
                    </button>
                  )}
                </div>
                {rep.candidate && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-giao-text-muted shrink-0">{chs ? '获取方式' : 'Source'}</span>
                      <PrecisionSelect
                        variant="well"
                        wrapperClassName="flex-1 min-w-0"
                        aria-label={chs ? '备选角色候选武器获取方式' : 'Candidate weapon source'}
                        disabled={disabled}
                        className="h-8 text-xs"
                        value={rep.candidate.ownedWeaponId ?? 'new'}
                        onChange={(e) => {
                          const ownedWep = weapons.find((w) => w.id === e.target.value)
                          updateCandidateWeapon({
                            ...rep.candidate!,
                            cost: ownedWep ? 0 : 1,
                            ownedWeaponId: ownedWep?.id,
                            weapon: ownedWep
                              ? { ...ownedWep }
                              : { ...rep.candidate!.weapon, level: 90, ascension: 6, refinement: 1, location: '', lock: false },
                          })
                        }}
                      >
                        <option value="new">{chs ? (isStandardFiveStarWeapon(rep.candidate.weapon.key) ? '常驻 · 90级R1 · 0金' : '新抽 · 90级R1 · 1金') : (isStandardFiveStarWeapon(rep.candidate.weapon.key) ? 'Standard · Lv.90 R1 · 0 Cost' : 'New Pull · Lv.90 R1 · 1 Cost')}</option>
                        {matchingOwnedCandidateWeapons.map((w, idx) => (
                          <option key={w.id} value={w.id}>
                            {chs ? `库存 #${idx + 1} · Lv.${w.level} R${w.refinement} · 0金` : `Owned #${idx + 1} · Lv.${w.level} R${w.refinement} · 0 Cost`}
                          </option>
                        ))}
                      </PrecisionSelect>
                    </div>
                    {candWeaponConds.length > 0 && (
                      <div className="space-y-1.5">
                        {candWeaponConds.map((def) => (
                          <BuffToggleCard
                            key={`cand-wep:${def.name}`}
                            def={def}
                            weaponRefinement={rep.candidate!.weapon.refinement}
                            locale={locale}
                            compact
                            value={rep.candidate!.conditionals.find((c) => c.name === def.name)?.value}
                            onChange={(value) => {
                              const src = String(activeSlot) as ConditionalInput['src']
                              const filtered = rep.candidate!.conditionals.filter((c) => c.name !== def.name)
                              const nextConds =
                                value === 0 || value === '0' || value === ''
                                  ? filtered
                                  : [...filtered, { src, sheet: rep.candidate!.weapon.key, name: def.name, value }]
                              updateCandidateWeapon({ ...rep.candidate!, conditionals: nextConds })
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Expandable Build, Stat Overrides & Buff Conditionals */}
            <div className="border-t border-giao-hairline pt-2.5">
              <button
                type="button"
                onClick={() => setAdvancedOpen((o) => !o)}
                className="w-full flex items-center justify-between text-xs text-giao-text-secondary hover:text-giao-text cursor-pointer py-1"
              >
                <span className="flex items-center gap-1.5 font-medium text-giao-primary">
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>
                    {chs
                      ? `练度、圣遗物 4 件套、面板覆盖与触发条件（已启用 ${rep.conditionals.length} 项）`
                      : `Stats, 4pc Set, Overrides & Triggers (${rep.conditionals.length} active)`}
                  </span>
                </span>
                {advancedOpen ? <ChevronUp className="w-4 h-4 text-giao-text-muted" /> : <ChevronDown className="w-4 h-4 text-giao-text-muted" />}
              </button>

              {advancedOpen && (
                <div className="mt-2.5 space-y-3">
                  {/* Level, Talents & 4pc Set */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs items-start">
                    <div className="p-3 rounded-xl border border-giao-hairline bg-giao-panel space-y-2">
                      <div className="grid grid-cols-4 gap-2">
                        <label className="space-y-1">
                          <span className="text-xs text-giao-text-muted block">{chs ? '等级' : 'Lv'}</span>
                          <PrecisionSelect
                            variant="well"
                            wrapperClassName="w-full"
                            aria-label={chs ? '备选角色等级突破' : 'Candidate level'}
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
                        {(() => {
                          const eff = getEffectiveRosterTalents(repChar.key, baseConst, repChar.talent, gameNames)
                          return (
                            [
                              ['auto', chs ? '普攻 A' : 'NA'],
                              ['skill', chs ? '战技 E' : 'Skill'],
                              ['burst', chs ? '爆发 Q' : 'Burst'],
                            ] as const
                          ).map(([field, lbl]) => {
                            const baseVal = repChar.talent[field]
                            const bonus = Math.max(0, eff[field] - baseVal)
                            return (
                              <label key={field} className="space-y-1">
                                <span className="text-xs text-giao-text-muted flex items-center justify-between">
                                  <span>{lbl}</span>
                                  {bonus > 0 && <span className="text-giao-primary giao-num">+{bonus}</span>}
                                </span>
                                <PrecisionSelect
                                  variant="well"
                                  wrapperClassName="w-full"
                                  accent={bonus > 0}
                                  aria-label={`${chs ? '备选角色' : 'Candidate '}${lbl}`}
                                  disabled={disabled}
                                  className="h-8 text-xs giao-num"
                                  value={baseVal}
                                  onChange={(e) =>
                                    updateRepChar({ talent: { ...repChar.talent, [field]: Number(e.target.value) } })
                                  }
                                >
                                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((lv) => (
                                    <option key={lv} value={lv}>
                                      Lv.{lv + bonus}
                                    </option>
                                  ))}
                                </PrecisionSelect>
                              </label>
                            )
                          })
                        })()}
                      </div>
                      <p className="text-xs text-giao-text-muted">
                        {chs ? '各金数方案会根据该行命座自动计入 C3/C5 天赋 +3。' : 'C3/C5 +3 is automatically applied per scenario constellation.'}
                      </p>
                    </div>

                    <div className="p-3 rounded-xl border border-giao-hairline bg-giao-panel space-y-2">
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name={`budget-art-mode-${currentDraftId}`}
                            disabled={disabled || repEquippedArts.length === 0}
                            checked={useDbEquipment}
                            onChange={() => {
                              updateActiveDraft((draft) => {
                                const prev = draft.replacement
                                if (!prev) return { ...draft, artMode: 'equipped' }
                                const oldManualSet = prev.teammate.set4
                                const eqSet4 = detectEquippedFourPieceSet(repEquippedArts)
                                return {
                                  ...draft,
                                  artMode: 'equipped',
                                  replacement: {
                                    ...prev,
                                    teammate: { ...prev.teammate, artifacts: repEquippedArts, set4: '' },
                                    conditionals:
                                      oldManualSet && oldManualSet !== eqSet4
                                        ? prev.conditionals.filter((c) => c.sheet !== oldManualSet)
                                        : prev.conditionals,
                                  },
                                }
                              })
                            }}
                          />
                          <span>{chs ? `沿用角色库 (${repEquippedArts.length} 件)` : `Equipped (${repEquippedArts.length})`}</span>
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name={`budget-art-mode-${currentDraftId}`}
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
                          <span>{chs ? '手动指定辅助 4 件套' : 'Manual 4pc'}</span>
                        </label>
                      </div>
                      {useDbEquipment ? (
                        <p className="text-xs text-giao-positive">
                          {equipmentSummary(rep.teammate.artifacts ?? [], gameNames, locale)}
                        </p>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={disabled}
                            aria-label={chs ? '选择备选角色辅助套装' : 'Select candidate 4pc set'}
                            onClick={() => setSetPickerOpen(true)}
                            className={`${btnClass} flex-1 text-left text-giao-primary`}
                          >
                            {rep.teammate.set4
                              ? `${getSetName(gameNames, rep.teammate.set4, locale)}${chs ? '（4件套）' : ' (4pc)'}`
                              : chs
                                ? '未指定辅助 4 件套（点击选择）'
                                : 'No 4pc set (select)'}
                          </button>
                          {rep.teammate.set4 && (
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() =>
                                updateActiveReplacement((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        teammate: { ...prev.teammate, set4: '' },
                                        conditionals: prev.conditionals.filter((c) => c.sheet !== prev.teammate.set4),
                                      }
                                    : prev
                                )
                              }
                              className={btnClass}
                            >
                              {chs ? '清除' : 'Clear'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Stat Overrides & Auto-Cap */}
                  <div className="p-3 rounded-xl border border-giao-hairline bg-giao-panel space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-giao-text-secondary">{chs ? '面板覆盖（拐力属性）' : 'Stat Overrides'}</span>
                      {hasCapSuggestion && (
                        <label className="flex items-center gap-1.5 text-giao-positive cursor-pointer">
                          <input
                            type="checkbox"
                            aria-label={chs ? '备选角色转模属性按上限吃满' : 'Auto-fill candidate buff caps'}
                            disabled={disabled}
                            checked={autoCapEnabled}
                            onChange={(e) => toggleAutoCap(e.target.checked)}
                          />
                          <span>{chs ? '转模属性按上限吃满（仅更新相关项）' : 'Auto-cap relevant stats'}</span>
                        </label>
                      )}
                    </div>
                    <div className="grid grid-cols-3 md:grid-cols-6 gap-2">
                      {STAT_OVERRIDE_FIELDS.map((f) => (
                        <label key={f.key} className="space-y-0.5">
                          <span className="text-xs text-giao-text-muted block">{chs ? f.chs : f.en}</span>
                          <input
                            type="number"
                            aria-label={`${chs ? '备选角色面板覆盖' : 'Candidate override'} ${chs ? f.chs : f.en}`}
                            disabled={disabled}
                            placeholder={typeof f.placeholder === 'string' ? f.placeholder : f.placeholder[locale]}
                            value={currentOverrides?.[f.key] ?? ''}
                            onChange={(e) => updateStatOverride(f.key, e.target.value)}
                            className={`${selectClass} w-full giao-num`}
                          />
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Character / Base Weapon / Set / Moonsign Conditionals */}
                  <div className="space-y-2">
                    <div className="text-xs text-giao-text-muted">
                      {chs
                        ? `备选角色触发条件（已按最高 C${maxConst} 展开，引擎会按各方案实际命座自动忽略未解锁效果）`
                        : `Candidate buff triggers (expanded up to C${maxConst}; locked constellations ignored per scenario)`}
                    </div>
                    <ConditionalTypeGroups
                      defs={repCharConds}
                      locale={locale}
                      constellation={maxConst}
                      ascension={repChar.ascension}
                      getValue={(name) => getRepCond(repChar.key, name)}
                      onChange={(name, v) => setRepCond(repChar.key, name, v)}
                    />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {repCharConds
                        .filter((d) => !conditionalTypeGroup(d))
                        .map((def) => {
                          if (def.sheet === 'Durin' && isDurinReactionConditional(def.name)) {
                            return def.name === 'a1WhiteAnemo' ? (
                              <DurinReactionSelector
                                key="budget-durin-reactions"
                                locale={locale}
                                constellation={maxConst}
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

                    {/* Post-replacement Resonances & Polestar Field */}
                    {(nextResonances.length > 0 || showStellarField || nextMoonsignCount >= 1) && (
                      <div className="p-3 rounded-xl border border-giao-hairline bg-giao-panel space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-giao-primary flex items-center gap-1.5">
                            <Shield className="w-3.5 h-3.5" />
                            <span>{chs ? '替换后共鸣与星辉领域' : 'Post-Swap Resonances & Polestar Field'}</span>
                          </span>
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
                            {nextResonances.map((ele) => (
                              <span key={ele} className={`px-2 py-0.5 rounded-md border text-xs ${ELEMENT_META[ele].badge}`}>
                                {RESONANCE_INFO[ele][locale]}
                              </span>
                            ))}
                          </div>
                        </div>
                        {showStellarField && (
                          <div className="flex flex-wrap items-center gap-3">
                            <label className="flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={stellarField.active}
                                onChange={(e) => setTeamCond('reaction', 'polestarActive', e.target.checked ? 1 : 0)}
                              />
                              <span>{chs ? '处于星辉领域' : 'Inside Polestar Field'}</span>
                            </label>
                            <label className="flex items-center gap-1.5">
                              <span>{chs ? '层数' : 'Stacks'}</span>
                              <PrecisionSelect
                                variant="well"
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
                            {stellarField.active && stellarField.bonusStacks > 0 && (
                              <span className="text-xs text-giao-accent">
                                {stellarField.effectiveStacks > stellarField.stacks
                                  ? chs
                                    ? `含安娜丝塔夏 A4 +1 → 有效 ${stellarField.effectiveStacks}/12 层`
                                    : `Anastasya A4 +1 → ${stellarField.effectiveStacks}/12`
                                  : chs
                                    ? '含安娜丝塔夏 A4 +1，已达 12 层上限'
                                    : 'Anastasya A4 +1, capped at 12'}
                              </span>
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
                    )}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Sub-pickers */}
      <CharacterPickerModal
        open={charPickerOpen}
        title={chs ? '选择备选角色' : 'Select replacement character'}
        locale={locale}
        gameNames={gameNames}
        onlyPullableFiveStar={!scopedPool}
        allowedKeys={scopedPool ? Object.keys(gameNames?.characters ?? {}).filter(key => ownedOnly ? characters.some(c => c.key === key) : isPullableFiveStar(key, gameNames ?? undefined) || characters.some(c => c.key === key && gameNames?.characters[key as CharacterKey]?.rarity === 4)) as CharacterKey[] : undefined}
        selectedKey={repChar?.key ?? ''}
        disabledKeys={disabledCharKeys}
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
          open={baseWeaponPickerOpen}
          locale={locale}
          gameNames={gameNames}
          condCatalog={condCatalog}
          weaponType={repCharMeta?.weaponType ?? 'sword'}
          selectedKey={repWeapon.key}
          allowedFiveStarKeys={allowedBaseFiveStarKeys}
          hint={
            chs
              ? '0 金基础武器包含 1–4★、常驻五星及库存可用五星；新抽限定五星请加入候选武器，每把计 1 金。'
              : '0-Cost base weapons include 1–4★, standard 5★, and owned 5★ copies. Add newly pulled limited 5★ weapons as candidate weapons (1 Cost each).'
          }
          getConditions={(key) => rep.conditionals.filter((c) => c.sheet === key)}
          onSelect={(key, selectedConds) => {
            updateActiveDraft((draft) => {
              const prev = draft.replacement
              if (!prev) return draft
              const prevWep = prev.teammate.weapon
              const oldWep = prevWep.key
              const sameWeapon = oldWep === key
              const prevRarity = gameNames?.weapons[oldWep]?.rarity ?? 4
              const rarity = gameNames?.weapons[key]?.rarity ?? 4
              const maxAsc: 4 | 6 = rarity <= 2 ? 4 : 6
              const maxLv = maxAsc === 4 ? 70 : 90
              const prevCap = combinedCapSuggestion(prev.teammate.character.key, oldWep, prev.candidate?.weapon.key)
              const nextCap = combinedCapSuggestion(prev.teammate.character.key, key, prev.candidate?.weapon.key)
              const charLoc = charKeyToLocCharKey(prev.teammate.character.key)
              let nextOwnedId: string | undefined
              let nextLv: number
              let nextAsc: 0 | 1 | 2 | 3 | 4 | 5 | 6
              let nextRef: 1 | 2 | 3 | 4 | 5
              if (rarity === 5) {
                const matchingCopies = availableOwnedFiveStarWeapons.filter((w) => w.key === key)
                const ownedCopy =
                  matchingCopies.find((w) => w.id === prev.baseWeaponOwnedId) ??
                  matchingCopies.find((w) => w.location === charLoc) ??
                  matchingCopies[0]
                if (!ownedCopy && !isStandardFiveStarWeapon(key)) return draft
                nextOwnedId = ownedCopy?.id
                nextLv = Math.min(maxLv, ownedCopy?.level ?? 90)
                nextAsc = clampWeaponAscension(nextLv, ownedCopy?.ascension ?? 6, maxAsc)
                nextRef = ownedCopy?.refinement ?? 1
              } else {
                const ownedSame = weapons.find((w) => w.key === key && w.location === charLoc)
                if (sameWeapon) {
                  nextLv = Math.min(maxLv, prevWep.level)
                  nextAsc = clampWeaponAscension(nextLv, prevWep.ascension, maxAsc)
                  nextRef = prevWep.refinement
                } else if (ownedSame) {
                  nextLv = Math.min(maxLv, ownedSame.level)
                  nextAsc = clampWeaponAscension(nextLv, ownedSame.ascension, maxAsc)
                  nextRef = ownedSame.refinement
                } else {
                  nextLv = maxLv
                  nextAsc = maxAsc
                  nextRef = prevRarity >= 5 ? 1 : prevWep.refinement
                }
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
                  if (draft.autoCapEnabled || working[k] === undefined) working[k] = v
                }
                nextOv = hasAnyOverride(working) ? working : undefined
              }
              const src = String(prev.slotIndex) as ConditionalInput['src']
              const kept = prev.conditionals.filter((c) => c.sheet !== oldWep && c.sheet !== key)
              const injected = (selectedConds ?? []).map((c) => ({ ...c, src, sheet: key }))
              const nextCandidate =
                nextOwnedId && prev.candidate?.ownedWeaponId === nextOwnedId
                  ? {
                      ...prev.candidate,
                      cost: 1 as const,
                      ownedWeaponId: undefined,
                      weapon: {
                        ...prev.candidate.weapon,
                        level: 90,
                        ascension: 6 as const,
                        refinement: 1 as const,
                        location: '' as const,
                        lock: false,
                      },
                    }
                  : prev.candidate
              return {
                ...draft,
                autoCapEnabled: shouldApplyAutoCap && hasAnyOverride(nextCap.overrides) ? true : hasAnyOverride(nextCap.overrides) ? draft.autoCapEnabled : false,
                replacement: {
                  ...prev,
                  baseWeaponOwnedId: nextOwnedId,
                  candidate: nextCandidate,
                  teammate: {
                    ...prev.teammate,
                    weapon: { ...prevWep, key, level: nextLv, ascension: nextAsc, refinement: nextRef },
                    statOverrides: nextOv,
                  },
                  conditionals: [...kept, ...injected],
                },
              }
            })
            setBaseWeaponPickerOpen(false)
          }}
          onClose={() => setBaseWeaponPickerOpen(false)}
        />
      )}

      {rep && repChar && repWeapon && (
        <WeaponPickerModal
          open={candWeaponPickerOpen}
          locale={locale}
          gameNames={gameNames}
          condCatalog={condCatalog}
          onlyRarity={5}
          weaponType={repCharMeta?.weaponType ?? 'sword'}
          selectedKey={rep.candidate?.weapon.key ?? repWeapon.key}
          getConditions={(key) =>
            rep.candidate?.weapon.key === key ? rep.candidate.conditionals : []
          }
          onSelect={(key, selectedConds) => {
            const src = String(activeSlot) as ConditionalInput['src']
            updateCandidateWeapon({
              weapon: { key, level: 90, ascension: 6, refinement: 1, location: '', lock: false },
              cost: 1,
              conditionals: (selectedConds ?? []).map((c) => ({ ...c, src, sheet: key })),
            })
            setCandWeaponPickerOpen(false)
          }}
          onClose={() => setCandWeaponPickerOpen(false)}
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
          title={chs ? '选择备选角色辅助 4 件套' : 'Select Candidate 4pc Support Set'}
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
    </section>
  )
}
