import { formulaDisplayElement } from './PureHelpers'
import { jsonKey as parametricJsonKey, makeValueProbe, parametricDetach, type ParametricPrepCache } from './ParametricPrep'
import type { NumTagFree } from '@genshin-optimizer/pando/engine'
import { resolveUnlockedFormulaTarget } from './FormulaUnlocks'
import { WRIOTHESLEY_EXTRA_TARGETS } from './WriothesleyCompatibility'
import { applyCapturedRollMetadata } from './CaptureRolls'
import { normalizeConditionalInputs } from './ConditionalLimits'
import { resolveStellarField } from './StellarField'
import { compatibleCalculatorWithEntries as genshinCalculatorWithEntries, fastCompatibleCalculatorWithEntries, xianyunTeammateImpactEntries } from './FormulaCompatibility'
import { rememberExactSearch } from './ExactSearchCache'
import { getMagicTeamStatus, MAGIC_QUALIFICATION_CONDITIONS, REVELATION_QUALIFICATION_CONDITIONS, REVELATION_HEXEREI_TALLY_CHARACTERS, conditionalIsOn } from './CharacterMechanics'
import { objKeyMap, toDecimal } from '@genshin-optimizer/common/util'
import type { Preset } from '@genshin-optimizer/game-opt/engine'
import type { NumNode } from '@genshin-optimizer/pando/engine'
import {
  cmpEq,
  cmpGE,
  cmpGT,
  cmpLE,
  cmpLT,
  cmpNE,
  constant,
  detach,
  executionStr,
  lookup,
  max,
  min,
  prod,
  prune,
  read,
  subscript,
  sum,
  sumfrac,
  tag,
} from '@genshin-optimizer/pando/engine'
import type { Candidate, Progress } from '@genshin-optimizer/game-opt/solver'
import { buildCount } from '@genshin-optimizer/game-opt/solver'
import { runOptimizeWorksChunk } from './OptimizeSearch'
export { runOptimizeWorksChunk } from './OptimizeSearch'
import { compareRawBuilds } from './FastBranchSolver'
import { buildFastSetSearchPlan, type FastSetSearchPlan } from './FastSetSolver'
export type { FastSetSearchPlan } from './FastSetSolver'
export { compareRawBuilds } from './FastBranchSolver'
import type {
  ArtifactSetKey,
  ArtifactSlotKey,
  CharacterKey,
  ElementKey,
  MainStatKey,
  SubstatKey,
  WeaponKey,
  WeaponTypeKey,
} from '@genshin-optimizer/gi/consts'
import {
  allArtifactSetKeys,
  allArtifactSlotKeys,
  allCharacterKeys,
  allSubstatKeys,
  allWeaponKeys,
  charKeyToLocCharKey,
} from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact, ICachedWeapon, PandoStatFilter } from '@genshin-optimizer/gi/db'
import type { IArtifact, ICharacter, IWeapon } from '@genshin-optimizer/gi/good'
import {
  artifactsData,
  charData,
  conditionalEntries,
  conditionals,
  enemy,
  enemyDebuff,
  formulaCatalog,
  own,
  ownBuff,
  pandoContextEntries,
  percent,
  Read,
  tagToStat,
  teamBuff,
  teamData,
  weaponData,
  withMember,
  withPreset,
} from '@genshin-optimizer/gi/formula'
import type { Calculator, Tag, TagMapNodeEntries } from '@genshin-optimizer/gi/formula'
import { StatFilterTagToTag } from '@genshin-optimizer/gi/pando-solver'
import {
  getArtifactEfficiency,
  getArtifactMeta,
  getMainStatDisplayValue,
  getMainStatValue,
} from '@genshin-optimizer/gi/util'
import { allStats } from '@genshin-optimizer/gi/stats'
import gameNamesData from '../generated/game_names.json' with { type: 'json' }
import { getLocalizedFormulaName } from './FormulaNames'
import { getCondCatalog, isConditionalTeamUnlocked, isMoonsignCharacter } from './CondCatalog'
import { buildDefaultSetConditionals } from './PureHelpers'
import {
  getRegisteredBetaPack,
  isBetaCharacterKey,
  isBetaWeaponKey,
  type BetaMemberContext,
  type BetaPandoSdk,
  type BetaStandardDmgParams,
  type BetaStellarDirectDmgParams,
} from './BetaPackRegistry'
import {
  buildSpecialReactionTargetNode,
  buildStellarDirectDmgForBeta,
  buildTransformativeLunarNode,
  getSpecialReactionSkillSpec,
  getFormulaSpecialReactionMeta,
  resolveLunarReactionTriggerSrc,
  type SpecialReactionSkillSpec,
  TRANS_LVL_MULTIS_EXACT,
  type OverlayMemberInfo,
  type OverlayTeamContext,
} from './LunarStellarOverlay'
import { enrichGameNames, MELEE_WEAPON_TYPES, type ReactionMode } from './Reactions'

export type { ReactionMode }

export type TalentSlot = 'auto' | 'skill' | 'burst'

export interface CharacterTalentBoost {
  c3?: TalentSlot
  c5?: TalentSlot
}

export interface CharacterNameMeta {
  chs: string
  en: string
  element: ElementKey
  weaponType: WeaponTypeKey
  rarity: number
  talentBoost?: CharacterTalentBoost
}

export interface WeaponNameMeta {
  chs: string
  en: string
  weaponType: WeaponTypeKey
  rarity: number
}

export interface GameNamesBundle {
  goVersion: string
  slots: Record<ArtifactSlotKey, { chs: string; en: string }>
  statKeys: Record<string, { chs: string; en: string; isPercent: boolean }>
  artifactSets: Record<
    string,
    {
      chs: string
      en: string
      rarities?: number[]
      maxRarity?: number
      setEffects: { chs: Record<string, string>; en: Record<string, string> }
      pieces: Partial<Record<ArtifactSlotKey, { chs: string; en: string }>>
    }
  >
  characters: Record<string, CharacterNameMeta>
  weapons: Record<string, WeaponNameMeta>
}

const betaTalentBoostCache = new Map<string, CharacterTalentBoost>()

function probeBetaTalentBoost(charKey: string): CharacterTalentBoost {
  const cached = betaTalentBoostCache.get(charKey)
  if (cached) return cached
  const beta = getRegisteredBetaPack()
  if (!beta) return {}
  try {
    const wepKey = beta.manifest.weapons[0] ?? 'DullBlade'
    const evalAt = (con: number) => {
      const char: ICharacter = {
        key: charKey as CharacterKey,
        level: 90,
        ascension: 6,
        constellation: con,
        talent: { auto: 1, skill: 1, burst: 1 },
      }
      const wep: IWeapon = {
        key: wepKey as WeaponKey,
        level: 90,
        ascension: 6,
        refinement: 1,
        location: charKey as IWeapon['location'],
        lock: false,
      }
      const calc = genshinCalculatorWithEntries([
        ...teamData(['0']),
        ...withMember('0', ...betaCharData(char), ...betaWeaponData(wep), ...artifactsData([])),
        ...beta.buildTeamEntries(
          {
            members: [{ src: '0', character: char, weapon: wep, artifacts: [], isActive: true, activeMember: '0', conditionals: [], allMembers: [{ src: '0', character: char, weapon: wep, setCounts: {} }] }],
            activeMember: '0',
            conditionals: [],
          },
          buildBetaPandoSdk({
            members: [{ src: '0', charKey: charKey as CharacterKey, ascension: 6, constellation: con, element: 'anemo', isMoonsign: false }],
            activeMember: '0',
            moonsignCount: 0,
            conditionals: [],
          })
        ),
      ])
      return {
        auto: Number(calc.compute(own.char.auto.with('src', '0')).val) || 1,
        skill: Number(calc.compute(own.char.skill.with('src', '0')).val) || 1,
        burst: Number(calc.compute(own.char.burst.with('src', '0')).val) || 1,
      }
    }
    const t2 = evalAt(2)
    const t3 = evalAt(3)
    const t5 = evalAt(5)
    const boost: CharacterTalentBoost = {}
    for (const slot of ['auto', 'skill', 'burst'] as const) {
      if (t3[slot] - t2[slot] >= 3) boost.c3 = slot
      else if (t5[slot] - t3[slot] >= 3) boost.c5 = slot
    }
    betaTalentBoostCache.set(charKey, boost)
    return boost
  } catch {
    return {}
  }
}

import {
  computeEffectiveRosterTalents,
  resolveArtifactSetPrefs,
  type ResolvedSetPrefs,
} from './PureHelpers'

export { resolveArtifactSetPrefs, type ResolvedSetPrefs }

export function getEffectiveRosterTalents(
  charKey: string,
  constellation: number,
  base: { auto: number; skill: number; burst: number },
  gameNames?: GameNamesBundle | null
): {
  auto: number
  skill: number
  burst: number
  c3Target?: TalentSlot
  c5Target?: TalentSlot
} {
  return computeEffectiveRosterTalents(charKey, constellation, base, gameNames ?? getGameNames())
}

let gameNamesMemo: { beta: ReturnType<typeof getRegisteredBetaPack>; names: GameNamesBundle } | undefined

/** Read-only and shared: rebuilt only when the registered Beta pack changes (it is called per scenario). */
export function getGameNames(): GameNamesBundle {
  const beta = getRegisteredBetaPack()
  if (gameNamesMemo?.beta !== beta) gameNamesMemo = { beta, names: buildGameNames(beta) }
  return gameNamesMemo.names
}

function buildGameNames(beta: ReturnType<typeof getRegisteredBetaPack>): GameNamesBundle {
  const base = enrichGameNames(gameNamesData as unknown as GameNamesBundle)
  if (!beta) return base
  const betaChars: Record<string, CharacterNameMeta> = {}
  for (const [ck, meta] of Object.entries(beta.gameNamesPatch.characters)) {
    betaChars[ck] = meta.talentBoost
      ? meta
      : { ...meta, talentBoost: probeBetaTalentBoost(ck) }
  }
  return {
    ...base,
    characters: { ...base.characters, ...betaChars },
    weapons: { ...base.weapons, ...beta.gameNamesPatch.weapons },
    artifactSets: { ...base.artifactSets, ...beta.gameNamesPatch.artifactSets },
  }
}

export interface ArtifactRVEvaluation {
  mainStatVal: number
  currentRV: number
  maxRV: number
  substatBreakdown: Array<{
    key: SubstatKey | ''
    value: number
    rolls: number[]
    efficiency: number
  }>
}

export function evaluateArtifactRV(
  artifact: IArtifact,
  substatFilter: readonly SubstatKey[] = allSubstatKeys
): ArtifactRVEvaluation {
  const filterSet = new Set<SubstatKey>(substatFilter)
  const { currentEfficiency, maxEfficiency } = getArtifactEfficiency(artifact, filterSet)
  const artifactMeta = applyCapturedRollMetadata(artifact,getArtifactMeta(artifact).artifactMeta)
  const mainStatVal = getMainStatDisplayValue(
    artifact.mainStatKey,
    artifact.rarity,
    artifact.level
  )
  const exactEfficiency = artifactMeta.substats.reduce((n,s,i)=>n+(filterSet.has(artifact.substats[i]!.key as SubstatKey)?s.efficiency:0),0)
  const effectiveEfficiency = 'captureRollRecords' in artifact ? exactEfficiency : currentEfficiency
  return {
    mainStatVal,
    currentRV: effectiveEfficiency * 100,
    maxRV: (maxEfficiency + effectiveEfficiency - currentEfficiency) * 100,
    substatBreakdown: artifact.substats.map((sub, idx) => ({
      key: sub.key,
      value: sub.value,
      rolls: artifactMeta.substats[idx]?.rolls ?? [],
      efficiency: (artifactMeta.substats[idx]?.efficiency ?? 0) * 100,
    })),
  }
}

export type FormulaGroup =
  | 'normal'
  | 'charged'
  | 'plunging'
  | 'skill'
  | 'burst'
  | 'passive'
  | 'stat'
  | 'fun'

export interface FormulaTargetOption {
  /** Shared with the renderer; null means this is an ordinary damage/stat target. */
  specialReaction?: SpecialReactionSkillSpec | null
  id: string
  sheet: string
  name: string
  dim: string
  category: 'character' | 'stat' | 'fun'
  group: FormulaGroup
  element?: string
  tag: Tag
}

function classifyFormulaGroup(category: 'character' | 'stat' | 'fun', name: string, tag: Tag): FormulaGroup {
  if (category === 'stat') return 'stat'
  if (category === 'fun') return 'fun'
  const lower = name.toLowerCase()
  const move = String((tag as Record<string, unknown>)['move'] ?? '').toLowerCase()
  if (move === 'normal' || lower.startsWith('normal')) return 'normal'
  if (move === 'charged' || lower.startsWith('charged')) return 'charged'
  if (move === 'plunging' || lower.startsWith('plunging')) return 'plunging'
  if (move === 'skill' || lower.startsWith('skill')) return 'skill'
  if (move === 'burst' || lower.startsWith('burst')) return 'burst'
  return 'passive'
}

// Team overlay construction reads a character's formula list on every scenario; the list only
// depends on the character and the registered Beta pack, so internal readers share one copy.
const characterFormulaCache = new WeakMap<object, Map<string, readonly FormulaTargetOption[]>>()
const NO_BETA_PACK = {}
function sharedCharacterFormulas(charKey: CharacterKey): readonly FormulaTargetOption[] {
  const scope = getRegisteredBetaPack() ?? NO_BETA_PACK
  let byChar = characterFormulaCache.get(scope)
  if (!byChar) { byChar = new Map(); characterFormulaCache.set(scope, byChar) }
  let list = byChar.get(charKey)
  if (!list) { list = listCharacterFormulas(charKey); byChar.set(charKey, list) }
  return list
}

export function listCharacterFormulas(charKey: CharacterKey): FormulaTargetOption[] {
  const out: FormulaTargetOption[] = []
  const catalog = formulaCatalog as Record<
    string,
    Record<string, { sheet: string; name: string; dims: Record<string, Tag>; exposeInProd?: boolean }>
  >

  const betaPack = getRegisteredBetaPack()
  if (betaPack && isBetaCharacterKey(charKey)) {
    out.push(...betaPack.listCharacterFormulas(charKey))
  } else {
    const charEntries = catalog[charKey]
    if (charEntries) {
      for (const [name, entry] of Object.entries(charEntries)) {
        if (entry.exposeInProd === false) continue
        for (const [dim, tag] of Object.entries(entry.dims)) {
          out.push({
            id: `${charKey}:${name}:${dim}`,
            sheet: charKey,
            name,
            dim,
            category: 'character',
            group: classifyFormulaGroup('character', name, tag),
            element: typeof (tag as Record<string, unknown>)['ele'] === 'string'
              ? String((tag as Record<string, unknown>)['ele'])
              : undefined,
            tag,
          })
        }
      }
    }
  }

  const firstHitSource = charKey === 'Kinich' ? 'skill_cannon' : charKey === 'Zibai' ? 'skill_stride2Dmg' : undefined
  if (charKey === 'Wriothesley') for (const [name, move] of WRIOTHESLEY_EXTRA_TARGETS) {
    out.push({ id: `${charKey}:${name}:dmg`, sheet: charKey, name, dim: 'dmg', category: 'character', group: move,
      element: 'cryo', tag: { et: 'own', sheet: charKey, qt: 'formula', q: 'dmg', name, move, ele: 'cryo' } })
  }
  if (firstHitSource) {
    const source = out.find(f => f.name === firstHitSource && f.dim === 'dmg')
    if (source) {
      const name = charKey === 'Kinich' ? 'skill_cannonFirstDmg' : 'skill_stride2FirstDmg'
      out.push({ ...source, id: `${charKey}:${name}:dmg`, name, tag: { ...source.tag, name } })
    }
  }
  const statEntries = catalog['stat']
  if (statEntries) {
    for (const [name, entry] of Object.entries(statEntries)) {
      for (const [dim, tag] of Object.entries(entry.dims)) {
        out.push({
          id: `stat:${name}:${dim}`,
          sheet: 'stat',
          name,
          dim,
          category: 'stat',
          group: 'stat',
          tag,
        })
      }
    }
  }

  // Ensure core stats (including critRate_/critDMG_) are always available for optimization & custom constraints
  for (const statKey of ['hp', 'atk', 'def', 'eleMas', 'enerRech_', 'critRate_', 'critDMG_']) {
    if (!out.some((f) => f.category === 'stat' && f.name === statKey)) {
      out.push({
        id: `stat:${statKey}:final`,
        sheet: 'stat',
        name: statKey,
        dim: 'final',
        category: 'stat',
        group: 'stat',
        tag: { et: 'own', sheet: 'agg', qt: 'final', q: statKey } as Tag,
      })
    }
  }

  const element = getGameNames().characters[charKey]?.element
  for (const variant of ['lunarcharged', 'lunarcrystallize'] as const) {
    if (!(variant === 'lunarcharged' ? ['hydro','electro'] : ['hydro','geo']).includes(element ?? '')) continue
    out.push({ id:`reaction:${variant}:dmg`, sheet:'reaction',name:variant,dim:'dmg',category:'character',group:'passive',
      element:variant === 'lunarcharged' ? 'electro' : 'geo',
      tag:{et:'own',sheet:'custom',qt:'misc',q:variant,name:variant} as Tag })
  }

  const funTargets: Array<{ name: string }> = [
    { name: 'cv_total' },
    { name: 'cv_art' },
    { name: 'crit_mult' },
    { name: 'rv_total' },
    { name: 'flat_troll' },
  ]
  for (const ft of funTargets) {
    out.push({
      id: `fun:${ft.name}:val`,
      sheet: 'fun',
      name: ft.name,
      dim: 'val',
      category: 'fun',
      group: 'fun',
      tag: { et: 'own', sheet: 'custom', qt: 'misc', q: ft.name, name: ft.name } as Tag,
    })
  }

  return out.map(f => ({ ...f, specialReaction: f.dim !== 'dmg' ? null : f.sheet === 'reaction'
    ? { variant: f.name as 'lunarcharged' | 'lunarcrystallize', resist: f.name === 'lunarcharged' ? 'electro' as const : 'geo' as const, reactionMult: f.name === 'lunarcharged' ? 3 : 1.6 }
    : getFormulaSpecialReactionMeta(f.sheet, f.name) }))
}

export interface SheetConditionalDef {
  sheet: string
  name: string
  type: 'bool' | 'num' | 'list'
  min?: number
  max?: number
  intOnly?: boolean
  list?: string[]
}

/**
 * Lists all real Pando conditional buff definitions for the specified sheets
 * (characters, weapons, artifact sets, and global resonance/combat conditions).
 */
export function listSheetConditionals(sheets: readonly string[]): SheetConditionalDef[] {
  const out: SheetConditionalDef[] = []
  const condMap = conditionals as unknown as Record<
    string,
    Record<
      string,
      {
        sheet: string
        name: string
        type: 'bool' | 'num' | 'list'
        min?: number
        max?: number
        int_only?: boolean
        list?: readonly string[]
      }
    >
  >
  const seen = new Set<string>()
  for (const sheet of sheets) {
    if (!sheet || seen.has(sheet)) continue
    seen.add(sheet)
    const entries = condMap[sheet]
    if (!entries) continue
    for (const [name, def] of Object.entries(entries)) {
      out.push({
        sheet,
        name,
        type: def.type,
        min: def.min,
        max: def.max,
        intOnly: def.int_only,
        list: def.list ? [...def.list] : undefined,
      })
    }
  }
  return out
}

export interface ConditionalInput {
  /** Member index providing this buff ('0' = main char, '1'..'3' = teammates, 'all' = global/resonance) */
  src: '0' | '1' | '2' | '3' | 'all'
  /** Target member receiving this buff (null = source-scoped team buff) */
  dst?: '0' | '1' | '2' | '3' | 'all' | null
  sheet: string
  name: string
  value: number | string
}

export interface MultiOptFrame {
  id: string
  label?: string
  tag: Tag
  multiplier: number
  reaction?: ReactionMode
}

export interface CustomBonusBuffs {
  // Basic Stats
  hp?: number
  hp_?: number
  atk?: number
  atk_?: number
  def?: number
  def_?: number
  eleMas?: number
  enerRech_?: number
  critRate_?: number
  critDMG_?: number
  heal_?: number
  // Elemental & Talent DMG Bonuses
  dmg_?: number
  pyro_dmg_?: number
  hydro_dmg_?: number
  electro_dmg_?: number
  cryo_dmg_?: number
  anemo_dmg_?: number
  geo_dmg_?: number
  dendro_dmg_?: number
  physical_dmg_?: number
  normal_dmg_?: number
  charged_dmg_?: number
  plunging_dmg_?: number
  skill_dmg_?: number
  burst_dmg_?: number
  // Enemy Debuffs
  enemyResRed_?: number
  pyro_enemyResRed_?: number
  hydro_enemyResRed_?: number
  electro_enemyResRed_?: number
  cryo_enemyResRed_?: number
  anemo_enemyResRed_?: number
  geo_enemyResRed_?: number
  dendro_enemyResRed_?: number
  physical_enemyResRed_?: number
  enemyDefRed_?: number
  enemyDefIgn_?: number
  // Reaction DMG & CRIT Bonuses
  vaporize_dmg_?: number
  aggravate_dmg_?: number
  spread_dmg_?: number
  melt_dmg_?: number
  overloaded_dmg_?: number
  electroCharged_dmg_?: number
  lunarCharged_dmg_?: number
  superconduct_dmg_?: number
  swirl_dmg_?: number
  burning_dmg_?: number
  bloom_dmg_?: number
  burgeon_dmg_?: number
  hyperbloom_dmg_?: number
  lunarBloom_dmg_?: number
  lunarCrystallize_dmg_?: number
  lunarCharged_critRate_?: number
  lunarCharged_critDMG_?: number
  bloom_critRate_?: number
  bloom_critDMG_?: number
  burgeon_critRate_?: number
  burgeon_critDMG_?: number
  hyperbloom_critRate_?: number
  hyperbloom_critDMG_?: number
  lunarBloom_critRate_?: number
  lunarBloom_critDMG_?: number
  lunarCrystallize_critRate_?: number
  lunarCrystallize_critDMG_?: number
  // Stellar DMG% & CRIT Bonuses
  stellarConduct_dmg_?: number
  stellarSwirl_dmg_?: number
  stellarConduct_critRate_?: number
  stellarConduct_critDMG_?: number
  stellarSwirl_critRate_?: number
  stellarSwirl_critDMG_?: number
  // Independent Lunar & Stellar Base DMG Bonus (基础区) & Elevation (擢升)
  lunarCharged_baseDmg_?: number
  lunarBloom_baseDmg_?: number
  lunarCrystallize_baseDmg_?: number
  stellarConduct_baseDmg_?: number
  stellarSwirl_baseDmg_?: number
  lunarCharged_specialDmg_?: number
  lunarBloom_specialDmg_?: number
  lunarCrystallize_specialDmg_?: number
  stellarConduct_specialDmg_?: number
  stellarSwirl_specialDmg_?: number
}

export interface TeammateStatOverrides {
  /** Override teammate Base ATK directly (affects Bennett Q, Sara E) */
  baseAtk?: number
  /** Override teammate final HP (affects Furina, Nilou, Chevreuse) */
  hp?: number
  /** Override teammate final ATK (affects Shenhe, Xianyun, Iansan) */
  atk?: number
  /** Override teammate final DEF (affects Chiori, Gorou, Xilonen) */
  def?: number
  /** Override teammate final EM (affects Kazuha, Sucrose, Nahida) */
  eleMas?: number
  /** Override teammate final ER in display percent (e.g. 220 = 220%) */
  enerRech_?: number
}

export interface TeammateInput {
  character: ICharacter
  weapon: IWeapon
  /** Optional shortcut 4-piece support artifact set (e.g. NoblesseOblige, ViridescentVenerer) */
  set4?: ArtifactSetKey | ''
  artifacts?: ICachedArtifact[]
  /** Optional inline stat overrides calibrated cleanly on top of DB/default stats */
  statOverrides?: TeammateStatOverrides
}

export interface EnemyConfig {
  level?: number
  /** Base elemental & physical resistance as decimal (e.g. 0.1 = 10%) */
  resistance?: number
  /** Enemy DEF reduction as decimal (e.g. 0.23 = 23% from Lisa/Klee C2/Nahida C2) */
  defRed_?: number
  /** Enemy DEF ignore as decimal (e.g. 0.6 = 60% from Raiden C2) */
  defIgn_?: number
}

export interface EvaluatedStats {
  hp: number
  atk: number
  def: number
  eleMas: number
  enerRech_: number
  critRate_: number
  uncappedCritRate_?: number
  critDMG_: number
  heal_: number
  pyro_dmg_: number
  hydro_dmg_: number
  electro_dmg_: number
  cryo_dmg_: number
  anemo_dmg_: number
  geo_dmg_: number
  dendro_dmg_: number
  physical_dmg_: number
  all_dmg_?: number
}

export interface BuildEvaluationResult {
  targetValue: number
  stats: EvaluatedStats
}

export interface ConditionalProbe {
  key: string
  src: '0' | '1' | '2' | '3' | 'all'
  dst?: '0' | '1' | '2' | '3' | 'all' | null
  sheet: string
  name: string
  /** Value to test when probing an currently-OFF conditional (e.g. 1 for bool/list, max for num) */
  previewValue: number | string
}

type BuffMove = 'normal' | 'charged' | 'plunging' | 'skill' | 'burst'

export type BuffDeltaStatKey =
  | `${'vaporize'|'melt'|'aggravate'|'spread'|'overloaded'|'electrocharged'|'superconduct'|'shattered'|'burning'|'bloom'|'burgeon'|'hyperbloom'}_dmg_`
  | `swirl_${'pyro'|'hydro'|'electro'|'cryo'}_dmg_`
  | `${ElementKey | 'physical'}_${'critRate_' | 'critDMG_' | 'dmgInc'}`
  | `${ElementKey | 'physical' | 'elemental'}_${BuffMove}_${'dmg_' | 'critRate_' | 'critDMG_' | 'dmgInc'}`
  | `${BuffMove}_dmgInc`
  | 'atkSPD_' | 'moveSPD_' | 'shield_' | 'incHeal_'
  | `${'lunarcharged' | 'lunarbloom' | 'lunarcrystallize' | 'stellarconduct' | 'stellarswirl'}_critRate_`
  | keyof EvaluatedStats
  | 'hp_'
  | 'atk_'
  | 'def_'
  | 'pyro_enemyRes_'
  | 'hydro_enemyRes_'
  | 'electro_enemyRes_'
  | 'cryo_enemyRes_'
  | 'anemo_enemyRes_'
  | 'geo_enemyRes_'
  | 'dendro_enemyRes_'
  | 'physical_enemyRes_'
  | 'lunarcharged_dmg_'
  | 'lunarbloom_dmg_'
  | 'lunarcrystallize_dmg_'
  | 'stellarconduct_dmg_'
  | 'stellarswirl_dmg_'
  | 'lunarcharged_critDMG_'
  | 'lunarbloom_critDMG_'
  | 'lunarcrystallize_critDMG_'
  | 'stellarconduct_critDMG_'
  | 'stellarswirl_critDMG_'
  | 'lunarcharged_dmgInc'
  | 'lunarbloom_dmgInc'
  | 'lunarcrystallize_dmgInc'
  | 'stellarconduct_dmgInc'
  | 'stellarswirl_dmgInc'
  | 'normal_dmg_'
  | 'charged_dmg_'
  | 'plunging_dmg_'
  | 'skill_dmg_'
  | 'burst_dmg_'
  | 'normal_critRate_'
  | 'charged_critRate_'
  | 'plunging_critRate_'
  | 'skill_critRate_'
  | 'burst_critRate_'
  | 'normal_critDMG_'
  | 'charged_critDMG_'
  | 'plunging_critDMG_'
  | 'skill_critDMG_'
  | 'burst_critDMG_'
  | 'enemyDefRed_'
  | 'enemyDefIgn_'

export interface BuffStatDelta {
  stat: BuffDeltaStatKey
  delta: number
}

export interface BuffImpactPreview {
  key: string
  active: boolean
  targetDelta: number
  targetDeltaPct: number
  statDeltas: BuffStatDelta[]
}

export interface SubstatPriorityItem {
  stat: SubstatKey
  /** Average 5★ roll value in display units (e.g. 3.306 for critRate_, 19.815 for eleMas) */
  rollValue: number
  targetDelta: number
  targetDeltaPct: number
}

export interface LiveTeammateStats {
  member: '1' | '2' | '3'
  charKey: CharacterKey
  baseAtk: number
  hp: number
  atk: number
  def: number
  eleMas: number
  enerRech_: number
  effectiveTalents: { auto: number; skill: number; burst: number }
}

export interface MultiOptFrameBreakdown {
  id: string
  label: string
  multiplier: number
  reaction: ReactionMode
  singleHit: number
  totalHit: number
  sharePercent: number
}

export interface LiveTeamSnapshotRequest {
  /** Scheduling only: a primary panel refresh may also include changed Buff probes. */
  evaluationLane?: 'base' | 'preview'
  character: ICharacter
  weapon: IWeapon
  artifacts: readonly ICachedArtifact[]
  targetTag: Tag
  reaction?: ReactionMode
  frames?: readonly MultiOptFrame[]
  activeMember?: '0' | '1' | '2' | '3'
  teammates?: readonly TeammateInput[]
  conditionals?: readonly ConditionalInput[]
  probeConditionals?: readonly ConditionalProbe[]
  customBuffs?: CustomBonusBuffs
  enemy?: EnemyConfig
  critMode?: 'avg' | 'crit' | 'nonCrit'
  includeSubstatPriority?: boolean
}

export interface LiveTeamSnapshotResponse {
  stats: EvaluatedStats
  targetValue: number
  targetAvg: number
  targetCrit: number
  targetNonCrit: number
  frameBreakdown: MultiOptFrameBreakdown[]
  teammateStats: LiveTeammateStats[]
  buffImpacts: Record<string, BuffImpactPreview>
  activeInfusion?: ElementKey | 'physical'
  effectiveTalents?: { auto: number; skill: number; burst: number }
  substatPriority?: SubstatPriorityItem[]
}

export interface EvaluatedFormulaItem {
  specialReaction?: SpecialReactionSkillSpec | null
  id: string
  sheet: string
  name: string
  dim: string
  group: FormulaGroup
  element?: string
  avg: number
  crit: number
  nonCrit: number
  value: number
  isSpecialReaction?: boolean
}

export interface EvaluatedReactionItem {
  key: string
  labelChs: string
  labelEn: string
  element: string
  value: number
  canCrit?: boolean
}

export interface ReceivedTeamBuffItem {
  stat: keyof EvaluatedStats
  delta: number
}

export interface FullDamageSheetRequest {
  character: ICharacter
  weapon: IWeapon
  artifacts: readonly ICachedArtifact[]
  targetTag: Tag
  reaction?: ReactionMode
  frames?: readonly MultiOptFrame[]
  activeMember?: '0' | '1' | '2' | '3'
  teammates?: readonly TeammateInput[]
  conditionals?: readonly ConditionalInput[]
  customBuffs?: CustomBonusBuffs
  enemy?: EnemyConfig
  critMode?: 'avg' | 'crit' | 'nonCrit'
}

export interface FullDamageSheetResponse {
  stats: EvaluatedStats
  receivedTeamBuffs: ReceivedTeamBuffItem[]
  moonsignBonus: {
    moonsignCount: number
    lunarBaseDmg_: number
    lunarSpecialDmg_: number
    lunarChargedDmg_: number
  }
  reactions: EvaluatedReactionItem[]
  formulas: EvaluatedFormulaItem[]
  targetValue: number
  targetAvg: number
  targetCrit: number
  targetNonCrit: number
  frameBreakdown: MultiOptFrameBreakdown[]
  activeInfusion?: ElementKey | 'physical'
}

// Private marker: comparison-only set counters must never provide artifact stats.
const SET_ONLY_ARTIFACT = Symbol('set-only comparison artifact')
type SetOnlyArtifact = ICachedArtifact & { [SET_ONLY_ARTIFACT]?: true }
function cachedArtifactsToFormulaData(
  artifacts: readonly ICachedArtifact[],
  shortcutSet4?: ArtifactSetKey | ''
) {
  if (artifacts.length > 0) {
    const mapped = artifacts.map((art) => ({
      set: art.setKey,
      stats: (art as SetOnlyArtifact)[SET_ONLY_ARTIFACT] ? [] : [
        {
          key: art.mainStatKey,
          value: getMainStatValue(art.mainStatKey, art.rarity, art.level),
        },
        ...art.substats
          .filter((s): s is typeof s & { key: SubstatKey } => Boolean(s.key))
          .map((s) => ({
            key: s.key,
            value: toDecimal(s.accurateValue || s.value, s.key),
          })),
      ],
    }))
    // If user explicitly picked a shortcut support 4pc set different from DB artifacts, ensure 4pc activates
    if (shortcutSet4) {
      const existingCount = mapped.filter((m) => m.set === shortcutSet4).length
      if (existingCount < 4) {
        return [
          ...mapped.map((m) => ({ set: shortcutSet4, stats: m.stats })),
          ...Array.from({ length: Math.max(0, 4 - mapped.length) }, () => ({
            set: shortcutSet4,
            stats: [] as Array<{ key: MainStatKey | SubstatKey; value: number }>,
          })),
        ]
      }
    }
    return mapped
  }
  if (shortcutSet4) {
    return [0, 1, 2, 3].map(() => ({ set: shortcutSet4, stats: [] }))
  }
  return []
}

function buildCustomBuffEntries(buffs?: CustomBonusBuffs): TagMapNodeEntries {
  if (!buffs) return []
  const entries: TagMapNodeEntries = []
  const addPremod = (node: { add: (v: number) => TagMapNodeEntries[number] }, val: number | undefined, isPct = true) => {
    if (val) entries.push(...withMember('0', node.add(isPct ? val / 100 : val)))
  }

  // Basic stats
  addPremod(ownBuff.premod.hp, buffs.hp, false)
  addPremod(ownBuff.premod.hp_, buffs.hp_)
  addPremod(ownBuff.premod.atk, buffs.atk, false)
  addPremod(ownBuff.premod.atk_, buffs.atk_)
  addPremod(ownBuff.premod.def, buffs.def, false)
  addPremod(ownBuff.premod.def_, buffs.def_)
  addPremod(ownBuff.premod.eleMas, buffs.eleMas, false)
  addPremod(ownBuff.premod.enerRech_, buffs.enerRech_)
  addPremod(ownBuff.premod.critRate_, buffs.critRate_)
  addPremod(ownBuff.premod.critDMG_, buffs.critDMG_)
  addPremod(ownBuff.premod.heal_, buffs.heal_)

  // Elemental & Talent DMG bonuses
  addPremod(ownBuff.premod.dmg_, buffs.dmg_)
  addPremod(ownBuff.premod.dmg_.pyro, buffs.pyro_dmg_)
  addPremod(ownBuff.premod.dmg_.hydro, buffs.hydro_dmg_)
  addPremod(ownBuff.premod.dmg_.electro, buffs.electro_dmg_)
  addPremod(ownBuff.premod.dmg_.cryo, buffs.cryo_dmg_)
  addPremod(ownBuff.premod.dmg_.anemo, buffs.anemo_dmg_)
  addPremod(ownBuff.premod.dmg_.geo, buffs.geo_dmg_)
  addPremod(ownBuff.premod.dmg_.dendro, buffs.dendro_dmg_)
  addPremod(ownBuff.premod.dmg_.physical, buffs.physical_dmg_)
  addPremod(ownBuff.premod.dmg_.normal, buffs.normal_dmg_)
  addPremod(ownBuff.premod.dmg_.charged, buffs.charged_dmg_)
  addPremod(ownBuff.premod.dmg_.plunging, buffs.plunging_dmg_)
  addPremod(ownBuff.premod.dmg_.skill, buffs.skill_dmg_)
  addPremod(ownBuff.premod.dmg_.burst, buffs.burst_dmg_)

  // Enemy debuffs
  if (buffs.enemyResRed_) entries.push(enemyDebuff.common.preRes.add(-(buffs.enemyResRed_ / 100)))
  if (buffs.pyro_enemyResRed_) entries.push(enemyDebuff.common.preRes.pyro.add(-(buffs.pyro_enemyResRed_ / 100)))
  if (buffs.hydro_enemyResRed_) entries.push(enemyDebuff.common.preRes.hydro.add(-(buffs.hydro_enemyResRed_ / 100)))
  if (buffs.electro_enemyResRed_) entries.push(enemyDebuff.common.preRes.electro.add(-(buffs.electro_enemyResRed_ / 100)))
  if (buffs.cryo_enemyResRed_) entries.push(enemyDebuff.common.preRes.cryo.add(-(buffs.cryo_enemyResRed_ / 100)))
  if (buffs.anemo_enemyResRed_) entries.push(enemyDebuff.common.preRes.anemo.add(-(buffs.anemo_enemyResRed_ / 100)))
  if (buffs.geo_enemyResRed_) entries.push(enemyDebuff.common.preRes.geo.add(-(buffs.geo_enemyResRed_ / 100)))
  if (buffs.dendro_enemyResRed_) entries.push(enemyDebuff.common.preRes.dendro.add(-(buffs.dendro_enemyResRed_ / 100)))
  if (buffs.physical_enemyResRed_) entries.push(enemyDebuff.common.preRes.physical.add(-(buffs.physical_enemyResRed_ / 100)))
  if (buffs.enemyDefRed_) entries.push(enemyDebuff.common.defRed_.add(buffs.enemyDefRed_ / 100))
  if (buffs.enemyDefIgn_) entries.push(enemyDebuff.common.defIgn.add(buffs.enemyDefIgn_ / 100))

  // Reaction DMG bonuses & CRIT bonuses
  addPremod(ownBuff.reaction.bonus.vaporize, buffs.vaporize_dmg_)
  addPremod(ownBuff.reaction.bonus.melt, buffs.melt_dmg_)
  addPremod(ownBuff.reaction.bonus.aggravate, buffs.aggravate_dmg_)
  addPremod(ownBuff.reaction.bonus.spread, buffs.spread_dmg_)
  addPremod(ownBuff.reaction.bonus.overloaded, buffs.overloaded_dmg_)
  addPremod(ownBuff.reaction.bonus.electrocharged, buffs.electroCharged_dmg_)
  addPremod(ownBuff.premod.dmg_.lunarcharged, buffs.lunarCharged_dmg_)
  addPremod(ownBuff.reaction.bonus.superconduct, buffs.superconduct_dmg_)
  addPremod(ownBuff.reaction.bonus.swirl, buffs.swirl_dmg_)
  addPremod(ownBuff.reaction.bonus.burning, buffs.burning_dmg_)
  addPremod(ownBuff.reaction.bonus.bloom, buffs.bloom_dmg_)
  addPremod(ownBuff.reaction.bonus.burgeon, buffs.burgeon_dmg_)
  addPremod(ownBuff.reaction.bonus.hyperbloom, buffs.hyperbloom_dmg_)
  addPremod(ownBuff.premod.dmg_.lunarbloom, buffs.lunarBloom_dmg_)
  addPremod(ownBuff.premod.dmg_.lunarcrystallize, buffs.lunarCrystallize_dmg_)
  addPremod(ownBuff.premod.dmg_.stellarconduct, buffs.stellarConduct_dmg_)
  addPremod(ownBuff.premod.dmg_.stellarswirl, buffs.stellarSwirl_dmg_)

  addPremod(ownBuff.premod.critRate_.lunarcharged, buffs.lunarCharged_critRate_)
  addPremod(ownBuff.premod.critDMG_.lunarcharged, buffs.lunarCharged_critDMG_)
  addPremod(ownBuff.trans.critRate_.bloom, buffs.bloom_critRate_)
  addPremod(ownBuff.trans.critDMG_.bloom, buffs.bloom_critDMG_)
  addPremod(ownBuff.trans.critRate_.burgeon, buffs.burgeon_critRate_)
  addPremod(ownBuff.trans.critDMG_.burgeon, buffs.burgeon_critDMG_)
  addPremod(ownBuff.trans.critRate_.hyperbloom, buffs.hyperbloom_critRate_)
  addPremod(ownBuff.trans.critDMG_.hyperbloom, buffs.hyperbloom_critDMG_)
  addPremod(ownBuff.premod.critRate_.lunarbloom, buffs.lunarBloom_critRate_)
  addPremod(ownBuff.premod.critDMG_.lunarbloom, buffs.lunarBloom_critDMG_)
  addPremod(ownBuff.premod.critRate_.lunarcrystallize, buffs.lunarCrystallize_critRate_)
  addPremod(ownBuff.premod.critDMG_.lunarcrystallize, buffs.lunarCrystallize_critDMG_)
  addPremod(ownBuff.premod.critRate_.stellarconduct, buffs.stellarConduct_critRate_)
  addPremod(ownBuff.premod.critDMG_.stellarconduct, buffs.stellarConduct_critDMG_)
  addPremod(ownBuff.premod.critRate_.stellarswirl, buffs.stellarSwirl_critRate_)
  addPremod(ownBuff.premod.critDMG_.stellarswirl, buffs.stellarSwirl_critDMG_)

  return entries
}

function resolveConditionalNumericValue(sheet: string, name: string, value: number | string): number {
  if (sheet === 'Alhaitham' && name === 'mirrorsConsumed') {
    if (value === 'zero') return 1
    if (value === '' || value === 0 || value === '0') return 0
    const count = Number(value)
    return Number.isInteger(count) && count >= 1 && count <= 3 ? count + 1 : 0
  }
  if (typeof value === 'number') return value
  const condMap = conditionals as unknown as Record<
    string,
    Record<string, { type: string; list?: readonly string[] }>
  >
  if (value === '' || value === '0' || value === 'none') return 0
  const def = getCondCatalog()[sheet]?.[name] ?? condMap[sheet]?.[name]
  if (def?.type === 'list' && def.list) {
    const idx = def.list.indexOf(value)
    return idx >= 0 ? idx + 1 : 0
  }
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

const TRAVELER_RESONANCE_COND_NAMES = new Set([
  'traveleranemo',
  'travelergeo',
  'travelerelectro',
  'travelerdendro',
  'travelerhydro',
  'travelerpyro',
  'travelercryo',
])
const TRAVELER_SHEET_RE = /^Traveler(?:Anemo|Geo|Electro|Dendro|Hydro|Pyro|Cryo)$/

function buildConditionalEntries(condInputs?: readonly ConditionalInput[]): TagMapNodeEntries {
  if (!condInputs || condInputs.length === 0) return []
  const out: TagMapNodeEntries = []
  for (const c of condInputs) {
    // Non-Moonsign ascendant gleam toggle is evaluated directly by LunarStellarOverlay
    if (c.sheet === 'moonsign' || c.name.startsWith('scrollChoice_') || c.name.startsWith('scrollNS_') || (c.sheet==='GildedDreams'&&c.name.startsWith('override'))) continue
    const numVal = resolveConditionalNumericValue(c.sheet, c.name, c.value)
    if (!numVal) continue
    const src: '0' | '1' | '2' | '3' | null =
      c.src === 'all' ? null : (c.src as '0' | '1' | '2' | '3')
    if (c.sheet === 'reso' || c.sheet === 'static' || c.sheet === 'common') {
      const sheetName = c.sheet === 'common' ? 'static' : c.sheet
      out.push(conditionalEntries(sheetName as never, null as never, null)(c.name, numVal))
      out.push(conditionalEntries(sheetName as never, '0', null)(c.name, numVal))
      out.push(conditionalEntries(sheetName as never, '0', '0')(c.name, numVal))
    } else {
      // Honor dst when provided (per-target conditionals). Most sheets use dst:null.
      const dst =
        c.dst === undefined || c.dst === null || c.dst === 'all'
          ? null
          : (c.dst as '0' | '1' | '2' | '3')
      // Traveler element resonances are registered on Pando sheet 'Traveler' while exposed on each Traveler{Ele} sheet.
      const targetSheet =
        TRAVELER_SHEET_RE.test(c.sheet) && TRAVELER_RESONANCE_COND_NAMES.has(c.name)
          ? 'Traveler'
          : c.sheet
      out.push(conditionalEntries(targetSheet as never, src as never, dst as never)(c.name, numVal))
      if (c.sheet === 'KeyOfKhajNisut' && dst === null) {
        out.push(conditionalEntries(c.sheet as never, src as never, '0')(c.name, numVal))
      }
    }
  }
  return out
}

function buildReactionEntries(reaction?: ReactionMode): TagMapNodeEntries {
  // Always populate BOTH amp & cata unique channels (matching GO's CharCalcProvider.tsx),
  // otherwise Electro/Dendro/Pyro/Hydro/Cryo formulas crash on empty unique reads when reaction='none'.
  const amp = reaction === 'vaporize' || reaction === 'melt' ? reaction : ''
  const cata = reaction === 'aggravate' || reaction === 'spread' ? reaction : ''
  return [enemyDebuff.reaction.amp.add(amp), enemyDebuff.reaction.cata.add(cata)]
}

function readActiveInfusion(calc: Calculator): ElementKey | 'physical' | undefined {
  const ele = calc.compute(own.reaction.infusion).val
  if (typeof ele === 'string' && ele && ele !== 'physical') {
    return ele as ElementKey
  }
  return undefined
}

function isOverlayCondTruthy(val: number | string | undefined, expectedStr?: string): boolean {
  if (val === undefined || val === null || val === '' || val === 0 || val === '0') return false
  if (expectedStr !== undefined) return val === expectedStr || val === 1 || val === 'on'
  return typeof val === 'number' ? val > 0 : Boolean(val)
}

function buildTeamInfusionOverlayEntries(params: {
  charKey: string
  constellation: number
  activeMember: '0' | '1' | '2' | '3'
  teammates: readonly TeammateInput[]
  conditionals?: readonly ConditionalInput[]
}): TagMapNodeEntries {
  if (params.activeMember !== '0' || !params.conditionals?.length) return []
  const weaponType = getGameNames().characters[params.charKey]?.weaponType
  if (!weaponType || !MELEE_WEAPON_TYPES.has(weaponType)) return []

  const out: TagMapNodeEntries = []
  const selfConds = params.conditionals.filter(c => c.src === '0' && c.sheet === params.charKey)
  const selfOn = (name: string, value?: string) => isOverlayCondTruthy(selfConds.find(c => c.name === name)?.value, value)
  const selfIndex =
    params.charKey === 'Diluc' && selfOn('Burst') ? 2 :
    params.charKey === 'Keqing' && selfOn('afterRecast', 'afterRecast') ? 4 :
    params.charKey === 'Dori' && params.constellation >= 6 && selfOn('c6AfterSkill') ? 4 :
    params.charKey === 'KamisatoAyaka' && selfOn('afterSprint', 'afterSprint') ? 3 :
    params.charKey === 'Bennett' && params.constellation >= 6 && selfOn('activeInArea', 'activeInArea') ? 9 :
    params.charKey === 'Chongyun' && selfOn('skill', 'activeInArea') ? 10 : 0
  if (selfIndex) out.push(...withMember('0', ownBuff.reaction.infusionIndex.add(selfIndex)))
  params.teammates.forEach((mate, idx) => {
    const src = String(idx + 1)
    const mateConds = params.conditionals!.filter((c) => c.src === src)
    const findVal = (sheet: string, name: string) =>
      mateConds.find((c) => c.sheet === sheet && c.name === name)?.value

    if (
      mate.character.key === 'Bennett' &&
      mate.character.constellation >= 6 &&
      isOverlayCondTruthy(findVal('Bennett', 'activeInArea'), 'activeInArea')
    ) {
      // infusionPrio.team.pyro = 9 (loses to nonOverridable self-infusions 14..20)
      out.push(...withMember('0', ownBuff.reaction.infusionIndex.add(9)))
    }
    if (
      mate.character.key === 'Chongyun' &&
      isOverlayCondTruthy(findVal('Chongyun', 'skill'), 'activeInArea')
    ) {
      // infusionPrio.team.cryo = 10
      out.push(...withMember('0', ownBuff.reaction.infusionIndex.add(10)))
    }
    if (
      mate.character.key === 'Somnia' &&
      isOverlayCondTruthy(findVal('Somnia', 'cycloneActive')) &&
      isOverlayCondTruthy(findVal('Somnia', 'multiplication'))
    ) {
      // infusionPrio.team.electro = 11
      out.push(...withMember('0', ownBuff.reaction.infusionIndex.add(11)))
    }
  })
  return out
}

const MILLENNIAL_ATK_WEAPONS: Record<string, string> = {
  ElegyForTheEnd: 'ThePartingRefrain',
  FreedomSworn: 'MillennialMovement',
  SongOfBrokenPines: 'RebelsBannerHymn',
}
const MILLENNIAL_ATK_BY_REF = [0, 0.2, 0.25, 0.3, 0.35, 0.4]
const LEAF_CON_EM_WEAPONS = new Set(['ForestRegalia', 'SapwoodBlade'])
const LEAF_CON_EM_BY_REF = [0, 60, 75, 90, 105, 120]

/**
 * One strongest active contribution per non-stacking group. Native stackIn
 * channels are suppressed centrally: mixed refinements must not select the
 * wrong source or depend on weapon/source registration order.
 */
function buildSharedNonStackWeaponOverlayEntries(params: {
  mainWeapon: IWeapon
  teammates: readonly TeammateInput[]
  activeMember: '0' | '1' | '2' | '3'
  conditionals?: readonly ConditionalInput[]
}): TagMapNodeEntries {
  if (!params.conditionals?.length) return []
  const allMembers: Array<{ src: '0' | '1' | '2' | '3'; weapon: IWeapon }> = [
    { src: '0', weapon: params.mainWeapon },
    ...params.teammates.map((m, idx) => ({
      src: String(idx + 1) as '1' | '2' | '3',
      weapon: m.weapon,
    })),
  ]

  let maxMillennialAtk_ = 0
  let maxLeafConEm = 0
  let maxFreedomDmg = 0, maxElegyEm = 0, maxBreezeborneDmg = 0

  for (const { src, weapon } of allMembers) {
    const ref = Math.max(1, Math.min(5, Math.round(weapon.refinement || 1)))
    const on = (name: string) => isOverlayCondTruthy(params.conditionals!.find(c => c.src === src && c.sheet === weapon.key && c.name === name)?.value)
    if (weapon.key === 'FreedomSworn' && on('MillennialMovement')) maxFreedomDmg = Math.max(maxFreedomDmg, .16 + .04 * (ref - 1))
    if (weapon.key === 'ElegyForTheEnd' && on('ThePartingRefrain')) maxElegyEm = Math.max(maxElegyEm, 100 + 25 * (ref - 1))
    if (weapon.key === 'BreezeborneRefrain' && on('viper')) maxBreezeborneDmg = Math.max(maxBreezeborneDmg, .24 + .06 * (ref - 1))
    const millCondName = MILLENNIAL_ATK_WEAPONS[weapon.key]
    if (millCondName) {
      const cond = params.conditionals.find(
        (c) => c.src === src && c.sheet === weapon.key && c.name === millCondName
      )
      if (isOverlayCondTruthy(cond?.value)) {
        const val = MILLENNIAL_ATK_BY_REF[ref] ?? 0
        maxMillennialAtk_ = Math.max(maxMillennialAtk_, val)
      }
    }
    if (LEAF_CON_EM_WEAPONS.has(weapon.key)) {
      const cond = params.conditionals.find(
        (c) => c.src === src && c.sheet === weapon.key && c.name === 'passive'
      )
      if (isOverlayCondTruthy(cond?.value)) {
        const val = LEAF_CON_EM_BY_REF[ref] ?? 0
        maxLeafConEm = Math.max(maxLeafConEm, val)
      }
    }
  }

  const extraMillennialAtk_ = maxMillennialAtk_
  const extraLeafConEm = maxLeafConEm

  const out: TagMapNodeEntries = []
  for (const { src } of allMembers) {
    if (maxFreedomDmg) out.push(...withMember(src,
      ownBuff.premod.dmg_.normal.add(maxFreedomDmg), ownBuff.premod.dmg_.charged.add(maxFreedomDmg), ownBuff.premod.dmg_.plunging.add(maxFreedomDmg)))
    if (maxElegyEm) out.push(...withMember(src, ownBuff.premod.eleMas.add(maxElegyEm)))
    if (maxBreezeborneDmg) out.push(...withMember(src, ownBuff.premod.dmg_.stellarconduct.add(maxBreezeborneDmg), ownBuff.premod.dmg_.stellarswirl.add(maxBreezeborneDmg)))
  }
  if (extraMillennialAtk_ > 0) {
    for (const { src } of allMembers) {
      out.push(...withMember(src, ownBuff.premod.atk_.add(extraMillennialAtk_)))
    }
  }
  if (extraLeafConEm > 0) {
    out.push(...withMember(params.activeMember, ownBuff.premod.eleMas.add(extraLeafConEm)))
  }
  return out
}

/**
 * Compensates for upstream Pando `resonance.ts` inaccuracies:
 * - Geo Resonance: upstream writes +20% DMG (should be +15%) and omits -20% Geo RES shred.
 * - Dendro Resonance: upstream omits unconditional base +50 EM.
 */
/** Wire Lauma Pale Hymn flat bloom-family DMG Inc into transformative reaction rows. */
function buildLaumaPaleHymnReactionEntries(params: {
  character: ICharacter
  teammates: readonly TeammateInput[]
}): TagMapNodeEntries {
  const out: TagMapNodeEntries = []
  const members = [params.character, ...params.teammates.map((m) => m.character)]
  members.forEach((char, i) => {
    if (char.key !== 'Lauma') return
    const src = String(i) as '0' | '1' | '2' | '3'
    const readParam = (name: string) =>
      new Read({ et: 'own', sheet: 'Lauma', src, qt: 'formula', q: 'param', name }, undefined)
    const bloom = sum(readParam('burstPaleHymn_bloom_dmgInc'), readParam('c2PaleHymn_bloom_dmgInc'))
    const hyper = sum(readParam('burstPaleHymn_hyperbloom_dmgInc'), readParam('c2PaleHymn_hyperbloom_dmgInc'))
    const burgeon = sum(readParam('burstPaleHymn_burgeon_dmgInc'), readParam('c2PaleHymn_burgeon_dmgInc'))
    // Tag with listing name+trans so dynTag'd formula.base in transCrit only picks these up.
    out.push(
      teamBuff.formula.base.with('trans', 'bloom').with('name', 'bloom').add(bloom),
      teamBuff.formula.base.with('trans', 'hyperbloom').with('name', 'hyperbloom').add(hyper),
      teamBuff.formula.base.with('trans', 'burgeon').with('name', 'burgeon').add(burgeon),
    )
  })
  return out
}

function buildResonanceOverlayEntries(params: {
  activeMember?: '0' | '1' | '2' | '3'
  character: ICharacter
  teammates: readonly TeammateInput[]
  conditionals?: readonly ConditionalInput[]
}): TagMapNodeEntries {
  const names = getGameNames()
  const memberChars = [params.character, ...params.teammates.map((m) => m.character)]
  const totalByEle: Partial<Record<ElementKey, number>> = {}
  const nonBetaByEle: Partial<Record<ElementKey, number>> = {}
  for (const c of memberChars) {
    const ele = names.characters[c.key]?.element
    if (!ele) continue
    totalByEle[ele] = (totalByEle[ele] ?? 0) + 1
    if (!isBetaCharacterKey(c.key)) {
      nonBetaByEle[ele] = (nonBetaByEle[ele] ?? 0) + 1
    }
  }

  const hasCond = (sheets: readonly string[], name: string): boolean => {
    const found = params.conditionals?.find((c) => sheets.includes(c.sheet) && c.name === name)
    return isOverlayCondTruthy(found?.value)
  }

  const addAllMembers = (entries: TagMapNodeEntries, factory: () => TagMapNodeEntries) => {
    memberChars.forEach((_, idx) => {
      const src = String(idx) as '0' | '1' | '2' | '3'
      entries.push(...withMember(src, ...factory()))
    })
  }

  const out: TagMapNodeEntries = []
  const field = resolveStellarField(memberChars.map(c => ({ key: c.key, ascension: c.ascension })), params.conditionals)
  if (field.active) {
    out.push(...withMember(params.activeMember ?? '0',
      ownBuff.premod.dmg_.cryo.add(field.elementalBonus),
      ownBuff.premod.dmg_.electro.add(field.elementalBonus)))
  }

  // Elemental resonance requires a full 4-member party (in-game rule).
  if (memberChars.length < 4) return out

  // Pyro resonance (+25% ATK) missed by upstream resonance.ts when Beta Pyro character completes the pair
  if ((totalByEle.pyro ?? 0) >= 2 && (nonBetaByEle.pyro ?? 0) < 2) {
    addAllMembers(out, () => [ownBuff.premod.atk_.add(0.25)])
  }

  // Hydro resonance (+25% HP) missed by upstream resonance.ts when Beta Hydro character completes the pair
  if ((totalByEle.hydro ?? 0) >= 2 && (nonBetaByEle.hydro ?? 0) < 2) {
    addAllMembers(out, () => [ownBuff.premod.hp_.add(0.25)])
  }

  // Cryo resonance (+15% CRIT Rate vs Cryo/Frozen) missed by upstream resonance.ts when Beta Cryo character completes the pair
  if ((totalByEle.cryo ?? 0) >= 2 && (nonBetaByEle.cryo ?? 0) < 2) {
    if (hasCond(['static', 'common'], 'enemyFrozen')) {
      addAllMembers(out, () => [ownBuff.premod.critRate_.add(0.15)])
    }
  }

  // Geo resonance (+15% DMG, -20% Geo RES while shielded)
  if ((totalByEle.geo ?? 0) >= 2) {
    if (hasCond(['static', 'common'], 'hasShield')) {
      if ((nonBetaByEle.geo ?? 0) >= 2) {
        // Upstream already added +0.20 dmg_, adjust by -0.05 to exact +0.15
        addAllMembers(out, () => [ownBuff.premod.dmg_.add(-0.05)])
      } else {
        // Beta Geo character completes the pair: upstream added 0, add full +0.15
        addAllMembers(out, () => [ownBuff.premod.dmg_.add(0.15)])
      }
      out.push(enemyDebuff.common.preRes.geo.add(-0.2))
    }
  }

  // Dendro resonance (+50 base EM, +30 / +20 conditional EM)
  if ((totalByEle.dendro ?? 0) >= 2) {
    addAllMembers(out, () => [ownBuff.premod.eleMas.add(50)])
    if ((nonBetaByEle.dendro ?? 0) < 2) {
      if (hasCond(['reso'], 'nearbyDendro1')) {
        addAllMembers(out, () => [ownBuff.premod.eleMas.add(30)])
      }
      if (hasCond(['reso'], 'nearbyDendro2')) {
        addAllMembers(out, () => [ownBuff.premod.eleMas.add(20)])
      }
    }
  }
  return out
}

function hasAnyStatOverride(ov?: TeammateStatOverrides): boolean {
  if (!ov) return false
  return (
    (ov.baseAtk !== undefined && Number.isFinite(ov.baseAtk)) ||
    (ov.hp !== undefined && Number.isFinite(ov.hp)) ||
    (ov.atk !== undefined && Number.isFinite(ov.atk)) ||
    (ov.def !== undefined && Number.isFinite(ov.def)) ||
    (ov.eleMas !== undefined && Number.isFinite(ov.eleMas)) ||
    (ov.enerRech_ !== undefined && Number.isFinite(ov.enerRech_))
  )
}

function readMemberStat(calc: Calculator, member: '0' | '1' | '2' | '3', qt: 'base' | 'final', q: string): number {
  const val = calc.compute(
    new Read({ et: 'own', sheet: 'agg', src: member, qt, q: q as Tag['q'] }, undefined)
  ).val
  return typeof val === 'number' && Number.isFinite(val) ? val : 0
}

function buildTeammateOverrideEntries(
  teammates: readonly TeammateInput[],
  baseEntriesWithoutOverrides: TagMapNodeEntries
): TagMapNodeEntries {
  if (!teammates.some((m) => hasAnyStatOverride(m.statOverrides))) return []
  const preCalc = genshinCalculatorWithEntries(baseEntriesWithoutOverrides)
  const out: TagMapNodeEntries = []

  teammates.forEach((mate, idx) => {
    const ov = mate.statOverrides
    if (!hasAnyStatOverride(ov)) return
    const member = String(idx + 1) as '1' | '2' | '3'
    if (ov!.baseAtk !== undefined && Number.isFinite(ov!.baseAtk)) {
      const nat = readMemberStat(preCalc, member, 'base', 'atk')
      const delta = ov!.baseAtk - nat
      if (Math.abs(delta) > 0.01) out.push(...withMember(member, ownBuff.base.atk.add(delta)))
    }
    if (ov!.hp !== undefined && Number.isFinite(ov!.hp)) {
      const nat = readMemberStat(preCalc, member, 'final', 'hp')
      const delta = ov!.hp - nat
      if (Math.abs(delta) > 0.01) out.push(...withMember(member, ownBuff.premod.hp.add(delta)))
    }
    if (ov!.atk !== undefined && Number.isFinite(ov!.atk)) {
      const nat = readMemberStat(preCalc, member, 'final', 'atk')
      const delta = ov!.atk - nat
      if (Math.abs(delta) > 0.01) out.push(...withMember(member, ownBuff.premod.atk.add(delta)))
    }
    if (ov!.def !== undefined && Number.isFinite(ov!.def)) {
      const nat = readMemberStat(preCalc, member, 'final', 'def')
      const delta = ov!.def - nat
      if (Math.abs(delta) > 0.01) out.push(...withMember(member, ownBuff.premod.def.add(delta)))
    }
    if (ov!.eleMas !== undefined && Number.isFinite(ov!.eleMas)) {
      const nat = readMemberStat(preCalc, member, 'final', 'eleMas')
      const delta = ov!.eleMas - nat
      if (Math.abs(delta) > 0.01) out.push(...withMember(member, ownBuff.premod.eleMas.add(delta)))
    }
    if (ov!.enerRech_ !== undefined && Number.isFinite(ov!.enerRech_)) {
      // Pando final.enerRech_ is bonus-only (excluding base 100%); convert user's total ER% -> bonus delta
      const natTotal = 1 + readMemberStat(preCalc, member, 'final', 'enerRech_')
      const targetDec = ov!.enerRech_ / 100
      const delta = targetDec - natTotal
      if (Math.abs(delta) > 0.0005) out.push(...withMember(member, ownBuff.premod.enerRech_.add(delta)))
    }
  })

  return out
}

function betaCharData(data: ICharacter): TagMapNodeEntries {
  const { lvl, auto, skill, burst, ascension, constellation } = own.char
  const meta = getRegisteredBetaPack()?.gameNamesPatch.characters[data.key]
  if (!meta) throw new Error(`缺少 Beta 角色基础资料：${data.key}`)
  return [
    // Normal character sheets provide these identity reads via entriesForChar.
    // External characters must supply them too (e.g. Sucrose's target.char.ele).
    ownBuff.char.ele.add(meta.element),
    ownBuff.char.charKey.add(data.key),
    ownBuff.common.weaponType.add(meta.weaponType),
    lvl.add(data.level),
    auto.add(data.talent.auto),
    skill.add(data.talent.skill),
    burst.add(data.talent.burst),
    ascension.add(data.ascension),
    constellation.add(data.constellation),
  ]
}

function betaWeaponData(data: IWeapon): TagMapNodeEntries {
  const { lvl, ascension, refinement } = own.weapon
  return [
    lvl.add(data.level),
    ascension.add(data.ascension),
    refinement.add(data.refinement),
  ]
}

function buildBetaPandoSdk(overlayCtx: OverlayTeamContext): BetaPandoSdk {
  const buildStandardDmgNode = (p: BetaStandardDmgParams): NumNode => {
    const presetObj = p.preset ? { preset: p.preset } : {}
    const statNode = new Read(
      { et: 'own', sheet: 'agg', src: '0', qt: 'final', q: p.stat, ...presetObj },
      undefined
    )
    const scaledMult = p.multScale ? prod(p.mult, p.multScale) : constant(p.mult)
    const rawBase = prod(statNode, scaledMult)
    const emNode = new Read(
      { et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'eleMas', ...presetObj },
      undefined
    )
    const charLvlMulti = subscript(own.char.lvl, TRANS_LVL_MULTIS_EXACT)

    const charLvl100 = sum(own.char.lvl, 100)
    const enemyLvl100 = sum(enemy.common.lvl, 100)
    const defRed = min(0.9, sum(enemy.common.defRed_, new Read({et:'own',sheet:'agg',src:'0',qt:'common',q:'defRed_'},'sum')))
    const defIgn = min(1, sum(enemy.common.defIgn, new Read({et:'own',sheet:'agg',src:'0',qt:'common',q:'defIgn'},'sum')))
    const defMulti = sumfrac(
      charLvl100,
      prod(enemyLvl100, sum(1, prod(-1, defRed)), sum(1, prod(-1, defIgn)))
    )

    const cataRead = p.preset ? enemy.reaction.cata.with('preset', p.preset) : enemy.reaction.cata
    const ampRead = p.preset ? enemy.reaction.amp.with('preset', p.preset) : enemy.reaction.amp

    const buildForEle = (ele: ElementKey | 'physical'): NumNode => {
      let cataBonus: NumNode | null = null
      if (ele === 'electro') {
        const aggDmg_ = new Read(
          { et: 'own', sheet: 'agg', src: '0', qt: 'reaction', q: 'bonus', cata: 'aggravate', ...presetObj },
          undefined
        )
        const cataNode = prod(
          1.15,
          charLvlMulti,
          sum(1, prod(5, sumfrac(emNode, 1200)), aggDmg_)
        )
        cataBonus = lookup(
          cataRead,
          { aggravate: cataNode, spread: constant(0), '': constant(0) },
          constant(0)
        )
      } else if (ele === 'dendro') {
        const sprDmg_ = new Read(
          { et: 'own', sheet: 'agg', src: '0', qt: 'reaction', q: 'bonus', cata: 'spread', ...presetObj },
          undefined
        )
        const cataNode = prod(
          1.25,
          charLvlMulti,
          sum(1, prod(5, sumfrac(emNode, 1200)), sprDmg_)
        )
        cataBonus = lookup(
          cataRead,
          { spread: cataNode, aggravate: constant(0), '': constant(0) },
          constant(0)
        )
      }

      const baseDmg = sum(
        rawBase,
        ...(p.extraBaseDmg ? [p.extraBaseDmg] : []),
        ...(cataBonus ? [cataBonus] : [])
      )

      let ampMulti: NumNode = constant(1)
      if (ele === 'pyro' || ele === 'hydro' || ele === 'cryo') {
        const vapDmg_ = new Read(
          { et: 'own', sheet: 'agg', src: '0', qt: 'reaction', q: 'bonus', amp: 'vaporize', ...presetObj },
          undefined
        )
        const meltDmg_ = new Read(
          { et: 'own', sheet: 'agg', src: '0', qt: 'reaction', q: 'bonus', amp: 'melt', ...presetObj },
          undefined
        )
        const vapNode = prod(
          ele === 'hydro' ? 2.0 : 1.5,
          sum(1, prod(2.78, sumfrac(emNode, 1400)), vapDmg_)
        )
        const meltNode = prod(
          ele === 'pyro' ? 2.0 : 1.5,
          sum(1, prod(2.78, sumfrac(emNode, 1400)), meltDmg_)
        )
        ampMulti = lookup(
          ampRead,
          {
            vaporize: ele === 'cryo' ? constant(1) : vapNode,
            melt: ele === 'hydro' ? constant(1) : meltNode,
            '': constant(1),
          },
          constant(1)
        )
      }

      const dmg_ = new Read(
        { et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'dmg_', ele, move: p.move, ...presetObj },
        undefined
      )
      const dmgMulti = p.extraDmg_ ? sum(percent(1), dmg_, p.extraDmg_) : sum(percent(1), dmg_)

      const crRead = new Read(
        { et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'critRate_', ele, move: p.move, ...presetObj },
        undefined
      )
      const cappedCR = max(
        min(p.extraCritRate_ ? sum(crRead, p.extraCritRate_) : crRead, percent(1)),
        percent(0)
      )
      const cdRead = new Read(
        { et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'critDMG_', ele, move: p.move, ...presetObj },
        undefined
      )
      const totalCD = p.extraCritDMG_ ? sum(cdRead, p.extraCritDMG_) : cdRead
      const critMulti = lookup(own.common.critMode, {
        crit: sum(1, totalCD),
        nonCrit: constant(1),
        avg: sum(1, prod(cappedCR, totalCD)),
      })

      const resMulti = enemy.common.postRes.with('ele', ele)
      const result = prod(baseDmg, dmgMulti, critMulti, ampMulti, defMulti, resMulti)
      overlayCtx.explain?.push({ node: result, stages: [
        {label:'天赋基础伤害（含额外加伤）', node:baseDmg, operation:'base'},
        {label:'伤害加成', node:dmgMulti, operation:'multiply'},
        {label:'暴击收益', node:critMulti, operation:'multiply'},
        {label:'增幅反应', node:ampMulti, operation:'multiply'},
        {label:'敌人防御', node:defMulti, operation:'multiply'},
        {label:'敌人抗性', node:resMulti, operation:'multiply'},
      ] })
      return result
    }

    if (
      p.ele === 'physical' &&
      (p.move === 'normal' || p.move === 'charged' || p.move === 'plunging')
    ) {
      return lookup(
        own.reaction.infusion,
        {
          physical: buildForEle('physical'),
          pyro: buildForEle('pyro'),
          hydro: buildForEle('hydro'),
          electro: buildForEle('electro'),
          cryo: buildForEle('cryo'),
          anemo: buildForEle('anemo'),
          geo: buildForEle('geo'),
          dendro: buildForEle('dendro'),
        },
        buildForEle('physical')
      )
    }

    return buildForEle(p.ele)
  }

  return {
    sum,
    prod,
    min,
    max,
    constant,
    percent,
    cmpEq,
    cmpNE,
    cmpGE,
    cmpLE,
    cmpGT,
    cmpLT,
    lookup,
    sumfrac,
    subscript,
    Read,
    own,
    ownBuff,
    teamBuff,
    enemy,
    enemyDebuff,
    withMember,
    withPreset,
    buildStandardDmgNode,
    buildStellarDirectDmgNode: (p: BetaStellarDirectDmgParams) =>
      buildStellarDirectDmgForBeta(p, overlayCtx),
  }
}

function buildBetaMemberContexts(params: {
  character: ICharacter
  weapon?: IWeapon
  artifacts?: readonly ICachedArtifact[]
  teammates?: readonly TeammateInput[]
  activeMember?: '0' | '1' | '2' | '3'
  conditionals?: readonly ConditionalInput[]
}): BetaMemberContext[] {
  const activeMember = params.activeMember ?? '0'
  const fallbackWeapon: IWeapon = params.weapon ?? {
    key: 'DullBlade',
    level: 1,
    ascension: 0,
    refinement: 1,
    location: '',
    lock: false,
  }
  const rawList: Array<{
    src: '0' | '1' | '2' | '3'
    character: ICharacter
    weapon: IWeapon
    artifacts: readonly IArtifact[]
    set4?: ArtifactSetKey | ''
  }> = [
    {
      src: '0',
      character: params.character,
      weapon: fallbackWeapon,
      artifacts: params.artifacts ?? [],
    },
    ...(params.teammates ?? []).slice(0, 3).map((m, idx) => ({
      src: String(idx + 1) as '1' | '2' | '3',
      character: m.character,
      weapon: m.weapon,
      artifacts: m.artifacts ?? [],
      set4: m.set4,
    })),
  ]
  const allMembers = rawList.map((m) => {
    const setCounts: Record<string, number> = {}
    for (const a of m.artifacts) {
      setCounts[a.setKey] = (setCounts[a.setKey] ?? 0) + 1
    }
    if (m.set4 && (setCounts[m.set4] ?? 0) < 4) {
      setCounts[m.set4] = 4
    }
    return { src: m.src, character: m.character, weapon: m.weapon, setCounts }
  })
  return rawList.map((m) => ({
    src: m.src,
    character: m.character,
    weapon: m.weapon,
    artifacts: m.artifacts,
    isActive: activeMember === m.src,
    activeMember,
    conditionals: params.conditionals ?? [],
    allMembers,
  }))
}

function buildTravelerAnemoResonanceCorrection(params: {
  character: ICharacter
  teammates?: readonly TeammateInput[]
  conditionals?: readonly ConditionalInput[]
}): TagMapNodeEntries {
  // Upstream TravelerAnemo.ts hardcodes Anemo +10% CR under lockedPassive and omits the other 6 element resonances.
  // Align TravelerAnemo with the other 6 Travelers without modifying vendor/.
  const conds = params.conditionals ?? []
  const members = [params.character, ...(params.teammates ?? []).map((m) => m.character)]
  const out: TagMapNodeEntries = []
  members.forEach((character, i) => {
    if (character.key !== 'TravelerAnemo') return
    const src = String(i) as '0' | '1' | '2' | '3'
    const lockedOn = conditionalIsOn(
      conds.find((c) => c.src === src && c.sheet === 'TravelerAnemo' && c.name === 'lockedPassive')?.value
    )
    if (!lockedOn) return
    const resOn = (name: string) =>
      conditionalIsOn(
        conds.find(
          (c) => c.src === src && (c.sheet === 'TravelerAnemo' || c.sheet === 'Traveler') && c.name === name
        )?.value
      )
    const lp = allStats.char.skillParam.TravelerAnemoF?.lockedPassive
    const anemoVal = lp?.[0]?.[0] ?? 0.1
    const geoVal = lp?.[1]?.[0] ?? 0.2
    const electroVal = lp?.[2]?.[0] ?? 0.2
    const dendroVal = lp?.[3]?.[0] ?? 60
    const hydroVal = lp?.[4]?.[0] ?? 0.2
    const pyroVal = lp?.[5]?.[0] ?? 0.2
    const cryoVal = lp?.[6]?.[0] ?? 0.2
    if (!resOn('traveleranemo')) out.push(...withMember(src, ownBuff.premod.critRate_.add(-anemoVal)))
    if (resOn('travelergeo')) out.push(...withMember(src, ownBuff.premod.def_.add(geoVal)))
    if (resOn('travelerelectro')) out.push(...withMember(src, ownBuff.premod.enerRech_.add(electroVal)))
    if (resOn('travelerdendro')) out.push(...withMember(src, ownBuff.premod.eleMas.add(dendroVal)))
    if (resOn('travelerhydro')) out.push(...withMember(src, ownBuff.premod.hp_.add(hydroVal)))
    if (resOn('travelerpyro')) out.push(...withMember(src, ownBuff.premod.atk_.add(pyroVal)))
    if (resOn('travelercryo')) out.push(...withMember(src, ownBuff.premod.critDMG_.add(cryoVal)))
  })
  return out
}

function buildRevelationQualificationCorrection(params:{character:ICharacter;teammates?:readonly TeammateInput[];conditionals?:readonly ConditionalInput[]}):TagMapNodeEntries {
  // Bundled GO also writes Revelation to own.common.hexerei. Cancel only that
  // tally, retaining all character-local lockRevelation effects and listings.
  return [params.character,...(params.teammates??[]).map(m=>m.character)].flatMap((character,i)=>{
    const name=REVELATION_QUALIFICATION_CONDITIONS[character.key]
    if(!name||!REVELATION_HEXEREI_TALLY_CHARACTERS.has(character.key)||!conditionalIsOn(params.conditionals?.find(c=>c.src===String(i)&&c.sheet===character.key&&c.name===name)?.value))return []
    return withMember(String(i) as '0'|'1'|'2'|'3',ownBuff.common.hexerei.add(-1))
  })
}
/** Bundled GO currently sums Celestial Gift's 20% base and 40% upgraded own-element branches.
 * Cancel the superseded 20% branch symbolically, including during candidate set search.
 */
function buildCelestialGiftTierCorrection(params:{character:ICharacter;teammates?:readonly TeammateInput[];conditionals?:readonly ConditionalInput[]}):TagMapNodeEntries {
  const members=[params.character,...(params.teammates??[]).map(m=>m.character)]
  const conds=params.conditionals??[],names=getGameNames()
  const value=(src:string,sheet:string,name:string)=>conds.find(c=>c.src===src&&c.sheet===sheet&&c.name===name)?.value
  const status=getMagicTeamStatus(members.map((c,i)=>({charKey:c.key,qualificationValue:value(String(i),c.key,MAGIC_QUALIFICATION_CONDITIONS[c.key]??'')})))
  if(!status.active)return []
  const byElement=new Map<string,NumNode[]>()
  members.forEach((c,i)=>{
    if(!status.qualified.includes(c.key)||!conditionalIsOn(value(String(i),'CelestialGift','set4')))return
    const ele=names.characters[c.key]?.element;if(!ele)return
    const node=cmpGE(new Read({et:'own',sheet:'CelestialGift',qt:'common',q:'count',src:String(i) as '0'},undefined),4,1)
    byElement.set(ele,[...(byElement.get(ele)??[]),node])
  })
  const out:TagMapNodeEntries=[]
  for(const [ele,conditions]of byElement)for(let i=0;i<members.length;i++)out.push(...withMember(String(i) as '0',ownBuff.premod.dmg_[ele as ElementKey].add(prod(max(...conditions),percent(-0.2)))))
  return out
}

const comparisonCritTag = (key: 'critRate_' | 'critDMG_'): Tag => ({
  src: '0', et: 'own', sheet: 'dyn', qt: 'common', q: key,
})

type TeamCalculatorParams = {
  character: ICharacter
  weapon: IWeapon
  artifacts: readonly ICachedArtifact[]
  reaction?: ReactionMode
  frames?: readonly MultiOptFrame[]
  activeMember?: '0' | '1' | '2' | '3'
  teammates?: readonly TeammateInput[]
  conditionals?: readonly ConditionalInput[]
  customBuffs?: CustomBonusBuffs
  enemy?: EnemyConfig
  critMode?: 'avg' | 'crit' | 'nonCrit'
  finalCritAdjustment?: { critRate_: number; critDMG_: number }
}

function buildCalculatorForTeam(params: TeamCalculatorParams, dynamicComparisonCrit = false, withMeta = false): Calculator {
  return (withMeta ? genshinCalculatorWithEntries : fastCompatibleCalculatorWithEntries)(buildTeamEntries(params, dynamicComparisonCrit)).withTag({ src: '0' })
}

/** Every tag-map entry of a team calculator; the calculator is a pure function of this list. */
function buildTeamEntries(params: TeamCalculatorParams, dynamicComparisonCrit = false): TagMapNodeEntries {
  const teammates = (params.teammates ?? []).slice(0, 3)
  const memberKeys = ['0', ...teammates.map((_, idx) => String(idx + 1))] as Array<'0' | '1' | '2' | '3'>
  const activeMember =
    params.activeMember && memberKeys.includes(params.activeMember) ? params.activeMember : '0'

  const derivedDefaultReaction: ReactionMode | undefined =
    params.reaction && params.reaction !== 'none'
      ? params.reaction
      : params.frames?.find((f) => f.reaction && f.reaction !== 'none')?.reaction ?? params.reaction

  const reactionEntries: TagMapNodeEntries =
    params.frames && params.frames.length > 0
      ? [
          ...withPreset('default' as Preset, ...buildReactionEntries(derivedDefaultReaction)),
          ...params.frames.flatMap((frame, idx) =>
            withPreset(`preset${idx}` as Preset, ...buildReactionEntries(frame.reaction))
          ),
        ]
      : buildReactionEntries(params.reaction)

  const names = getGameNames()
  const teamElements: ElementKey[] = [params.character, ...teammates.map((m) => m.character)]
    .map((c) => names.characters[c.key]?.element)
    .filter((e): e is ElementKey => Boolean(e))
  const gatedConditionals = normalizeConditionalInputs(params.conditionals ?? [], [params.character, ...teammates.map(m => m.character)]).filter((c) =>
    isConditionalTeamUnlocked(c.sheet, c.name, teamElements)
  )

  const betaPack = getRegisteredBetaPack()
  const betaMembers = betaPack ? buildBetaMemberContexts({ ...params, conditionals: gatedConditionals }) : []
  const overlayCtxForBeta = betaPack
    ? buildOverlayTeamContext({
        character: params.character,
        weapon: params.weapon,
        artifacts: params.artifacts,
        teammates: params.teammates,
        activeMember,
        conditionals: gatedConditionals,
        customBuffs: params.customBuffs,
      })
    : undefined
  const betaEntries =
    betaPack && overlayCtxForBeta
      ? betaPack.buildTeamEntries(
          {
            members: betaMembers,
            activeMember,
            conditionals: gatedConditionals,
          },
          buildBetaPandoSdk(overlayCtxForBeta)
        )
      : []

  const baseEntries: TagMapNodeEntries = [
    ...teamData(memberKeys),
    ...withMember(
      '0',
      ...(isBetaCharacterKey(params.character.key)
        ? betaCharData(params.character)
        : charData(params.character)),
      ...(isBetaWeaponKey(params.weapon.key)
        ? betaWeaponData(params.weapon)
        : weaponData(sanitizeWeaponForFormula(params.weapon))),
      ...artifactsData(cachedArtifactsToFormulaData(params.artifacts))
    ),
    ...teammates.flatMap((mate, idx) =>
      withMember(
        String(idx + 1) as '1' | '2' | '3',
        ...(isBetaCharacterKey(mate.character.key)
          ? betaCharData(mate.character)
          : charData(mate.character)),
        ...(isBetaWeaponKey(mate.weapon.key)
          ? betaWeaponData(mate.weapon)
          : weaponData(sanitizeWeaponForFormula(mate.weapon))),
        ...artifactsData(cachedArtifactsToFormulaData(mate.artifacts ?? [], mate.set4))
      )
    ),
    ...betaEntries,
    enemyDebuff.common.lvl.add(params.enemy?.level ?? 100),
    enemyDebuff.common.preRes.add(params.enemy?.resistance ?? 0.1),
    enemyDebuff.common.defRed_.add(params.enemy?.defRed_ ?? 0),
    enemyDebuff.common.defIgn.add(params.enemy?.defIgn_ ?? 0),
    ownBuff.common.critMode.add(params.critMode ?? 'avg'),
    ...(params.finalCritAdjustment ? withMember('0',
      ownBuff.final.critRate_.add(params.finalCritAdjustment?.critRate_ ?? 0),
      ownBuff.final.critDMG_.add(params.finalCritAdjustment?.critDMG_ ?? 0)
    ) : []),
    ...(dynamicComparisonCrit ? withMember('0',
      ownBuff.final.critRate_.add(new Read(comparisonCritTag('critRate_'), undefined)),
      ownBuff.final.critDMG_.add(new Read(comparisonCritTag('critDMG_'), undefined))
    ) : []),
    ...reactionEntries,
    ...pandoContextEntries({ memberKeys, activeMember }),
    ...buildConditionalEntries(gatedConditionals),
    ...buildTeamInfusionOverlayEntries({
      charKey: params.character.key,
      constellation: params.character.constellation,
      activeMember,
      teammates,
      conditionals: gatedConditionals,
    }),
    // Linnea's A4 falls back to herself only when the ACTIVE character isn't
    // moonsign. Read DEF dynamically so main-stat/weapon searches keep scaling.
    ...(!isMoonsignCharacter([params.character, ...teammates.map(m => m.character)][Number(activeMember)]!.key)
      ? [params.character, ...teammates.map(m => m.character)].flatMap((character, i) =>
        character.key === 'Linnea' && character.ascension >= 4 ? withMember(String(i) as '0' | '1' | '2' | '3',
          ownBuff.premod.eleMas.add(prod(.05, new Read({ et: 'own', sheet: 'agg', qt: 'premod', q: 'def' }, undefined)))) : []) : []),
    // GO WR grants these C6 CRIT bonuses locally to enhanced normal attacks.
    ...[params.character, ...teammates.map(m => m.character)].flatMap((character, i) => {
      const src = String(i) as '0' | '1' | '2' | '3'
      if (character.key !== 'Wriothesley' || character.constellation < 6 ||
          !['lockRevelation', 'lockStellarRadianceSc'].every(name => conditionalIsOn(gatedConditionals.find(c => c.src === src && c.sheet === character.key && c.name === name)?.value))) return []
      const values = allStats.char.skillParam.Wriothesley.constellation6
      return withMember(src, ...sharedCharacterFormulas(character.key).filter(f => /^skill_enhanced_\d+$/.test(f.name)).flatMap(f => [
        ownBuff.premod.critRate_.with('name', f.name).add(values[3] ?? 0),
        ownBuff.premod.critDMG_.with('name', f.name).add(values[4] ?? 0),
      ]))
    }),
    ...xianyunTeammateImpactEntries(
      teammates.flatMap((m, i) => m.character.key === 'Xianyun' ? [String(i + 1)] : []),
      sharedCharacterFormulas(params.character.key)
        .filter(f => f.dim === 'dmg' && f.tag.move === 'plunging' && !/^plunging_dmg(?:_|$)/.test(f.name))
        .map(f => f.name)
    ),
    ...buildSharedNonStackWeaponOverlayEntries({
      mainWeapon: params.weapon,
      teammates,
      activeMember,
      conditionals: gatedConditionals,
    }),
    ...buildResonanceOverlayEntries({
      activeMember,
      character: params.character,
      teammates,
      conditionals: gatedConditionals,
    }),
    ...buildLaumaPaleHymnReactionEntries({
      character: params.character,
      teammates,
    }),
    ...buildRevelationQualificationCorrection({...params,conditionals:gatedConditionals}),
    ...buildTravelerAnemoResonanceCorrection({...params,conditionals:gatedConditionals}),
    ...buildCelestialGiftTierCorrection({...params,conditionals:gatedConditionals}),
    ...buildCustomBuffEntries(params.customBuffs),
  ]

  const overrideEntries = buildTeammateOverrideEntries(teammates, baseEntries)
  return overrideEntries.length > 0 ? [...baseEntries, ...overrideEntries] : baseEntries
}

function readStatVal(calc: Calculator, q: string, ele?: ElementKey | 'physical'): number {
  const tag: Tag = {
    et: 'own',
    sheet: 'agg',
    qt: 'final',
    q: q as Tag['q'],
    ...(ele ? { ele } : {}),
  }
  const val = calc.compute(new Read(tag, undefined)).val
  return typeof val === 'number' && Number.isFinite(val) ? val : 0
}

/** Clamp legacy low-rarity weapon inputs before indexing upstream formula tables. */
export function sanitizeWeaponForFormula(weapon: IWeapon): IWeapon {
  const rarity = getGameNames().weapons[weapon.key]?.rarity
  if (rarity === undefined || rarity > 2) return weapon
  return {
    ...weapon,
    level: Math.min(70, Math.max(1, Number.isFinite(weapon.level) ? Math.round(weapon.level) : 1)),
    ascension: Math.min(4, Math.max(0, Number.isFinite(weapon.ascension) ? Math.round(weapon.ascension) : 0)) as IWeapon['ascension'],
  }
}

export function readCalculatorStats(calc: Calculator): EvaluatedStats {
  const cappedCrit = calc.compute(
    new Read({ et: 'own', sheet: 'static', qt: 'common', q: 'cappedCritRate_' }, undefined)
  ).val
  const rawCrit = readStatVal(calc, 'critRate_')
  const allDmg = readStatVal(calc, 'dmg_')
  return {
    hp: readStatVal(calc, 'hp'),
    atk: readStatVal(calc, 'atk'),
    def: readStatVal(calc, 'def'),
    eleMas: readStatVal(calc, 'eleMas'),
    // Pando `final.enerRech_` is bonus-only (0.0 at base); add base 100% (1.0) matching GO WR `total.enerRech_`
    enerRech_: 1 + readStatVal(calc, 'enerRech_'),
    critRate_:
      typeof cappedCrit === 'number' && Number.isFinite(cappedCrit)
        ? cappedCrit
        : rawCrit,
    uncappedCritRate_: rawCrit,
    critDMG_: readStatVal(calc, 'critDMG_'),
    heal_: readStatVal(calc, 'heal_'),
    pyro_dmg_: readStatVal(calc, 'dmg_', 'pyro') - allDmg,
    hydro_dmg_: readStatVal(calc, 'dmg_', 'hydro') - allDmg,
    electro_dmg_: readStatVal(calc, 'dmg_', 'electro') - allDmg,
    cryo_dmg_: readStatVal(calc, 'dmg_', 'cryo') - allDmg,
    anemo_dmg_: readStatVal(calc, 'dmg_', 'anemo') - allDmg,
    geo_dmg_: readStatVal(calc, 'dmg_', 'geo') - allDmg,
    dendro_dmg_: readStatVal(calc, 'dmg_', 'dendro') - allDmg,
    physical_dmg_: readStatVal(calc, 'dmg_', 'physical') - allDmg,
    all_dmg_: allDmg,
  }
}

function buildOverlayTeamContext(params: {
  character: ICharacter
  weapon?: IWeapon
  artifacts?: readonly ICachedArtifact[]
  teammates?: readonly TeammateInput[]
  activeMember?: '0' | '1' | '2' | '3'
  conditionals?: readonly ConditionalInput[]
  customBuffs?: CustomBonusBuffs
}): OverlayTeamContext {
  const names = getGameNames()
  const members: OverlayMemberInfo[] = []
  const pushMember = (src: '0' | '1' | '2' | '3', char: ICharacter) => {
    const ck = char.key as CharacterKey
    const ele = names.characters[ck]?.element ?? 'electro'
    members.push({
      src,
      charKey: ck,
      level: char.level,
      element: ele,
      ascension: char.ascension,
      constellation: char.constellation,
      isMoonsign: isMoonsignCharacter(ck),
    })
  }
  pushMember('0', params.character)
  const mates = (params.teammates ?? []).slice(0, 3)
  mates.forEach((m, idx) => {
    pushMember(String(idx + 1) as '1' | '2' | '3', m.character)
  })
  const moonsignCount = members.filter((m) => m.isMoonsign).length
  const teamElements = members
    .map((m) => names.characters[m.charKey]?.element)
    .filter((ele): ele is ElementKey => Boolean(ele))
  const gated = normalizeConditionalInputs(
    params.conditionals ?? [],
    [params.character, ...mates.map((m) => m.character)],
  ).filter((c) => isConditionalTeamUnlocked(c.sheet, c.name, teamElements))
  const ctx: OverlayTeamContext = {
    members,
    moonsignCount,
    conditionals: gated,
    customBuffs: params.customBuffs,
    activeMember: params.activeMember ?? '0',
    betaMembers: getRegisteredBetaPack() ? buildBetaMemberContexts({ ...params, conditionals: gated }) : undefined,
  }
  if (getRegisteredBetaPack()) {
    ctx.betaSdk = buildBetaPandoSdk(ctx)
  }
  return ctx
}

function buildTargetFormulaNode(
  targetTag: Tag,
  overlayCtx: OverlayTeamContext,
  preset?: Preset
): NumNode {
  const unlocked = resolveUnlockedFormulaTarget(targetTag, overlayCtx.members[0]?.constellation ?? 0, overlayCtx.members[0]?.ascension ?? 0)
  if (!unlocked) return constant(0)
  targetTag = unlocked
  if (targetTag.sheet === 'custom' && targetTag.qt === 'misc' && (targetTag.name === 'lunarcharged' || targetTag.name === 'lunarcrystallize')) {
    if (overlayCtx.moonsignCount < 1) return constant(0)
    const triggerSrc = resolveLunarReactionTriggerSrc(targetTag.name, overlayCtx)
    const node = buildTransformativeLunarNode(
      targetTag.name,
      overlayCtx.members.find((m) => m.src === triggerSrc)?.level ?? overlayCtx.members[0]?.level ?? 90,
      overlayCtx,
      triggerSrc,
    ).dmgNode
    return preset ? tag(node,{preset}) : node
  }
  if (targetTag.sheet === 'custom' && targetTag.qt === 'misc' && targetTag.name) {
    const dynArt = (q: string) =>
      new Read({ et: 'own', sheet: 'dyn', src: '0', qt: 'premod', q: q as Tag['q'] }, undefined)
    switch (targetTag.name) {
      case 'cv_total':
        return prod(
          100,
          sum(
            prod(2, new Read({ et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'critRate_' }, undefined)),
            new Read({ et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'critDMG_' }, undefined)
          )
        )
      case 'cv_art':
        return prod(100, sum(prod(2, dynArt('critRate_')), dynArt('critDMG_')))
      case 'crit_mult':
        return sum(
          1,
          prod(
            max(min(new Read({ et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'critRate_' }, undefined), 1), 0),
            new Read({ et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'critDMG_' }, undefined)
          )
        )
      case 'rv_total':
        return sum(
          prod(1 / 0.0389, dynArt('critRate_')),
          prod(1 / 0.0777, dynArt('critDMG_')),
          prod(1 / 0.0583, dynArt('atk_')),
          prod(1 / 0.0583, dynArt('hp_')),
          prod(1 / 0.0729, dynArt('def_')),
          prod(1 / 23.31, dynArt('eleMas')),
          prod(1 / 0.0648, dynArt('enerRech_'))
        )
      case 'flat_troll':
        return sum(dynArt('hp'), prod(10, dynArt('atk')), prod(10, dynArt('def')))
    }
  }
  const betaPack = getRegisteredBetaPack()
  if (
    betaPack &&
    targetTag.sheet &&
    isBetaCharacterKey(targetTag.sheet) &&
    overlayCtx.betaMembers &&
    overlayCtx.betaMembers[0]
  ) {
    const betaNode = betaPack.buildTargetNode(
      { ...targetTag, ...(preset ? { preset } : {}) } as Tag,
      {
        member0: overlayCtx.betaMembers[0],
        members: overlayCtx.betaMembers,
        activeMember: overlayCtx.activeMember ?? '0',
        conditionals: overlayCtx.conditionals,
        preset,
      },
      overlayCtx.betaSdk ?? buildBetaPandoSdk(overlayCtx)
    )
    // Full evaluation defaults to member 0, while detachment starts without a
    // member context. Keep static reads (e.g. character level in DEF scaling)
    // scoped identically in both paths.
    if (betaNode) return tag(betaNode, { src: '0', ...(preset ? { preset } : {}) })
  }
  const mainConstellation = overlayCtx.members[0]?.constellation ?? 0
  if (targetTag.sheet === 'Sandrone' && targetTag.qt === 'formula' && targetTag.q === 'dmg') {
    const required: Record<string, number> = { c4: 4, c4_ssDmg: 4, c6_dmg2: 6, c6_ssDmg: 6 }
    const minimum = required[targetTag.name ?? '']
    if (minimum !== undefined && mainConstellation < minimum) return constant(0)
  }
  const specialSpec = getSpecialReactionSkillSpec(targetTag, mainConstellation)
  if (targetTag.sheet === 'Wriothesley' && WRIOTHESLEY_EXTRA_TARGETS.some(t => t[0] === targetTag.name)) {
    if (targetTag.name?.startsWith('c6_') && mainConstellation < 6) return constant(0)
    if (targetTag.name !== 'c6_icicleDmg' && (overlayCtx.members[0]!.ascension < 1 ||
        !['lockRevelation', 'lockStellarRadianceSc'].every(name => conditionalIsOn(overlayCtx.conditionals?.find(c => c.src === '0' && c.sheet === 'Wriothesley' && c.name === name)?.value)))) return constant(0)
  }
  if (specialSpec) {
    return buildSpecialReactionTargetNode(targetTag, specialSpec, overlayCtx, preset)
  }
  const baseRead = new Read(
    { src: '0', ...targetTag, ...(preset ? { preset } : {}) },
    undefined
  )
  if (targetTag.qt === 'final' && targetTag.q === 'enerRech_') {
    return sum(1, baseRead)
  }
  // Durin's WR listing-local C6 DEF ignore is absent from the native listings.
  // Reaction buckets are corrected centrally by FormulaCompatibility.
  // Build the corrected positive-factor expression directly so solver bounds remain valid.
  if(overlayCtx.members[0]?.charKey==='Durin'&&targetTag.sheet==='Durin'&&targetTag.qt==='formula'&&targetTag.q==='dmg'&&(targetTag.move==='burst'||targetTag.move==='skill')){
    const sp=allStats.char.skillParam.Durin
    const c6=sp.constellation6
    const extraIgnore=mainConstellation>=6&&targetTag.move==='burst'?Number(c6[0])+(/^burst_(darkDmg[123]|decayDmg)$/.test(targetTag.name??'')?Number(c6[3]):0):0
    const defMultiplier=sumfrac(sum(own.char.lvl,100),prod(sum(enemy.common.lvl,100),sum(1,prod(-1,min(.9,enemy.common.defRed_))),sum(1,prod(-1,min(1,sum(enemy.common.defIgn,new Read({et:'own',sheet:'agg',src:'0',qt:'common',q:'defIgn'},'sum'),extraIgnore))))))
    const buildForAmp=(amp:''|'melt'|'vaporize')=>{
      const readScoped=(qt:Tag['qt'],q:Tag['q'])=>new Read({...targetTag,src:'0',sheet:'agg',qt,q,ele:'pyro',amp:amp||null,...(preset?{preset}:{})},undefined)
      const base=readScoped('formula','base'),damage=readScoped('final','dmg_'),cr=readScoped('final','critRate_'),cd=readScoped('final','critDMG_')
      const crit=lookup(own.common.critMode,{crit:sum(1,cd),nonCrit:constant(1),avg:sum(1,prod(max(0,min(1,cr)),cd))})
      const amplification=amp?prod(amp==='melt'?2:1.5,own.reaction.ampBase.with('amp',amp)):constant(1)
      return prod(base,sum(1,damage),crit,amplification,defMultiplier,enemy.common.postRes.with('ele','pyro'))
    }
    const ampNode=preset?enemy.reaction.amp.with('preset',preset):enemy.reaction.amp
    return tag(lookup(ampNode,{melt:buildForAmp('melt'),vaporize:buildForAmp('vaporize')},buildForAmp('')),{src:'0',...(preset?{preset}:{})})
  }
  return baseRead
}

function computeTargetForFrames(
  calc: Calculator,
  targetTag: Tag,
  overlayCtx: OverlayTeamContext,
  frames?: readonly MultiOptFrame[]
): { total: number; breakdown: MultiOptFrameBreakdown[] } {
  if (frames && frames.length > 0) {
    const rawItems = frames.map((frame, i) => {
      const node = buildTargetFormulaNode(frame.tag, overlayCtx, `preset${i}` as Preset)
      const val = calc.compute(node).val
      const singleHit = typeof val === 'number' && Number.isFinite(val) ? val : 0
      const mult = Math.max(0, Number(frame.multiplier) || 0)
      return {
        id: frame.id,
        label: frame.label || frame.id,
        multiplier: mult,
        reaction: frame.reaction ?? 'none',
        singleHit,
        totalHit: singleHit * mult,
      }
    })
    const total = rawItems.reduce((acc, x) => acc + x.totalHit, 0)
    const breakdown: MultiOptFrameBreakdown[] = rawItems.map((x) => ({
      ...x,
      sharePercent: total > 0 ? (x.totalHit / total) * 100 : 0,
    }))
    return { total, breakdown }
  }

  const node = buildTargetFormulaNode(targetTag, overlayCtx)
  const rawVal = calc.compute(node).val
  const single = typeof rawVal === 'number' && Number.isFinite(rawVal) ? rawVal : 0
  return { total: single, breakdown: [] }
}

export function evaluateCharacterBuild(params: {
  character: ICharacter
  weapon: IWeapon
  artifacts: readonly ICachedArtifact[]
  targetTag: Tag
  reaction?: ReactionMode
  frames?: readonly MultiOptFrame[]
  activeMember?: '0' | '1' | '2' | '3'
  teammates?: readonly TeammateInput[]
  conditionals?: readonly ConditionalInput[]
  customBuffs?: CustomBonusBuffs
  enemy?: EnemyConfig
  critMode?: 'avg' | 'crit' | 'nonCrit'
  /** Ephemeral final-panel adjustment for theoretical main-stat comparisons only. */
  finalCritAdjustment?: { critRate_: number; critDMG_: number }
}): BuildEvaluationResult {
  const calc = buildCalculatorForTeam(params)
  const overlayCtx = buildOverlayTeamContext(params)
  const { total } = computeTargetForFrames(calc, params.targetTag, overlayCtx, params.frames)
  return {
    targetValue: total,
    stats: readCalculatorStats(calc),
  }
}

/** Compile one fixed team/set context; only the wearer's artifact stats vary. */
export function createArtifactStatEvaluator(params: Parameters<typeof evaluateCharacterBuild>[0], extraTargets: readonly Tag[] = []) {
  const calc = buildCalculatorForTeam(params)
  const context = buildOverlayTeamContext(params)
  const expr = params.frames?.length
    ? sum(...params.frames.map((f,i) => prod(Math.max(0,Number(f.multiplier)||0),buildTargetFormulaNode(f.tag,context,`preset${i}` as Preset))))
    : buildTargetFormulaNode(params.targetTag,context)
  const dependencies = new Set<string>()
  const [node] = detach([expr, ...extraTargets.map(t => buildTargetFormulaNode(t, context))],calc,(t:Tag) => {
    if(t.src==='0' && t.et==='own' && t.sheet==='dyn' && t.qt==='premod') {
      const q=tagToStat(t);dependencies.add(q);return {q}
    }
    return undefined
  })
  const {str,names}=executionStr([node!],'v',({tag:t})=>`(stats[${JSON.stringify(t.q)}]??0)`)
  const run=new Function('stats',`'use strict';const ${str};return ${names.get(node!)};`) as (stats:Record<string,number>)=>number
  const statsFor=(arts:readonly ICachedArtifact[])=>{
    const stats:Record<string,number>={}
    for(const a of arts){
      if ((a as SetOnlyArtifact)[SET_ONLY_ARTIFACT]) continue
      stats[a.mainStatKey]=(stats[a.mainStatKey]??0)+getMainStatValue(a.mainStatKey,a.rarity,a.level)
      for(const s of a.substats)if(s.key)stats[s.key]=(stats[s.key]??0)+toDecimal(s.accurateValue||s.value,s.key)
    }
    return stats
  }
  return {dependencies,statsFor,scoreStats:run,score:(arts:readonly ICachedArtifact[])=>run(statsFor(arts))}
}

/** Fixed team/set/weapon context; only artifact stats and final CR/CD vary.
 * Conversion formulas remain in the detached graph, including team feedback.
 * The two synthetic reads are independent final bonuses, not premod stats. */
export function createArtifactComparisonEvaluator(params: Parameters<typeof evaluateCharacterBuild>[0]) {
  const calc = buildCalculatorForTeam(params, true)
  const context = buildOverlayTeamContext(params)
  const expr = params.frames?.length
    ? sum(...params.frames.map((f, i) => prod(Math.max(0, Number(f.multiplier) || 0), buildTargetFormulaNode(f.tag, context, `preset${i}` as Preset))))
    : buildTargetFormulaNode(params.targetTag, context)
  const panel = (q: 'critRate_' | 'critDMG_' | 'enerRech_') => new Read({ src: '0', et: 'own', sheet: 'agg', qt: 'final', q }, undefined)
  const detached = detach([expr, panel('critRate_'), panel('critDMG_'), sum(1, panel('enerRech_'))], calc, (t: Tag) => {
    if (t.src !== '0' || t.et !== 'own' || t.sheet !== 'dyn') return undefined
    if (t.qt === 'common' && (t.q === 'critRate_' || t.q === 'critDMG_')) return { q: `$giaoCompare_${t.q}` }
    if (t.qt === 'premod') return { q: tagToStat(t) }
    return undefined
  })
  // Extra panel readouts must not make unrelated main stats enter the search.
  const dependencies = new Set<string>()
  const visit = (value: unknown): void => {
    if (!value || typeof value !== 'object') return
    const node = value as { op?: string; tag?: { q?: string } }
    if (node.op === 'read' && node.tag?.q && !node.tag.q.startsWith('$')) dependencies.add(node.tag.q)
    for (const child of Object.values(value)) {
      if (Array.isArray(child)) child.forEach(visit)
      else visit(child)
    }
  }
  visit(detached[0])
  const { str, names } = executionStr(detached, 'v', ({ tag: t }) => `(stats[${JSON.stringify(t.q)}]??0)`)
  const run = new Function('stats', `'use strict';const ${str};return [${detached.map(n => names.get(n)).join(',')}];`) as (stats: Record<string, number>) => number[]
  const score = (arts: readonly ICachedArtifact[], adjustment = { critRate_: 0, critDMG_: 0 }) => {
    const stats: Record<string, number> = {
      '$giaoCompare_critRate_': adjustment.critRate_, '$giaoCompare_critDMG_': adjustment.critDMG_,
    }
    for (const art of arts) {
      if ((art as SetOnlyArtifact)[SET_ONLY_ARTIFACT]) continue
      stats[art.mainStatKey] = (stats[art.mainStatKey] ?? 0) + getMainStatValue(art.mainStatKey, art.rarity, art.level)
      for (const s of art.substats) if (s.key) stats[s.key] = (stats[s.key] ?? 0) + toDecimal(s.accurateValue || s.value, s.key)
    }
    const [targetValue, critRate, critDMG, energyRecharge] = run(stats)
    if (![targetValue, critRate, critDMG, energyRecharge].every(Number.isFinite)) throw new Error('快速对比计算出现无效数值')
    return { targetValue: targetValue!, critRate: critRate!, critDMG: critDMG!, energyRecharge: energyRecharge! }
  }
  return { dependencies, score }
}

const FLAT_STAT_KEYS = new Set<keyof EvaluatedStats>(['hp', 'atk', 'def', 'eleMas'])
const ALL_EVAL_STAT_KEYS: Array<keyof EvaluatedStats> = [
  'hp',
  'atk',
  'def',
  'eleMas',
  'enerRech_',
  'critRate_',
  'critDMG_',
  'heal_',
  'pyro_dmg_',
  'hydro_dmg_',
  'electro_dmg_',
  'cryo_dmg_',
  'anemo_dmg_',
  'geo_dmg_',
  'dendro_dmg_',
  'physical_dmg_',
  'all_dmg_',
]

const EXTRA_BUFF_PROBES: Array<{
  stat: BuffDeltaStatKey
  read: () => NumNode
  threshold: number
  // Inclusion/exclusion isolates bonuses that require both element and move.
  parents?: Array<() => Read>
  genericFactor?: number
}> = [
  ...(['vaporize','melt'] as const).map(amp=>({
    stat:`${amp}_dmg_` as BuffDeltaStatKey,threshold:0.001,genericFactor:0,
    read:()=>new Read({et:'own',sheet:'agg',src:'0',qt:'reaction',q:'bonus',amp},undefined),
  })),
  ...(['aggravate','spread'] as const).map(cata=>({
    stat:`${cata}_dmg_` as BuffDeltaStatKey,threshold:0.001,genericFactor:0,
    read:()=>new Read({et:'own',sheet:'agg',src:'0',qt:'reaction',q:'bonus',cata},undefined),
  })),
  ...(['overloaded','electrocharged','superconduct','shattered','burning','bloom','burgeon','hyperbloom'] as const).map(trans=>({
    stat:`${trans}_dmg_` as BuffDeltaStatKey,threshold:0.001,genericFactor:0,
    read:()=>new Read({et:'own',sheet:'agg',src:'0',qt:'reaction',q:'bonus',trans},undefined),
  })),
  ...(['pyro','hydro','electro','cryo'] as const).map(ele=>({
    stat:`swirl_${ele}_dmg_` as BuffDeltaStatKey,threshold:0.001,genericFactor:0,
    read:()=>new Read({et:'own',sheet:'agg',src:'0',qt:'reaction',q:'bonus',trans:'swirl',ele},undefined),
  })),
  ...(['atkSPD_', 'moveSPD_', 'shield_', 'incHeal_'] as const).map(q => ({
    stat: q, read: () => new Read({et:'own',sheet:'agg',src:'0',qt:'premod',q},undefined), threshold:0.001,
  })),
  ...(['pyro','hydro','electro','cryo','anemo','geo','dendro','physical'] as const).flatMap(ele => [
    ...(['critRate_', 'critDMG_'] as const).map(q => ({
      stat:`${ele}_${q}` as BuffDeltaStatKey,
      read:()=>new Read({et:'own',sheet:'agg',src:'0',qt:'final',q,ele},undefined),threshold:0.001,
    })),
    {
      stat:`${ele}_dmgInc` as BuffDeltaStatKey,
      read:()=>new Read({et:'own',sheet:'agg',src:'0',qt:'formula',q:'base',ele},undefined),threshold:0.5,
      parents:[()=>new Read({et:'own',sheet:'agg',src:'0',qt:'formula',q:'base'},undefined)],
    },
  ]),
  ...(['normal','charged','plunging','skill','burst'] as const).map(move => ({
    stat:`${move}_dmgInc` as BuffDeltaStatKey,
    read:()=>new Read({et:'own',sheet:'agg',src:'0',qt:'formula',q:'base',move},undefined),threshold:0.5,
    parents:[()=>new Read({et:'own',sheet:'agg',src:'0',qt:'formula',q:'base'},undefined)],
  })),
  ...(['pyro','hydro','electro','cryo','anemo','geo','dendro','physical'] as const).flatMap(ele =>
    (['normal','charged','plunging','skill','burst'] as const).flatMap(move =>
      (['dmg_','critRate_','critDMG_'] as const).map(q => ({
        stat:`${ele}_${move}_${q}` as BuffDeltaStatKey,
        read:()=>new Read({et:'own',sheet:'agg',src:'0',qt:'final',q,ele,move},undefined),threshold:0.001,
        parents:[
          ()=>new Read({et:'own',sheet:'agg',src:'0',qt:'final',q,ele},undefined),
          ()=>new Read({et:'own',sheet:'agg',src:'0',qt:'final',q,move},undefined),
        ],genericFactor:1,
      }))
    )
  ),
  ...(['pyro','hydro','electro','cryo','anemo','geo','dendro','physical'] as const).flatMap(ele =>
    (['normal','charged','plunging','skill','burst'] as const).map(move => ({
      stat:`${ele}_${move}_dmgInc` as BuffDeltaStatKey,
      read:()=>sum(
        new Read({et:'own',sheet:'agg',src:'0',qt:'formula',q:'base',ele,move},undefined),
        new Read({et:'own',sheet:'agg',src:'0',qt:'formula',q:'base'},undefined)
      ),threshold:0.5,
      parents:[
        ()=>new Read({et:'own',sheet:'agg',src:'0',qt:'formula',q:'base',ele},undefined),
        ()=>new Read({et:'own',sheet:'agg',src:'0',qt:'formula',q:'base',move},undefined),
      ],
    }))
  ),
  ...(['pyro', 'hydro', 'electro', 'cryo', 'anemo', 'geo', 'dendro', 'physical'] as const).map((ele) => ({
    stat: `${ele}_enemyRes_` as BuffDeltaStatKey,
    read: () => enemy.common.preRes.with('ele', ele),
    threshold: 0.001,
  })),
  ...(['lunarcharged', 'lunarbloom', 'lunarcrystallize', 'stellarconduct', 'stellarswirl'] as const).flatMap(
    (trans) => [
      {
        stat: `${trans}_critRate_` as BuffDeltaStatKey,
        read: () => new Read({et:'own',sheet:'agg',src:'0',qt:'final',q:'critRate_',trans},undefined),
        threshold:0.001,
      },
      {
        stat: `${trans}_dmg_` as BuffDeltaStatKey,
        read: () => new Read({ et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'dmg_', trans }, undefined),
        threshold: 0.001,
      },
      {
        stat: `${trans}_critDMG_` as BuffDeltaStatKey,
        read: () =>
          new Read({ et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'critDMG_', trans }, undefined),
        threshold: 0.001,
      },
      {
        stat: `${trans}_dmgInc` as BuffDeltaStatKey,
        read: () =>
          new Read({ et: 'own', sheet: 'agg', src: '0', qt: 'formula', q: 'base', trans }, undefined),
        threshold: 0.5,
      },
    ]
  ),
  ...(['normal', 'charged', 'plunging', 'skill', 'burst'] as const).flatMap((move) => [
    {
      stat: `${move}_dmg_` as BuffDeltaStatKey,
      read: () => new Read({ et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'dmg_', move }, undefined),
      threshold: 0.001,
    },
    {
      stat: `${move}_critRate_` as BuffDeltaStatKey,
      read: () =>
        new Read({ et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'critRate_', move }, undefined),
      threshold: 0.001,
    },
    {
      stat: `${move}_critDMG_` as BuffDeltaStatKey,
      read: () =>
        new Read({ et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'critDMG_', move }, undefined),
      threshold: 0.001,
    },
  ]),
  {
    stat: 'enemyDefRed_',
    read: () => sum(enemy.common.defRed_, new Read({et:'own',sheet:'agg',src:'0',qt:'common',q:'defRed_'},'sum')),
    threshold: 0.001,
  },
  {
    stat: 'enemyDefIgn_',
    read: () => sum(enemy.common.defIgn, new Read({et:'own',sheet:'agg',src:'0',qt:'common',q:'defIgn'},'sum')),
    threshold: 0.001,
  },
]

function diffExtraBuffStats(
  afterCalc: Calculator,
  beforeCalc: Calculator,
  genericDeltas: { allDmgDelta: number; critRateDelta: number; critDmgDelta: number }
): BuffStatDelta[] {
  const out: BuffStatDelta[] = []
  for (const probe of EXTRA_BUFF_PROBES) {
    const r = probe.read()
    const a = Number(afterCalc.compute(r).val)
    const b = Number(beforeCalc.compute(r).val)
    const va = Number.isFinite(a) ? a : 0
    const vb = Number.isFinite(b) ? b : 0
    let delta = va - vb
    for (const parent of probe.parents ?? []) {
      const pr = parent()
      delta -= Number(afterCalc.compute(pr).val) - Number(beforeCalc.compute(pr).val)
    }
    const genericFactor = probe.genericFactor ?? -1
    // Subtract generic parent stat deltas so specialized reaction/move stats only appear when they have an extra bonus
    if (probe.stat.endsWith('_dmg_')) delta += genericFactor * genericDeltas.allDmgDelta
    else if (probe.stat.endsWith('_critDMG_')) delta += genericFactor * genericDeltas.critDmgDelta
    else if (probe.stat.endsWith('_critRate_')) delta += genericFactor * genericDeltas.critRateDelta
    if (Math.abs(delta) >= probe.threshold) {
      out.push({ stat: probe.stat, delta })
    }
  }
  // A bonus shared by all seven elemental hits is one label, not seven copies.
  const elements = ['pyro','hydro','electro','cryo','anemo','geo','dendro'] as const
  for (const move of ['normal','charged','plunging','skill','burst'] as const) {
    for (const q of ['dmg_','critRate_','critDMG_'] as const) {
      const matches = elements.map(ele => out.find(d => d.stat === `${ele}_${move}_${q}`))
      const first = matches[0]
      if (!first || !matches.every(d => d && Math.abs(d.delta - first.delta) < 1e-7)) continue
      const keys = new Set(matches.map(d => d!.stat))
      for (let i=out.length-1;i>=0;i--) if(keys.has(out[i]!.stat)) out.splice(i,1)
      out.push({stat:`elemental_${move}_${q}`,delta:first.delta})
    }
  }
  return out
}

const AVG_5STAR_SUBSTAT_ROLLS: ReadonlyArray<{
  stat: SubstatKey
  /** Display roll value (e.g. 3.306 for 3.306% CRIT Rate, 19.815 for EM) */
  rollValue: number
  buffKey: keyof CustomBonusBuffs
}> = [
  { stat: 'critRate_', rollValue: 3.306, buffKey: 'critRate_' },
  { stat: 'critDMG_', rollValue: 6.612, buffKey: 'critDMG_' },
  { stat: 'atk_', rollValue: 4.955, buffKey: 'atk_' },
  { stat: 'hp_', rollValue: 4.955, buffKey: 'hp_' },
  { stat: 'def_', rollValue: 6.197, buffKey: 'def_' },
  { stat: 'eleMas', rollValue: 19.815, buffKey: 'eleMas' },
  { stat: 'enerRech_', rollValue: 5.508, buffKey: 'enerRech_' },
  { stat: 'atk', rollValue: 16.535, buffKey: 'atk' },
  { stat: 'hp', rollValue: 253.94, buffKey: 'hp' },
  { stat: 'def', rollValue: 19.675, buffKey: 'def' },
]

function diffEvaluatedStats(
  after: EvaluatedStats,
  before: EvaluatedStats,
  afterCalc?: Calculator,
  beforeCalc?: Calculator
): BuffStatDelta[] {
  const out: BuffStatDelta[] = []
  const pctSplitStats = new Set<'hp' | 'atk' | 'def'>(['hp', 'atk', 'def'])

  for (const key of ALL_EVAL_STAT_KEYS) {
    if (afterCalc && beforeCalc && (key === 'hp' || key === 'atk' || key === 'def')) {
      const readPremodPct = (calc: Calculator, q: 'hp_' | 'atk_' | 'def_') => {
        const v = Number(
          calc.compute(new Read({ et: 'own', sheet: 'agg', src: '0', qt: 'premod', q }, undefined)).val
        )
        return Number.isFinite(v) ? v : 0
      }
      const pctKey = `${key}_` as 'hp_' | 'atk_' | 'def_'
      const baseVal = readMemberStat(afterCalc, '0', 'base', key)
      const deltaPct = readPremodPct(afterCalc, pctKey) - readPremodPct(beforeCalc, pctKey)
      if (Math.abs(deltaPct) >= 0.001) {
        out.push({ stat: pctKey, delta: deltaPct })
      }
      const deltaFinal = (after[key] ?? 0) - (before[key] ?? 0)
      const residualFlat = deltaFinal - baseVal * deltaPct
      if (Math.abs(residualFlat) >= 1.5) {
        out.push({ stat: key, delta: residualFlat })
      }
      continue
    }
    if (pctSplitStats.has(key as 'hp' | 'atk' | 'def')) {
      const delta = (after[key] ?? 0) - (before[key] ?? 0)
      if (Math.abs(delta) >= 0.5) out.push({ stat: key, delta })
      continue
    }
    const delta = key === 'critRate_'
      ? (after.uncappedCritRate_ ?? after.critRate_) - (before.uncappedCritRate_ ?? before.critRate_)
      : (after[key] ?? 0) - (before[key] ?? 0)
    const threshold = FLAT_STAT_KEYS.has(key) ? 0.5 : 0.001
    if (Math.abs(delta) >= threshold) {
      out.push({ stat: key, delta })
    }
  }
  return out
}

/**
 * Instantaneous live evaluator for the Optimizer Workbench:
 * - Main character real-time stats & avg/crit/nonCrit target DMG (single or Multi-Opt rotation)
 * - Live effective stats of all 3 teammates (baseAtk, hp, atk, def, eleMas, enerRech_)
 * - Exact per-conditional buff impact deltas (showing real +ATK / +EM / +DMG% / +Target% for every toggle)
 */
export function evaluateLiveTeamSnapshot(params: LiveTeamSnapshotRequest): LiveTeamSnapshotResponse {
  return evaluateLiveTeamSnapshotUsing(params, buildCalculatorForTeam)
}

type TeamCalculatorBuilder = (params: Parameters<typeof buildCalculatorForTeam>[0]) => Calculator

/** Process-local, bounded graph reuse. Keys contain every input the graph builder
 * reads; response objects are always freshly evaluated, never shared with callers. */
export function createLiveEvaluationSession(capacity = 12) {
  const limit = Math.max(1, Math.min(24, Math.floor(capacity) || 12))
  const graphs = new Map<string, Calculator>()
  let beta = getRegisteredBetaPack(), hits = 0, misses = 0
  const calculator: TeamCalculatorBuilder = params => {
    if (beta !== getRegisteredBetaPack()) { graphs.clear(); beta = getRegisteredBetaPack() }
    const key = JSON.stringify([
      params.character, params.weapon, params.artifacts, params.reaction,
      params.frames, params.activeMember, params.teammates, params.conditionals,
      params.customBuffs, params.enemy, params.critMode, params.finalCritAdjustment,
    ], (_key, value) => typeof value === 'number' && (!Number.isFinite(value) || Object.is(value, -0))
      ? { numericValue: Object.is(value, -0) ? '-0' : String(value) } : value)
    const cached = graphs.get(key)
    if (cached) { hits++; graphs.delete(key); graphs.set(key, cached); return cached }
    misses++
    const built = buildCalculatorForTeam(params)
    graphs.set(key, built)
    if (graphs.size > limit) graphs.delete(graphs.keys().next().value!)
    return built
  }
  return {
    evaluateLive: (params: LiveTeamSnapshotRequest) => evaluateLiveTeamSnapshotUsing(params, calculator),
    evaluateSheet: (params: FullDamageSheetRequest) => evaluateFullDamageSheetUsing(params, calculator),
    clear: () => graphs.clear(),
    diagnostics: () => ({ hits, misses, size: graphs.size, capacity: limit }),
  }
}

function evaluateLiveTeamSnapshotUsing(params: LiveTeamSnapshotRequest, calculator: TeamCalculatorBuilder): LiveTeamSnapshotResponse {
  const critMode = params.critMode ?? 'avg'
  const overlayCtx = buildOverlayTeamContext(params)
  const curCalc = calculator({ ...params, critMode })
  const curStats = readCalculatorStats(curCalc)
  const { total: curTarget, breakdown } = computeTargetForFrames(
    curCalc,
    params.targetTag,
    overlayCtx,
    params.frames
  )

  const calcAvg = critMode === 'avg' ? curCalc : calculator({ ...params, critMode: 'avg' })
  const calcCrit = critMode === 'crit' ? curCalc : calculator({ ...params, critMode: 'crit' })
  const calcNonCrit =
    critMode === 'nonCrit' ? curCalc : calculator({ ...params, critMode: 'nonCrit' })

  const targetAvg =
    critMode === 'avg'
      ? curTarget
      : computeTargetForFrames(calcAvg, params.targetTag, overlayCtx, params.frames).total
  const targetCrit =
    critMode === 'crit'
      ? curTarget
      : computeTargetForFrames(calcCrit, params.targetTag, overlayCtx, params.frames).total
  const targetNonCrit =
    critMode === 'nonCrit'
      ? curTarget
      : computeTargetForFrames(calcNonCrit, params.targetTag, overlayCtx, params.frames).total

  const readTalentLevel = (
    node: typeof own.char.auto,
    src: '0' | '1' | '2' | '3',
    fallback: number
  ): number => {
    const val = Number(curCalc.compute(node.with('src', src)).val)
    return Number.isFinite(val) && val > 0 ? Math.round(val) : fallback
  }

  const teammates = (params.teammates ?? []).slice(0, 3)
  const teammateStats: LiveTeammateStats[] = teammates.map((mate, idx) => {
    const member = String(idx + 1) as '1' | '2' | '3'
    return {
      member,
      charKey: mate.character.key,
      baseAtk: readMemberStat(curCalc, member, 'base', 'atk'),
      hp: readMemberStat(curCalc, member, 'final', 'hp'),
      atk: readMemberStat(curCalc, member, 'final', 'atk'),
      def: readMemberStat(curCalc, member, 'final', 'def'),
      eleMas: readMemberStat(curCalc, member, 'final', 'eleMas'),
      enerRech_: 1 + readMemberStat(curCalc, member, 'final', 'enerRech_'),
      effectiveTalents: {
        auto: readTalentLevel(own.char.auto, member, mate.character.talent.auto),
        skill: readTalentLevel(own.char.skill, member, mate.character.talent.skill),
        burst: readTalentLevel(own.char.burst, member, mate.character.talent.burst),
      },
    }
  })

  const activeConds = params.conditionals ?? []
  const buffImpacts: Record<string, BuffImpactPreview> = {}

  if (params.probeConditionals && params.probeConditionals.length > 0) {
    for (const probe of params.probeConditionals) {
      const matchesProbe = (c: ConditionalInput) =>
        c.src === probe.src && c.sheet === probe.sheet && c.name === probe.name
      const currentEntry = activeConds.find(matchesProbe)
      const currentValue = currentEntry?.value
      const isCurrentlyActive = currentValue !== undefined && (
        typeof currentValue === 'string' && !Number.isFinite(Number(currentValue))
          ? currentValue !== 'none' && currentValue.trim() !== ''
          : resolveConditionalNumericValue(probe.sheet, probe.name, currentValue) > 0
      )

      const altConds: ConditionalInput[] = isCurrentlyActive
        ? activeConds.filter((c) => !matchesProbe(c))
        : [
            ...activeConds.filter((c) => !matchesProbe(c)),
            {
              src: probe.src,
              dst: probe.dst,
              sheet: probe.sheet,
              name: probe.name,
              value: probe.previewValue,
            },
          ]

      const altCalc = calculator({ ...params, critMode, conditionals: altConds })
      const altOverlayCtx = buildOverlayTeamContext({ ...params, conditionals: altConds })
      const altStats = readCalculatorStats(altCalc)
      const { total: altTarget } = computeTargetForFrames(
        altCalc,
        params.targetTag,
        altOverlayCtx,
        params.frames
      )

      if (isCurrentlyActive) {
        // Gain currently provided by having this buff ON vs OFF
        const targetDelta = curTarget - altTarget
        const targetDeltaPct = altTarget > 0 ? (targetDelta / altTarget) * 100 : 0
        const genericDeltas = {
          allDmgDelta: (curStats.all_dmg_ ?? 0) - (altStats.all_dmg_ ?? 0),
          critRateDelta:
            (curStats.uncappedCritRate_ ?? curStats.critRate_ ?? 0) -
            (altStats.uncappedCritRate_ ?? altStats.critRate_ ?? 0),
          critDmgDelta: (curStats.critDMG_ ?? 0) - (altStats.critDMG_ ?? 0),
        }
        buffImpacts[probe.key] = {
          key: probe.key,
          active: true,
          targetDelta,
          targetDeltaPct,
          statDeltas: [
            ...diffEvaluatedStats(curStats, altStats, curCalc, altCalc),
            ...diffExtraBuffStats(curCalc, altCalc, genericDeltas),
          ],
        }
      } else {
        // Preview gain if turning this buff ON vs current OFF
        const targetDelta = altTarget - curTarget
        const targetDeltaPct = curTarget > 0 ? (targetDelta / curTarget) * 100 : 0
        const genericDeltas = {
          allDmgDelta: (altStats.all_dmg_ ?? 0) - (curStats.all_dmg_ ?? 0),
          critRateDelta:
            (altStats.uncappedCritRate_ ?? altStats.critRate_ ?? 0) -
            (curStats.uncappedCritRate_ ?? curStats.critRate_ ?? 0),
          critDmgDelta: (altStats.critDMG_ ?? 0) - (curStats.critDMG_ ?? 0),
        }
        buffImpacts[probe.key] = {
          key: probe.key,
          active: false,
          targetDelta,
          targetDeltaPct,
          statDeltas: [
            ...diffEvaluatedStats(altStats, curStats, altCalc, curCalc),
            ...diffExtraBuffStats(altCalc, curCalc, genericDeltas),
          ],
        }
      }
    }
  }

  let substatPriority: SubstatPriorityItem[] | undefined
  if (params.includeSubstatPriority) {
    let fast: ReturnType<typeof createArtifactStatEvaluator> | undefined
    try {
      const compiled=createArtifactStatEvaluator(params),baseline=compiled.score(params.artifacts)
      if(Number.isFinite(baseline)&&Math.abs(baseline-curTarget)<=Math.max(1e-5,Math.abs(curTarget)*1e-7))fast=compiled
    }catch{ /* Unsupported dynamic branches keep the complete evaluator. */ }
    const stats = fast?.statsFor(params.artifacts)
    substatPriority = AVG_5STAR_SUBSTAT_ROLLS.map(({ stat, rollValue }) => {
      let nextTarget=fast?(fast.dependencies.has(stat)?fast.scoreStats({...stats,[stat]:(stats?.[stat]??0)+toDecimal(rollValue,stat)}):curTarget):NaN
      if(!Number.isFinite(nextTarget))nextTarget=evaluateCharacterBuild({...params,customBuffs:{...params.customBuffs,[stat]:(params.customBuffs?.[stat as keyof CustomBonusBuffs]??0)+rollValue}}).targetValue
      const targetDelta = nextTarget - curTarget
      const targetDeltaPct = curTarget > 0 ? (targetDelta / curTarget) * 100 : 0
      return { stat, rollValue, targetDelta, targetDeltaPct }
    }).sort((a, b) => b.targetDeltaPct - a.targetDeltaPct)
  }

  return {
    stats: curStats,
    targetValue: curTarget,
    targetAvg,
    targetCrit,
    targetNonCrit,
    frameBreakdown: breakdown,
    teammateStats,
    buffImpacts,
    activeInfusion: readActiveInfusion(curCalc),
    effectiveTalents: {
      auto: readTalentLevel(own.char.auto, '0', params.character.talent.auto),
      skill: readTalentLevel(own.char.skill, '0', params.character.talent.skill),
      burst: readTalentLevel(own.char.burst, '0', params.character.talent.burst),
    },
    substatPriority,
  }
}

const REACTION_SPECS: Array<{
  key: string
  trans: string
  q: 'trans' | 'transCrit' | 'swirl'
  ele: ElementKey | 'physical'
  labelChs: string
  labelEn: string
  triggeredBy: Array<ElementKey>
  canCrit?: boolean
}> = [
  { key: 'overloaded', trans: 'overloaded', q: 'trans', ele: 'pyro', labelChs: '超载伤害', labelEn: 'Overloaded DMG', triggeredBy: ['pyro', 'electro'] },
  { key: 'electrocharged', trans: 'electrocharged', q: 'trans', ele: 'electro', labelChs: '感电伤害', labelEn: 'Electro-Charged DMG', triggeredBy: ['electro', 'hydro'] },
  { key: 'superconduct', trans: 'superconduct', q: 'trans', ele: 'cryo', labelChs: '超导伤害', labelEn: 'Superconduct DMG', triggeredBy: ['cryo', 'electro'] },
  { key: 'shattered', trans: 'shattered', q: 'trans', ele: 'physical', labelChs: '碎冰伤害', labelEn: 'Shattered DMG', triggeredBy: ['pyro', 'hydro', 'electro', 'cryo', 'anemo', 'geo', 'dendro'] },
  { key: 'burning', trans: 'burning', q: 'transCrit', ele: 'pyro', labelChs: '燃烧伤害', labelEn: 'Burning DMG', triggeredBy: ['pyro', 'dendro'], canCrit: true },
  { key: 'bloom', trans: 'bloom', q: 'transCrit', ele: 'dendro', labelChs: '绽放伤害', labelEn: 'Bloom DMG', triggeredBy: ['dendro', 'hydro'], canCrit: true },
  { key: 'burgeon', trans: 'burgeon', q: 'transCrit', ele: 'dendro', labelChs: '烈绽放伤害', labelEn: 'Burgeon DMG', triggeredBy: ['pyro', 'dendro', 'hydro'], canCrit: true },
  { key: 'hyperbloom', trans: 'hyperbloom', q: 'transCrit', ele: 'dendro', labelChs: '超绽放伤害', labelEn: 'Hyperbloom DMG', triggeredBy: ['electro', 'dendro', 'hydro'], canCrit: true },
  { key: 'swirl_pyro', trans: 'swirl', q: 'swirl', ele: 'pyro', labelChs: '火扩散伤害', labelEn: 'Pyro Swirl DMG', triggeredBy: ['anemo'] },
  { key: 'swirl_hydro', trans: 'swirl', q: 'swirl', ele: 'hydro', labelChs: '水扩散伤害', labelEn: 'Hydro Swirl DMG', triggeredBy: ['anemo'] },
  { key: 'swirl_electro', trans: 'swirl', q: 'swirl', ele: 'electro', labelChs: '雷扩散伤害', labelEn: 'Electro Swirl DMG', triggeredBy: ['anemo'] },
  { key: 'swirl_cryo', trans: 'swirl', q: 'swirl', ele: 'cryo', labelChs: '冰扩散伤害', labelEn: 'Cryo Swirl DMG', triggeredBy: ['anemo'] },
  { key: 'stellarswirl_anemo', trans: 'stellarswirl', q: 'transCrit', ele: 'anemo', labelChs: '星扩散伤害（风）', labelEn: 'Stellar-Swirl DMG (Anemo)', triggeredBy: ['anemo', 'cryo'], canCrit: true },
  { key: 'stellarswirl_cryo', trans: 'stellarswirl', q: 'transCrit', ele: 'cryo', labelChs: '星扩散伤害（冰）', labelEn: 'Stellar-Swirl DMG (Cryo)', triggeredBy: ['anemo', 'cryo'], canCrit: true },
]

/**
 * Evaluates a GO-style full character damage sheet in one batched pass:
 * - Exact character stats & received team buffs
 * - Moonsign / Lunar independent multipliers
 * - Transformative & Lunar reactions
 * - All character skill/talent/constellation formulas (Avg, Crit, Non-Crit)
 */
export function evaluateFullDamageSheet(params: FullDamageSheetRequest): FullDamageSheetResponse {
  return evaluateFullDamageSheetUsing(params, buildCalculatorForTeam)
}

function evaluateFullDamageSheetUsing(params: FullDamageSheetRequest, calculator: TeamCalculatorBuilder): FullDamageSheetResponse {
  const critMode = params.critMode ?? 'avg'
  const overlayCtx = buildOverlayTeamContext(params)
  const calcAvg = calculator({ ...params, critMode: 'avg' })
  const calcCrit = calculator({ ...params, critMode: 'crit' })
  const calcNonCrit = calculator({ ...params, critMode: 'nonCrit' })
  const curCalc = critMode === 'crit' ? calcCrit : critMode === 'nonCrit' ? calcNonCrit : calcAvg

  const stats = readCalculatorStats(curCalc)
  const { total: targetValue, breakdown } = computeTargetForFrames(
    curCalc,
    params.targetTag,
    overlayCtx,
    params.frames
  )
  const targetAvg =
    critMode === 'avg' ? targetValue : computeTargetForFrames(calcAvg, params.targetTag, overlayCtx, params.frames).total
  const targetCrit =
    critMode === 'crit' ? targetValue : computeTargetForFrames(calcCrit, params.targetTag, overlayCtx, params.frames).total
  const targetNonCrit =
    critMode === 'nonCrit' ? targetValue : computeTargetForFrames(calcNonCrit, params.targetTag, overlayCtx, params.frames).total

  // Received Team Buffs: compare current team stats vs solo self stats
  const receivedTeamBuffs: ReceivedTeamBuffItem[] = []
  if ((params.teammates?.length ?? 0) > 0) {
    const soloCalc = buildCalculatorForTeam({
      character: params.character,
      weapon: params.weapon,
      artifacts: params.artifacts,
      reaction: params.reaction,
      frames: params.frames,
      activeMember: '0',
      teammates: [],
      conditionals: (params.conditionals ?? []).filter(
        (c) => c.src === '0' || (c.src === 'all' && c.sheet !== 'reso')
      ),
      customBuffs: params.customBuffs,
      enemy: params.enemy,
      critMode,
    })
    const soloStats = readCalculatorStats(soloCalc)
    for (const key of ALL_EVAL_STAT_KEYS) {
      const delta = key === 'critRate_'
        ? (stats.uncappedCritRate_ ?? stats.critRate_) - (soloStats.uncappedCritRate_ ?? soloStats.critRate_)
        : (stats[key] ?? 0) - (soloStats[key] ?? 0)
      const threshold = FLAT_STAT_KEYS.has(key) ? 0.05 : 0.0005
      if (Math.abs(delta) >= threshold) {
        receivedTeamBuffs.push({ stat: key, delta })
      }
    }
  }

  // Moonsign / Lunar independent bucket preview
  const lcTriggerSrc = resolveLunarReactionTriggerSrc('lunarcharged', overlayCtx)
  const lcPreview = buildTransformativeLunarNode(
    'lunarcharged',
    overlayCtx.members.find((m) => m.src === lcTriggerSrc)?.level ?? params.character.level,
    overlayCtx,
    lcTriggerSrc,
  )
  const readNum = (node: NumNode) => {
    const v = curCalc.compute(node).val
    return typeof v === 'number' && Number.isFinite(v) ? v : 0
  }
  const moonsignBonus = {
    moonsignCount: overlayCtx.moonsignCount,
    lunarBaseDmg_: readNum(lcPreview.baseDmgNode),
    lunarSpecialDmg_: readNum(lcPreview.specialDmgNode),
    lunarChargedDmg_: readNum(lcPreview.variantDmgNode),
  }

  // Transformative & Lunar reactions
  const mainElement = getGameNames().characters[params.character.key]?.element ?? 'electro'
  const reactions: EvaluatedReactionItem[] = []
  for (const spec of REACTION_SPECS) {
    if (!spec.triggeredBy.includes(mainElement)) continue
    const val = curCalc.compute(
      new Read(
        {
          et: 'own',
          sheet: 'static',
          qt: 'formula',
          q: spec.q,
          trans: spec.trans,
          ele: spec.ele,
          name: spec.key,
        } as Tag,
        undefined
      )
    ).val
    const numVal = typeof val === 'number' && Number.isFinite(val) ? val : 0
    if (numVal > 0) {
      reactions.push({
        key: spec.key,
        labelChs: spec.labelChs,
        labelEn: spec.labelEn,
        element: spec.ele,
        value: numVal,
        canCrit: spec.canCrit,
      })
    }
  }
  if (overlayCtx.moonsignCount >= 1) {
    for (const variant of ['lunarcharged','lunarcrystallize'] as const) {
      const triggerSrc = resolveLunarReactionTriggerSrc(variant, overlayCtx)
      const trigger = overlayCtx.members.find((m) => m.src === triggerSrc)
      const triggerEle = trigger?.element ?? mainElement
      if (!(variant === 'lunarcharged' ? ['hydro','electro'] : ['hydro','geo']).includes(triggerEle)) continue
      const value = readNum(buildTransformativeLunarNode(
        variant,
        trigger?.level ?? params.character.level,
        overlayCtx,
        triggerSrc,
      ).dmgNode)
      reactions.push({key:variant,labelChs:variant === 'lunarcharged' ? '月感电反应伤害' : '月笼伤害（月结晶反应）',
        labelEn:variant === 'lunarcharged' ? 'Lunar-Charged DMG' : 'Moondrift DMG (Lunar-Crystallize)',
        element:variant === 'lunarcharged' ? 'electro' : 'geo',value,canCrit:true})
    }
  }

  // All character formulas (Normal / Charged / Plunging / Skill / Burst / Passive & Constellations)
  const charFormulas = listCharacterFormulas(params.character.key).filter((f) => f.category === 'character' && f.sheet !== 'reaction')
  const mainConstellation = params.character.constellation
  const formulas: EvaluatedFormulaItem[] = []
  for (const f of charFormulas) {
    const node = buildTargetFormulaNode(f.tag, overlayCtx)
    const vAvg = calcAvg.compute(node).val
    const vCrit = calcCrit.compute(node).val
    const vNon = calcNonCrit.compute(node).val
    const avg = typeof vAvg === 'number' && Number.isFinite(vAvg) ? vAvg : 0
    const crit = typeof vCrit === 'number' && Number.isFinite(vCrit) ? vCrit : 0
    const nonCrit = typeof vNon === 'number' && Number.isFinite(vNon) ? vNon : 0
    if (avg <= 0 && crit <= 0 && nonCrit <= 0) continue
    const value = critMode === 'crit' ? crit : critMode === 'nonCrit' ? nonCrit : avg
    formulas.push({
      id: f.id,
      sheet: f.sheet,
      name: f.name,
      dim: f.dim,
      group: f.group,
      element: formulaDisplayElement(f,readActiveInfusion(curCalc)),
      avg,
      crit,
      nonCrit,
      value,
      isSpecialReaction: Boolean(getSpecialReactionSkillSpec(f.tag, mainConstellation)),
      specialReaction: getSpecialReactionSkillSpec(f.tag, mainConstellation),
    })
  }

  return {
    stats,
    receivedTeamBuffs,
    moonsignBonus,
    reactions,
    formulas,
    targetValue,
    targetAvg,
    targetCrit,
    targetNonCrit,
    frameBreakdown: breakdown,
    activeInfusion: readActiveInfusion(curCalc),
  }
}

export interface CustomConstraintInput {
  id: string
  tag: Tag
  value: number
  isMax: boolean
  label?: string
}

export interface OptimizeArtifactsRequest {
  character: ICharacter
  weapon: ICachedWeapon
  allArtifacts: readonly ICachedArtifact[]
  targetTag: Tag
  reaction?: ReactionMode
  /** Optional Multi-Opt rotation frames; when non-empty, optimizes weighted total rotation DMG */
  frames?: readonly MultiOptFrame[]
  activeMember?: '0' | '1' | '2' | '3'
  teammates?: readonly TeammateInput[]
  conditionals?: readonly ConditionalInput[]
  customBuffs?: CustomBonusBuffs
  enemy?: EnemyConfig
  critMode?: 'avg' | 'crit' | 'nonCrit'
  setFilter2?: ArtifactSetKey[]
  setFilter4?: ArtifactSetKey[]
  allowRainbow?: boolean
  allow2pc?: boolean
  allow4pc?: boolean
  allowRainbow3?: boolean
  allowRainbow5?: boolean
  mainStatFilters?: Partial<Record<ArtifactSlotKey, MainStatKey[]>>
  statFilters?: Array<Omit<PandoStatFilter, 'disabled'>>
  customConstraints?: readonly CustomConstraintInput[]
  maxThreads?: number
  minLevel?: number
  minRarity?: number
  excludeArtifactIds?: readonly string[]
  excludeLocked?: boolean
  excludeEquippedByOthers?: boolean
  /** Exclude artifacts currently equipped by teammates in `req.teammates` (default: true, matching GO) */
  excludeTeammateArtifacts?: boolean
  /** Exclude artifacts currently equipped by specific characters regardless of team membership */
  excludeCharKeys?: readonly CharacterKey[]
  topN?: number
  maxPerSlot?: number
}

export interface OptimizedBuildEntry {
  rank: number
  targetValue: number
  deltaPercent: number | null
  weaponId: string
  artifactIds: Record<ArtifactSlotKey, string>
  setCounts: Partial<Record<ArtifactSetKey, number>>
  stats: EvaluatedStats
}

export interface OptimizeArtifactsResponse {
  builds: OptimizedBuildEntry[]
  baselineValue: number | null
  progress: Progress
  cancelled: boolean
  elapsedMs: number
}

export interface OptimizeWorkItem {
  ids: string[][]
  count: number
}

export interface OptimizeRawBuild {
  ids: string[]
  value: number
}

export interface OptimizeShardPlan {
  /** Batch-only exact detached-problem identity; absent in regular IPC plans. */
  equivalenceKey?: string
  /** Batch-only (parametric): exact target value of a raw build, without the full stats evaluation. */
  exactValue?: (ids: readonly string[]) => number
  /**
   * Batch-only (parametric, fast plan): exact target value = searchScale * search value. Belongs to
   * this plan, not to a search it may share with other plans through `equivalenceKey`.
   */
  searchScale?: number
  emptyResponse?: OptimizeArtifactsResponse
  t0: number
  topN: number
  baselineValue: number | null
  activeFrames?: readonly MultiOptFrame[]
  artByIdEntries: Array<[string, ICachedArtifact]>
  pruned: {
    nodes: ReturnType<typeof prune>['nodes']
    minimum: number[]
    candidates: Candidate<string>[][]
  }
  works: OptimizeWorkItem[]
  fastPlan?: FastSetSearchPlan
  totalUnpruned: number
  initialRemaining: number
  initialSkipped: number
}

// ResolvedSetPrefs & resolveArtifactSetPrefs are re-exported from ./PureHelpers above.

export function isArtifactComboAllowedBySetPrefs(
  sets: readonly ArtifactSetKey[],
  prefs: ResolvedSetPrefs
): boolean {
  const counts = new Map<ArtifactSetKey, number>()
  for (const s of sets) {
    counts.set(s, (counts.get(s) ?? 0) + 1)
  }
  const setsWith4Plus: ArtifactSetKey[] = []
  const setsWith2Or3: ArtifactSetKey[] = []
  for (const [s, c] of counts.entries()) {
    if (c >= 4) setsWith4Plus.push(s)
    else if (c >= 2) setsWith2Or3.push(s)
  }

  if (setsWith4Plus.length === 1) {
    if (!prefs.allow4pc) return false
    return prefs.setFilter4.length === 0 || prefs.setFilter4.includes(setsWith4Plus[0]!)
  }

  if (setsWith2Or3.length === 2) {
    if (!prefs.allow2pc) return false
    if (prefs.setFilter2.length === 0) return true
    if ((prefs.setFilter2.length === 1 && prefs.setFilter4.length === 0)) {
      return setsWith2Or3.some((s) => s === prefs.setFilter2[0])
    }
    return setsWith2Or3.every((s) => prefs.setFilter2.includes(s))
  }

  if (setsWith2Or3.length === 1) {
    if (!prefs.allow2pc || !prefs.allowRainbow3) return false
    return prefs.setFilter2.length === 0 || prefs.setFilter2.includes(setsWith2Or3[0]!)
  }

  return prefs.allowRainbow5
}

/** Sets whose counts appear in the detached objective/constraints (before shape validity). */
function collectDetachedArtifactSetKeys(
  nodes: readonly unknown[],
  artSetKeySet: ReadonlySet<string>,
): Set<ArtifactSetKey> {
  const found = new Set<ArtifactSetKey>()
  const seen = new Set<unknown>()
  const visit = (value: unknown): void => {
    if (!value || typeof value !== 'object' || seen.has(value)) return
    seen.add(value)
    const n = value as { op?: string; tag?: { q?: string }; x?: unknown[]; br?: unknown[] }
    if (n.op === 'read' && typeof n.tag?.q === 'string' && artSetKeySet.has(n.tag.q)) {
      found.add(n.tag.q as ArtifactSetKey)
    }
    for (const child of [...(n.x ?? []), ...(n.br ?? [])]) visit(child)
  }
  for (const node of nodes) visit(node)
  return found
}

/**
 * Build disjoint allowlists for 4pc / 2pc branches.
 * When `relevantSets` is provided and the user has no explicit set filters, sets
 * that never appear in the detached objective collapse into one filler class so
 * default allow2pc does not explode into C(S,2) × layout works.
 */
function buildArtifactSetFilters(
  weaponIds: readonly string[],
  artsBySlot: Record<ArtifactSlotKey, ICachedArtifact[]>,
  prefs: ResolvedSetPrefs,
  relevantSets?: ReadonlySet<ArtifactSetKey>,
): Set<string>[] {
  const slots = allArtifactSlotKeys
  const idBySlot = objKeyMap(slots, (slot) => {
    const map = new Map<ArtifactSetKey, string[]>()
    for (const a of artsBySlot[slot]) {
      const list = map.get(a.setKey) ?? []
      list.push(a.id)
      map.set(a.setKey, list)
    }
    return map
  })
  const allSetsPresent = Array.from(
    new Set(slots.flatMap((slot) => Array.from(idBySlot[slot].keys())))
  )
  const allowed4Sets = allSetsPresent.filter(
    (s) => prefs.setFilter4.length === 0 || prefs.setFilter4.includes(s)
  )
  const allowed2Sets = allSetsPresent.filter(
    (s) => prefs.setFilter2.length === 0 || prefs.setFilter2.includes(s)
  )
  const allowed2SetLookup = new Set(allowed2Sets)
  const out: Set<string>[] = []

  const idsNotIn = (slot: ArtifactSlotKey, excluded: ReadonlySet<ArtifactSetKey>): string[] => {
    const res: string[] = []
    for (const [s, ids] of idBySlot[slot].entries()) {
      if (!excluded.has(s)) res.push(...ids)
    }
    return res
  }
  const idsOfSets = (slot: ArtifactSlotKey, sets: ReadonlySet<ArtifactSetKey>): string[] => {
    const res: string[] = []
    for (const s of sets) {
      const ids = idBySlot[slot].get(s)
      if (ids) res.push(...ids)
    }
    return res
  }
  const slotHasAny = (slot: ArtifactSlotKey, sets: ReadonlySet<ArtifactSetKey>) =>
    [...sets].some((s) => idBySlot[slot].has(s))

  const canCollapse =
    Boolean(relevantSets) &&
    prefs.setFilter2.length === 0 &&
    prefs.setFilter4.length === 0
  const relevant = canCollapse
    ? new Set(allSetsPresent.filter((s) => relevantSets!.has(s)))
    : null
  const irrelevant = canCollapse
    ? new Set(allSetsPresent.filter((s) => !relevant!.has(s)))
    : null

  // A filler pool spans several actual sets. Combining it with named branches
  // creates overlapping work universes; repeated builds then consume the
  // solver's Top-N slots before final deduplication. Use one complete universe
  // instead. The independent setValidityNode still enforces the exact allowed
  // shapes, and the normal shard splitter can parallelize this single work.
  if (irrelevant && irrelevant.size > 0) {
    return [new Set([...weaponIds, ...slots.flatMap(slot => artsBySlot[slot].map(a => a.id))])]
  }

  const pushFourPiece = (set4: ArtifactSetKey) => {
    if (slots.every((s) => idBySlot[s].has(set4))) {
      out.push(new Set([...weaponIds, ...slots.flatMap((s) => idBySlot[s].get(set4)!)]))
    }
    const exSet = new Set<ArtifactSetKey>([set4])
    for (let offIdx = 0; offIdx < slots.length; offIdx++) {
      const offSlot = slots[offIdx]!
      const otherSlots = slots.filter((_, idx) => idx !== offIdx)
      if (!otherSlots.every((s) => idBySlot[s].has(set4))) continue
      const offIds = idsNotIn(offSlot, exSet)
      if (offIds.length === 0) continue
      out.push(
        new Set([
          ...weaponIds,
          ...otherSlots.flatMap((s) => idBySlot[s].get(set4)!),
          ...offIds,
        ])
      )
    }
  }

  const pushNamedPair = (a: ArtifactSetKey, b: ArtifactSetKey) => {
    const exBoth = new Set<ArtifactSetKey>([a, b])
    for (let offIdx = 0; offIdx < slots.length; offIdx++) {
      const offSlot = slots[offIdx]!
      const offIds = idsNotIn(offSlot, exBoth)
      if (offIds.length === 0) continue
      const rem = slots.filter((_, idx) => idx !== offIdx)
      for (let i = 0; i < rem.length; i++) {
        for (let j = i + 1; j < rem.length; j++) {
          const aSlots = [rem[i]!, rem[j]!]
          const bSlots = rem.filter((_, idx) => idx !== i && idx !== j)
          if (
            aSlots.every((s) => idBySlot[s].has(a)) &&
            bSlots.every((s) => idBySlot[s].has(b))
          ) {
            out.push(
              new Set([
                ...weaponIds,
                ...aSlots.flatMap((s) => idBySlot[s].get(a)!),
                ...bSlots.flatMap((s) => idBySlot[s].get(b)!),
                ...offIds,
              ])
            )
          }
        }
      }
    }
    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        const twoSlots = [slots[i]!, slots[j]!]
        const threeSlots = slots.filter((_, idx) => idx !== i && idx !== j)
        if (
          threeSlots.every((s) => idBySlot[s].has(a)) &&
          twoSlots.every((s) => idBySlot[s].has(b))
        ) {
          out.push(
            new Set([
              ...weaponIds,
              ...threeSlots.flatMap((s) => idBySlot[s].get(a)!),
              ...twoSlots.flatMap((s) => idBySlot[s].get(b)!),
            ])
          )
        }
        if (
          twoSlots.every((s) => idBySlot[s].has(a)) &&
          threeSlots.every((s) => idBySlot[s].has(b))
        ) {
          out.push(
            new Set([
              ...weaponIds,
              ...twoSlots.flatMap((s) => idBySlot[s].get(a)!),
              ...threeSlots.flatMap((s) => idBySlot[s].get(b)!),
            ])
          )
        }
      }
    }
  }

  /** One named set + a filler pool of objective-irrelevant sets. */
  const pushNamedPlusPool = (named: ArtifactSetKey, pool: ReadonlySet<ArtifactSetKey>) => {
    if (pool.size === 0) return
    for (let offIdx = 0; offIdx < slots.length; offIdx++) {
      const offSlot = slots[offIdx]!
      const offIds = idsNotIn(offSlot, new Set<ArtifactSetKey>([named]))
      if (offIds.length === 0) continue
      const rem = slots.filter((_, idx) => idx !== offIdx)
      for (let i = 0; i < rem.length; i++) {
        for (let j = i + 1; j < rem.length; j++) {
          const namedSlots = [rem[i]!, rem[j]!]
          const poolSlots = rem.filter((_, idx) => idx !== i && idx !== j)
          if (
            namedSlots.every((s) => idBySlot[s].has(named)) &&
            poolSlots.every((s) => slotHasAny(s, pool))
          ) {
            out.push(
              new Set([
                ...weaponIds,
                ...namedSlots.flatMap((s) => idBySlot[s].get(named)!),
                ...poolSlots.flatMap((s) => idsOfSets(s, pool)),
                ...offIds,
              ])
            )
          }
          if (
            poolSlots.every((s) => idBySlot[s].has(named)) &&
            namedSlots.every((s) => slotHasAny(s, pool))
          ) {
            out.push(
              new Set([
                ...weaponIds,
                ...poolSlots.flatMap((s) => idBySlot[s].get(named)!),
                ...namedSlots.flatMap((s) => idsOfSets(s, pool)),
                ...offIds,
              ])
            )
          }
        }
      }
    }
    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        const twoSlots = [slots[i]!, slots[j]!]
        const threeSlots = slots.filter((_, idx) => idx !== i && idx !== j)
        if (
          threeSlots.every((s) => idBySlot[s].has(named)) &&
          twoSlots.every((s) => slotHasAny(s, pool))
        ) {
          out.push(
            new Set([
              ...weaponIds,
              ...threeSlots.flatMap((s) => idBySlot[s].get(named)!),
              ...twoSlots.flatMap((s) => idsOfSets(s, pool)),
            ])
          )
        }
        if (
          twoSlots.every((s) => idBySlot[s].has(named)) &&
          threeSlots.every((s) => slotHasAny(s, pool))
        ) {
          out.push(
            new Set([
              ...weaponIds,
              ...twoSlots.flatMap((s) => idBySlot[s].get(named)!),
              ...threeSlots.flatMap((s) => idsOfSets(s, pool)),
            ])
          )
        }
      }
    }
  }

  // 1. 4-piece: 5 (AAAAA) & 4+1 (AAAAR)
  if (prefs.allow4pc) {
    const sets4 = canCollapse ? [...relevant!] : allowed4Sets
    for (const set4 of sets4) pushFourPiece(set4)
    // Irrelevant 4pc shapes share one ID universe; setValidityNode still requires a real 4pc.
    if (canCollapse && irrelevant && irrelevant.size > 0 && slots.some((s) => slotHasAny(s, irrelevant))) {
      out.push(
        new Set([
          ...weaponIds,
          ...slots.flatMap((s) => [...idsOfSets(s, irrelevant), ...idsNotIn(s, irrelevant)]),
        ])
      )
    }
  }

  // 2. Two 2-piece: 2+2+1 (AABBC) & 3+2 (AAABB / AABBB)
  if (prefs.allow2pc) {
    if (canCollapse && relevant && irrelevant) {
      const relList = [...relevant]
      for (let i = 0; i < relList.length; i++) {
        for (let j = i + 1; j < relList.length; j++) {
          pushNamedPair(relList[i]!, relList[j]!)
        }
      }
      for (const named of relList) pushNamedPlusPool(named, irrelevant)
      // All filler↔filler 2pc shapes share one work; validity keeps distinct 2+2 pairs.
      if (irrelevant.size >= 2) {
        out.push(
          new Set([
            ...weaponIds,
            ...slots.flatMap((s) => [...idsOfSets(s, irrelevant), ...idsNotIn(s, irrelevant)]),
          ])
        )
      }
    } else {
      const validPairs: Array<[ArtifactSetKey, ArtifactSetKey]> = []
      for (let i = 0; i < allSetsPresent.length; i++) {
        for (let j = i + 1; j < allSetsPresent.length; j++) {
          const a = allSetsPresent[i]!
          const b = allSetsPresent[j]!
          const pairOk =
            prefs.setFilter2.length === 0
              ? true
              : (prefs.setFilter2.length === 1 && prefs.setFilter4.length === 0)
                ? allowed2SetLookup.has(a) || allowed2SetLookup.has(b)
                : allowed2SetLookup.has(a) && allowed2SetLookup.has(b)
          if (pairOk) validPairs.push([a, b])
        }
      }
      for (const [a, b] of validPairs) pushNamedPair(a, b)
    }
  }

  return out
}

interface PreparedArtifactInventory {
  artsBySlot: Record<ArtifactSlotKey, ICachedArtifact[]>
  artByIdEntries: Array<[string, ICachedArtifact]>
  candidates: Candidate<string>[][]
  /** Shared across every scenario that hits this inventory: never mutate. */
  currentEquipped: ICachedArtifact[]
  currentEquippedIds: string[] | undefined
  slotArtSets: Array<Array<{ id: string; setKey: string }>>
  setsPresent: ArtifactSetKey[]
}
export interface OptimizePreparationCache {
  inventories: WeakMap<readonly ICachedArtifact[], Map<string, PreparedArtifactInventory>>
  searches: Map<string, Pick<OptimizeShardPlan, 'pruned' | 'works' | 'fastPlan' | 'totalUnpruned' | 'initialRemaining' | 'initialSkipped'>>
  hits: number
}
export function createOptimizePreparationCache(): OptimizePreparationCache {
  return { inventories: new WeakMap(), searches: new Map(), hits: 0 }
}
function prepareArtifactInventory(req: OptimizeArtifactsRequest): PreparedArtifactInventory {
  const charLoc = charKeyToLocCharKey(req.character.key)
  const minLevel = req.minLevel ?? 0
  const minRarity = req.minRarity ?? 4
  const excludeLocked = req.excludeLocked ?? false
  const excludeEquippedByOthers = req.excludeEquippedByOthers ?? true
  const excludeTeammates = req.excludeTeammateArtifacts ?? true
  const teammateLocSet = new Set(
    (req.teammates ?? [])
      .map((m) => charKeyToLocCharKey(m.character.key))
      .filter((loc) => loc !== charLoc)
  )
  const excludeCharLocSet = new Set(
    (req.excludeCharKeys ?? [])
      .map((ck) => charKeyToLocCharKey(ck))
      .filter((loc) => loc !== charLoc)
  )
  const excludeArtIdSet = new Set(req.excludeArtifactIds ?? [])
  const artsBySlot = objKeyMap(allArtifactSlotKeys, () => [] as ICachedArtifact[])
  for (const art of req.allArtifacts) {
    if (excludeArtIdSet.has(art.id)) continue
    if (art.level < minLevel) continue
    if (art.rarity < minRarity) continue
    if (excludeLocked && art.lock && art.location !== charLoc) continue
    if (excludeEquippedByOthers && art.location && art.location !== charLoc) continue
    if (excludeTeammates && art.location && teammateLocSet.has(art.location)) continue
    if (art.location && excludeCharLocSet.has(art.location)) continue
    const allowedMains = req.mainStatFilters?.[art.slotKey]
    if (allowedMains && allowedMains.length > 0 && !allowedMains.includes(art.mainStatKey)) {
      continue
    }
    artsBySlot[art.slotKey].push(art)
  }

  if (req.maxPerSlot && req.maxPerSlot > 0) {
    for (const slot of allArtifactSlotKeys) {
      if (artsBySlot[slot].length > req.maxPerSlot) {
        artsBySlot[slot] = artsBySlot[slot]
          .slice()
          .sort((a, b) => b.level - a.level || b.rarity - a.rarity)
          .slice(0, req.maxPerSlot)
      }
    }
  }

  const artByIdEntries: Array<[string, ICachedArtifact]> = []
  for (const slot of allArtifactSlotKeys) {
    for (const a of artsBySlot[slot]) artByIdEntries.push([a.id, a])
  }

  const candidates = allArtifactSlotKeys.map((slot) =>
      artsBySlot[slot].map((art) => {
        const cand: Record<string, string | number> = {
          id: art.id,
          [art.mainStatKey]: getMainStatValue(art.mainStatKey, art.rarity, art.level),
          [art.setKey]: 1,
        }
        for (const sub of art.substats) {
          if (!sub.key || sub.key === (art.mainStatKey as string)) continue
          const val = toDecimal(sub.accurateValue || sub.value, sub.key as SubstatKey)
          cand[sub.key] = (typeof cand[sub.key] === 'number' ? (cand[sub.key] as number) : 0) + val
        }
        return cand as Candidate<string>
      })
    )
  const currentEquipped = req.allArtifacts.filter((a) => a.location === charLoc)
  return {
    artsBySlot,
    artByIdEntries,
    candidates,
    currentEquipped,
    currentEquippedIds: currentEquipped.length === 5
      ? allArtifactSlotKeys.map((slot) => currentEquipped.find((a) => a.slotKey === slot)?.id ?? '')
      : undefined,
    slotArtSets: allArtifactSlotKeys.map((slot) => artsBySlot[slot].map((a) => ({ id: a.id, setKey: a.setKey }))),
    setsPresent: Array.from(new Set(allArtifactSlotKeys.flatMap((slot) => artsBySlot[slot].map((a) => a.setKey)))),
  }
}

export interface OptimizeWarmStartInput {
  nodes: OptimizeShardPlan['pruned']['nodes']
  minimum: number[]
  candidates: Candidate<string>[][]
}
export interface OptimizeSearchOptions {
  /** Caller-proven feasible objective; no approximate or unverified bound. */
  objectiveLowerBound?: number
  warmStart?: (input: OptimizeWarmStartInput) => OptimizeRawBuild | undefined
  onWarmStart?: (build: OptimizeRawBuild) => void
  coalesceCandidates?: (input: OptimizeWarmStartInput) => { candidates: Candidate<string>[][]; expand: (ids: string[]) => string[] }
  foldChannels?: (input: OptimizeWarmStartInput) => OptimizeWarmStartInput
  solveCartesian?: (input: OptimizeWarmStartInput, callbacks: Parameters<typeof runOptimizeWorksChunk>[1]) => ReturnType<typeof runOptimizeWorksChunk>
  onStage?: (stage: 'prepare' | 'seed' | 'prune' | 'search') => void
  /** Internal batch-investment flags: skip unused baseline/legacy prune when fastPlan handles search. */
  skipBaseline?: boolean
  skipLegacyPruneWhenFast?: boolean
  normalizePositiveScalar?: boolean
  /** Prototype: share one detached graph across scenarios that differ only in member constellation/refinement. */
  parametric?: ParametricPrepCache
}
const inventoryArrayIds = new WeakMap<readonly ICachedArtifact[], number>()
let nextInventoryArrayId = 1
function getInventoryArrayId(allArtifacts: readonly ICachedArtifact[]): number {
  let id = inventoryArrayIds.get(allArtifacts)
  if (id === undefined) {
    id = nextInventoryArrayId++
    inventoryArrayIds.set(allArtifacts, id)
  }
  return id
}
export function prepareOptimizeShardPlan(req: OptimizeArtifactsRequest, cache?: OptimizePreparationCache, options?: OptimizeSearchOptions): OptimizeShardPlan {
  options?.onStage?.('prepare')
  const t0 = Date.now()
  const charLoc = charKeyToLocCharKey(req.character.key)
  const minLevel = req.minLevel ?? 0
  const minRarity = req.minRarity ?? 4
  const excludeLocked = req.excludeLocked ?? false
  const excludeEquippedByOthers = req.excludeEquippedByOthers ?? true
  const excludeTeammates = req.excludeTeammateArtifacts ?? true
  const teammateLocSet = new Set(
    (req.teammates ?? [])
      .map((m) => charKeyToLocCharKey(m.character.key))
      .filter((loc) => loc !== charLoc)
  )
  const excludeCharLocSet = new Set(
    (req.excludeCharKeys ?? [])
      .map((ck) => charKeyToLocCharKey(ck))
      .filter((loc) => loc !== charLoc)
  )
  const topN = Math.max(1, Math.min(50, req.topN ?? 10))
  const activeFrames = req.frames && req.frames.length > 0 ? req.frames : undefined

  const inventoryKey = JSON.stringify([charLoc, minLevel, minRarity, excludeLocked, excludeEquippedByOthers, excludeTeammates,
    [...teammateLocSet], [...excludeCharLocSet], req.excludeArtifactIds, req.mainStatFilters, req.maxPerSlot])
  let cacheForInventory = cache?.inventories.get(req.allArtifacts)
  let inventory = cacheForInventory?.get(inventoryKey)
  if (!inventory) {
    inventory = prepareArtifactInventory(req)
    if (cache) {
      if (!cacheForInventory) { cacheForInventory = new Map(); cache.inventories.set(req.allArtifacts, cacheForInventory) }
      cacheForInventory.set(inventoryKey, inventory)
    }
  } else if (cache) cache.hits++
  const { artsBySlot, artByIdEntries, currentEquipped } = inventory

  let baselineValue: number | null = null
  if (currentEquipped.length > 0 && !options?.skipBaseline) {
    baselineValue = evaluateCharacterBuild({
      character: req.character,
      weapon: req.weapon,
      artifacts: currentEquipped,
      targetTag: req.targetTag,
      reaction: req.reaction,
      frames: activeFrames,
      activeMember: req.activeMember,
      teammates: req.teammates,
      conditionals: req.conditionals,
      customBuffs: req.customBuffs,
      enemy: req.enemy,
      critMode: req.critMode,
    }).targetValue
  }

  const overlayCtx = buildOverlayTeamContext({
    character: req.character,
    weapon: req.weapon,
    teammates: req.teammates,
    activeMember: req.activeMember,
    conditionals: req.conditionals,
    customBuffs: req.customBuffs,
  })

  const teamParams: TeamCalculatorParams = {
    character: req.character,
    weapon: req.weapon,
    artifacts: [],
    reaction: req.reaction,
    frames: activeFrames,
    activeMember: req.activeMember,
    teammates: req.teammates,
    conditionals: req.conditionals,
    customBuffs: req.customBuffs,
    enemy: req.enemy,
    critMode: req.critMode,
  }

  const solverFrames = activeFrames
    ? activeFrames.map((f) => ({ tag: f.tag, multiplier: Math.max(0, Number(f.multiplier) || 0) }))
    : [{ tag: req.targetTag, multiplier: 1 }]

  const setPrefs = resolveArtifactSetPrefs(req)
  const statFilters = req.statFilters ?? []

  if (!setPrefs.allow4pc && !setPrefs.allow2pc && !setPrefs.allowRainbow5) {
    return {
      emptyResponse: {
        builds: [],
        baselineValue,
        progress: { computed: 0, failed: 0, skipped: 0, remaining: 0, total: 0 },
        cancelled: false,
        elapsedMs: Date.now() - t0,
      },
      t0,
      topN,
      baselineValue,
      activeFrames,
      artByIdEntries,
      pruned: { nodes: [], minimum: [], candidates: [] },
      works: [],
      totalUnpruned: 0,
      initialRemaining: 0,
      initialSkipped: 0,
    }
  }

  const candidates: Candidate<string>[][] = [
    [
      {
        id: req.weapon.id,
        lvl: sanitizeWeaponForFormula(req.weapon).level,
        ascension: sanitizeWeaponForFormula(req.weapon).ascension,
        refinement: req.weapon.refinement,
        [req.weapon.key as WeaponKey]: 1,
      } as Candidate<string>,
    ],
    ...inventory.candidates,
  ]

  if (!buildCount(candidates)) {
    return {
      emptyResponse: {
        builds: [],
        baselineValue,
        progress: { computed: 0, failed: 0, skipped: 0, remaining: 0, total: 0 },
        cancelled: false,
        elapsedMs: Date.now() - t0,
      },
      t0,
      topN,
      baselineValue,
      activeFrames,
      artByIdEntries,
      pruned: { nodes: [], minimum: [], candidates: [] },
      works: [],
      totalUnpruned: 0,
      initialRemaining: 0,
      initialSkipped: 0,
    }
  }

  const betaPack = getRegisteredBetaPack()
  const artSetKeySet = new Set<string>([
    ...allArtifactSetKeys,
    ...(betaPack?.manifest.artifactSets ?? []),
  ])
  const weaponKeySet = new Set<string>([
    ...allWeaponKeys,
    ...(betaPack?.manifest.weapons ?? []),
  ])

  const targetExpr: NumNode =
    solverFrames.length === 1 && !activeFrames
      ? buildTargetFormulaNode(solverFrames[0]!.tag, overlayCtx)
      : sum(
          ...solverFrames.map((frame, i) =>
            prod(
              frame.multiplier,
              buildTargetFormulaNode(frame.tag, overlayCtx, `preset${i}` as Preset)
            )
          )
        )

  const customConstraints = req.customConstraints ?? []
  const undetachedNodes: NumNode[] = [
    targetExpr,
    ...statFilters.map(({ tag, isMax }) => {
      const newTag: Tag = {
        ...StatFilterTagToTag(tag),
        src: '0',
        ...(activeFrames ? { preset: 'preset0' as Preset } : {}),
      }
      return isMax ? prod(-1, new Read(newTag, undefined)) : new Read(newTag, undefined)
    }),
    ...customConstraints.map((c) => {
      const node = buildTargetFormulaNode(c.tag, overlayCtx)
      return c.isMax ? prod(-1, node) : node
    }),
  ]

  const solverDynTag = (tag: Tag): Tag | undefined => {
    if (tag['src'] !== '0') return undefined
    if (tag['et'] !== 'own') return undefined

    if (tag['sheet'] === 'dyn' && tag['qt'] === 'premod') {
      return { q: tagToStat(tag) }
    }
    if (tag['q'] === 'count' && artSetKeySet.has(tag['sheet'] as string)) {
      return { q: tag['sheet']! }
    }
    if (
      tag['qt'] === 'weapon' &&
      ['lvl', 'ascension', 'refinement'].includes(tag['q'] as string)
    ) {
      return { q: tag['q']! }
    }
    if (tag['q'] === 'count' && weaponKeySet.has(tag['sheet'] as string)) {
      return { q: tag['sheet']! }
    }
    return undefined
  }
  const teamEntries = buildTeamEntries(teamParams)
  const parametricFold = options?.parametric ? parametricDetach(teamEntries, undetachedNodes, solverDynTag, options.parametric) : undefined
  const detachedNodes: NumTagFree[] = parametricFold
    ? parametricFold.nodes.slice()
    : detach(undetachedNodes, fastCompatibleCalculatorWithEntries(teamEntries).withTag({ src: '0' }), solverDynTag)

  const EPSILON = 1e-7
  const baseMinimum = [
    Number.NEGATIVE_INFINITY,
    ...statFilters.map(({ value, isMax }) => (isMax ? value * -1 : value) - EPSILON),
    ...customConstraints.map((c) => (c.isMax ? -c.value : c.value) - EPSILON),
  ]

  const fastEligible = !options?.solveCartesian && !options?.foldChannels && !options?.coalesceCandidates
  const fastFirst = !!options?.skipLegacyPruneWhenFast && fastEligible
  let foldKey: string | undefined
  if (fastFirst && options) {
    options.onStage?.('prune')
    // Parametric prototype: identical detached problems share one plan before the costly set specialization.
    // detachedNodes holds only the objective and constraints here; set validity is appended below.
    foldKey = options.parametric
      ? (parametricFold?.key ?? 'J' + parametricJsonKey(detachedNodes)) + ' ' + parametricJsonKey(
          [getInventoryArrayId(req.allArtifacts), inventoryKey, baseMinimum, options.objectiveLowerBound ?? null,
            candidates[0], setPrefs, topN, currentEquipped.map((a) => a.id), options.normalizePositiveScalar ?? false])
      : undefined
    const foldHit = foldKey ? options.parametric!.plans.get(foldKey) : undefined
    if (foldHit) {
      options.parametric!.stats.planHits++
      return { ...(foldHit as unknown as Omit<OptimizeShardPlan, "t0" | "topN" | "baselineValue" | "activeFrames" | "artByIdEntries">), t0, topN, baselineValue, activeFrames, artByIdEntries }
    }
  }

  const { setsPresent } = inventory
  const countNodeBySet = new Map<ArtifactSetKey, NumNode>(
    setsPresent.map((s) => [s, read({ q: s }, 'sum')])
  )
  const allowed4Present = setsPresent.filter(
    (s) => setPrefs.setFilter4.length === 0 || setPrefs.setFilter4.includes(s)
  )
  const allowed2Present = setsPresent.filter(
    (s) => setPrefs.setFilter2.length === 0 || setPrefs.setFilter2.includes(s)
  )

  const is4pcShapeNode =
    setsPresent.length > 0
      ? sum(...setsPresent.map((s) => cmpGE(countNodeBySet.get(s)!, 4, 1, 0)))
      : constant(0)
  const hasValid4Node =
    setPrefs.allow4pc && allowed4Present.length > 0
      ? max(...allowed4Present.map((s) => cmpGE(countNodeBySet.get(s)!, 4, 1, 0)))
      : constant(0)
  const valid4ShapeNode = setPrefs.allow4pc
    ? cmpEq(is4pcShapeNode, 1, hasValid4Node, 0)
    : constant(0)

  const count2Or3AllNode =
    setsPresent.length > 0
      ? sum(
          ...setsPresent.map((s) =>
            cmpGE(countNodeBySet.get(s)!, 2, cmpLE(countNodeBySet.get(s)!, 3, 1, 0), 0)
          )
        )
      : constant(0)
  const count2Or3AllowedNode =
    allowed2Present.length > 0
      ? sum(
          ...allowed2Present.map((s) =>
            cmpGE(countNodeBySet.get(s)!, 2, cmpLE(countNodeBySet.get(s)!, 3, 1, 0), 0)
          )
        )
      : constant(0)
  const valid2x2ShapeNode = setPrefs.allow2pc
    ? cmpEq(
        count2Or3AllNode,
        2,
        (setPrefs.setFilter2.length === 1 && setPrefs.setFilter4.length === 0)
          ? cmpGE(count2Or3AllowedNode, 1, 1, 0)
          : cmpEq(count2Or3AllowedNode, 2, 1, 0),
        0
      )
    : constant(0)

  const validRainbow3ShapeNode =
    setPrefs.allow2pc && setPrefs.allowRainbow3
      ? cmpEq(is4pcShapeNode, 0, cmpEq(count2Or3AllNode, 1, cmpEq(count2Or3AllowedNode, 1, 1, 0), 0), 0)
      : constant(0)
  const validRainbow5ShapeNode = setPrefs.allowRainbow5
    ? cmpEq(is4pcShapeNode, 0, cmpEq(count2Or3AllNode, 0, 1, 0), 0)
    : constant(0)

  // Objective-relevant sets are collected from these nodes (before shape validity injects every
  // present set) only where needed, after the fast path: plan-cache hits never need them.
  const baseDetachedNodes = detachedNodes.slice()

  const setValidityNode = sum(
    valid4ShapeNode,
    valid2x2ShapeNode,
    validRainbow3ShapeNode,
    validRainbow5ShapeNode
  )

  detachedNodes.push(setValidityNode as unknown as (typeof detachedNodes)[number])

  const minimum = [
    ...baseMinimum,
    1 - EPSILON,
  ]

  if (fastFirst && options) {
    const rawCount = buildCount(candidates)
    const fastPlan = buildFastSetSearchPlan({
      baseDetachedNodes: baseDetachedNodes as unknown as ReturnType<typeof prune>['nodes'],
      baseMinimum: options?.objectiveLowerBound !== undefined && Number.isFinite(options.objectiveLowerBound)
        ? [
            Math.max(
              baseMinimum[0]!,
              options.objectiveLowerBound - Math.max(1e-7, Math.abs(options.objectiveLowerBound) * 1e-7)
            ),
            ...baseMinimum.slice(1),
          ]
        : baseMinimum,
      candidates,
      artSetKeySet,
      weaponKeySet,
      setsBySlotAndId: { slotArtSets: inventory.slotArtSets },
      prefs: setPrefs,
      topN,
      totalDisplaySpace: rawCount,
      currentEquippedIds: inventory.currentEquippedIds,
      normalizePositiveScalar: options.normalizePositiveScalar,
    })
    if (fastPlan) {
      const equivalenceKey = cache
        ? JSON.stringify(
            [
              getInventoryArrayId(req.allArtifacts),
              inventoryKey,
              fastPlan.weaponId,
              fastPlan.topN,
              fastPlan.prefs,
              fastPlan.sets,
              fastPlan.zeroSigId,
              fastPlan.rel2ClassSigIds,
              fastPlan.classPairSigIds,
              fastPlan.signatures,
            ],
            (_key, value) => (typeof value === 'number' && !Number.isFinite(value) ? { nonFiniteNumber: String(value) } : value)
          )
        : undefined
      const exactValue = foldKey ? makeValueProbe(baseDetachedNodes[0]!, candidates) : undefined
      const searchScale = foldKey ? fastPlan.objectiveScale : undefined
      const previousSearch = equivalenceKey ? cache?.searches.get(equivalenceKey) : undefined
      if (previousSearch) {
        if (foldKey) options.parametric!.plans.set(foldKey, { ...previousSearch, equivalenceKey, exactValue, searchScale })
        return { ...previousSearch, t0, topN, baselineValue, activeFrames, artByIdEntries, equivalenceKey, exactValue, searchScale }
      }
      const planResult = {
        pruned: { nodes: [] as ReturnType<typeof prune>['nodes'], minimum: [] as number[], candidates: [] as Candidate<string>[][] },
        works: [] as OptimizeWorkItem[],
        fastPlan,
        totalUnpruned: rawCount,
        initialRemaining: rawCount,
        initialSkipped: 0,
      }
      if (cache && equivalenceKey) {
        rememberExactSearch(cache.searches, equivalenceKey, planResult, 8_000_000, 4096)
      }
      if (foldKey) options.parametric!.plans.set(foldKey, { ...planResult, equivalenceKey, exactValue, searchScale })
      return {
        equivalenceKey,
        exactValue,
        searchScale,
        t0,
        topN,
        baselineValue,
        activeFrames,
        artByIdEntries,
        ...planResult,
      }
    }
  }

  const useDisjointBranchFilter = !setPrefs.allowRainbow3 && !setPrefs.allowRainbow5
  // Beyond this, per-branch prune/compile costs dominate; fall back to one work + validity.
  const MAX_DISJOINT_FILTERS =
    setPrefs.setFilter2.length > 0 || setPrefs.setFilter4.length > 0 ? 2048 : 512
  let filterList = useDisjointBranchFilter
    ? buildArtifactSetFilters([req.weapon.id], artsBySlot, setPrefs, collectDetachedArtifactSetKeys(baseDetachedNodes, artSetKeySet))
    : undefined
  if (filterList && filterList.length > MAX_DISJOINT_FILTERS) {
    filterList = undefined
  }

  if (useDisjointBranchFilter && filterList && filterList.length === 0) {
    return {
      emptyResponse: {
        builds: [],
        baselineValue,
        progress: { computed: 0, failed: 0, skipped: 0, remaining: 0, total: 0 },
        cancelled: false,
        elapsedMs: Date.now() - t0,
      },
      t0,
      topN,
      baselineValue,
      activeFrames,
      artByIdEntries,
      pruned: { nodes: [], minimum: [], candidates: [] },
      works: [],
      totalUnpruned: 0,
      initialRemaining: 0,
      initialSkipped: 0,
    }
  }

  const solverCfg = {
    nodes: detachedNodes,
    minimum,
    candidates,
    filter: filterList,
  }

  const filters = solverCfg.filter ?? [
    new Set(solverCfg.candidates.flatMap((c) => c.map((x) => x.id))),
  ]
  const equivalenceKey = cache ? JSON.stringify([solverCfg.nodes, solverCfg.minimum, solverCfg.candidates, filters.map(f => [...f]), topN],
    (_key, value) => typeof value === 'number' && !Number.isFinite(value) ? { nonFiniteNumber: String(value) } : value) : undefined
  const previousSearch = equivalenceKey ? cache?.searches.get(equivalenceKey) : undefined
  if (previousSearch) return { ...previousSearch, t0, topN, baselineValue, activeFrames, artByIdEntries, equivalenceKey }
  const totalUnpruned = filters.reduce(
    (sum, allowed) =>
      sum + buildCount(solverCfg.candidates.map((col) => col.filter((c) => allowed.has(c.id)))),
    0
  )

  if (topN === 1 && Number.isFinite(options?.objectiveLowerBound)) {
    const bound = options!.objectiveLowerBound!
    solverCfg.minimum[0] = Math.max(solverCfg.minimum[0]!, bound - Math.max(1e-7, Math.abs(bound) * 1e-7))
  }
  if (topN === 1 && options?.warmStart) {
    options.onStage?.('seed')
    const seed = options.warmStart({ nodes: solverCfg.nodes, minimum: [...solverCfg.minimum], candidates: solverCfg.candidates })
    if (seed && seed.ids.length === candidates.length && seed.ids.every((id, i) => candidates[i]!.some(c => c.id === id))) {
      const seedArts = seed.ids.slice(1).map(id => inventory.artByIdEntries.find(([key]) => key === id)?.[1]).filter((a): a is ICachedArtifact => Boolean(a))
      if (seedArts.length === 5) {
        const seedParams = { ...req, artifacts: seedArts }
        const calc = buildCalculatorForTeam(seedParams)
        const values = undetachedNodes.map(node => calc.compute(node).val)
        const actual = evaluateCharacterBuild(seedParams).targetValue
        const valid = values.every((v, i) => typeof v === 'number' && Number.isFinite(v) && (i === 0 || v >= minimum[i]!))
        if (valid && Number.isFinite(actual) && Math.abs(actual - seed.value) <= Math.max(1e-5, Math.abs(actual) * 1e-7)) {
          const bound = Math.min(actual, seed.value)
          solverCfg.minimum[0] = Math.max(solverCfg.minimum[0]!, bound - Math.max(1e-7, Math.abs(bound) * 1e-7))
          options.onWarmStart?.(seed)
        }
      }
    }
  }
  options?.onStage?.('prune')
  const fastPlan =
    !options?.solveCartesian && !options?.foldChannels && !options?.coalesceCandidates
      ? buildFastSetSearchPlan({
          baseDetachedNodes: baseDetachedNodes as unknown as ReturnType<typeof prune>['nodes'],
          baseMinimum: options?.objectiveLowerBound !== undefined && Number.isFinite(options.objectiveLowerBound)
            ? [
                Math.max(
                  baseMinimum[0]!,
                  options.objectiveLowerBound - Math.max(1e-7, Math.abs(options.objectiveLowerBound) * 1e-7)
                ),
                ...baseMinimum.slice(1),
              ]
            : baseMinimum,
          candidates: solverCfg.candidates,
          artSetKeySet,
          weaponKeySet,
          setsBySlotAndId: { slotArtSets: inventory.slotArtSets },
          prefs: setPrefs,
          topN,
          totalDisplaySpace: totalUnpruned,
          currentEquippedIds: inventory.currentEquippedIds,
        })
      : undefined
  let pruned = prune(solverCfg.nodes, solverCfg.candidates, 'q', solverCfg.minimum, topN)
  if(topN===1&&options?.foldChannels){
    const folded=options.foldChannels({nodes:pruned.nodes,minimum:pruned.minimum,candidates:pruned.candidates})
    if(folded.nodes!==pruned.nodes)pruned=prune(folded.nodes,folded.candidates,'q',folded.minimum,topN)
  }
  const allIds = pruned.candidates.map((col) => col.map((c) => c.id))
  const works = filters
    .map((allowed) => {
      const ids = allIds.map((col) => col.filter((id) => allowed.has(id)))
      return { ids, count: buildCount(ids) }
    })
    .filter((w) => w.count > 0)

  const initialRemaining = works.reduce((acc, w) => acc + w.count, 0)
  const initialSkipped = Math.max(0, totalUnpruned - initialRemaining)
  if (cache && equivalenceKey) {
    rememberExactSearch(cache.searches, equivalenceKey, {
      pruned: { nodes: pruned.nodes, minimum: [...pruned.minimum], candidates: pruned.candidates },
      works, fastPlan, totalUnpruned, initialRemaining, initialSkipped,
    })
  }

  return {
    equivalenceKey,
    t0,
    topN,
    baselineValue,
    activeFrames,
    artByIdEntries,
    pruned: {
      nodes: pruned.nodes,
      minimum: [...pruned.minimum],
      candidates: pruned.candidates,
    },
    works,
    fastPlan,
    totalUnpruned,
    initialRemaining,
    initialSkipped,
  }
}

export function finalizeOptimizeBuilds(
  req: OptimizeArtifactsRequest,
  plan: OptimizeShardPlan,
  mergedRawBuilds: OptimizeRawBuild[],
  progress: Progress,
  cancelled: boolean
): OptimizeArtifactsResponse {
  const artById = new Map<string, ICachedArtifact>(plan.artByIdEntries)
  const seenBuildKeys = new Set<string>()
  const builds: OptimizedBuildEntry[] = mergedRawBuilds
    .slice()
    .sort(compareRawBuilds)
    .filter((b) => {
      const key = b.ids.join('|')
      if (seenBuildKeys.has(key)) return false
      seenBuildKeys.add(key)
      return true
    })
    .slice(0, plan.topN)
    .map((b, idx) => {
      const ids = b.ids
      const weaponId = ids[0]!
      const artifactIds = {
        flower: ids[1]!,
        plume: ids[2]!,
        sands: ids[3]!,
        goblet: ids[4]!,
        circlet: ids[5]!,
      }
      const chosenArts = allArtifactSlotKeys
        .map((slot) => artById.get(artifactIds[slot]))
        .filter((a): a is ICachedArtifact => Boolean(a))

      const setCounts: Partial<Record<ArtifactSetKey, number>> = {}
      for (const a of chosenArts) {
        setCounts[a.setKey] = (setCounts[a.setKey] ?? 0) + 1
      }

      const evaluated = evaluateCharacterBuild({
        character: req.character,
        weapon: req.weapon,
        artifacts: chosenArts,
        targetTag: req.targetTag,
        reaction: req.reaction,
        frames: plan.activeFrames,
        activeMember: req.activeMember,
        teammates: req.teammates,
        conditionals: req.conditionals,
        customBuffs: req.customBuffs,
        enemy: req.enemy,
        critMode: req.critMode,
      })

      const deltaPercent =
        plan.baselineValue && plan.baselineValue > 0
          ? ((evaluated.targetValue - plan.baselineValue) / plan.baselineValue) * 100
          : null

      return {
        rank: idx + 1,
        targetValue: evaluated.targetValue,
        deltaPercent,
        weaponId,
        artifactIds,
        setCounts,
        stats: evaluated.stats,
      }
    })

  return {
    builds,
    baselineValue: plan.baselineValue,
    progress,
    cancelled,
    elapsedMs: Date.now() - plan.t0,
  }
}

export function optimizeArtifactsSync(
  req: OptimizeArtifactsRequest,
  callbacks?: {
    onProgress?: (progress: Progress) => void
    shouldCancel?: () => boolean
    onBest?: (build: OptimizeRawBuild) => void
    searchOptions?: OptimizeSearchOptions
  }
): OptimizeArtifactsResponse {
  let seed: OptimizeRawBuild | undefined
  const options = callbacks?.searchOptions
  const plan = prepareOptimizeShardPlan(req, undefined, options ? { ...options, onWarmStart: build => {
    seed = build; options.onWarmStart?.(build); callbacks?.onBest?.(build)
  } } : undefined)
  if (plan.emptyResponse) {
    return plan.emptyResponse
  }

  const progress: Progress = {
    computed: 0,
    failed: 0,
    skipped: plan.initialSkipped,
    remaining: plan.initialRemaining,
    total: plan.totalUnpruned,
  }

  let searchCandidates = plan.pruned.candidates, searchWorks = plan.works
  let expandIds = (ids: string[]) => ids
  // Coalescing is only valid for a single unrestricted Cartesian work item.
  const work = plan.works[0]
  if (plan.topN === 1 && options?.coalesceCandidates && plan.works.length === 1 && work && work.ids.every((ids, i) => ids.length === plan.pruned.candidates[i]!.length && ids.every(id => plan.pruned.candidates[i]!.some(c => c.id === id)))) {
    const combined = options.coalesceCandidates({ nodes: plan.pruned.nodes, minimum: plan.pruned.minimum, candidates: plan.pruned.candidates })
    if (combined.candidates !== plan.pruned.candidates) {
      searchCandidates = combined.candidates; expandIds = combined.expand
      const ids = searchCandidates.map(col => col.map(c => c.id)), count = buildCount(ids)
      searchWorks = count ? [{ ids, count }] : []
      progress.skipped += Math.max(0, progress.remaining - count); progress.remaining = count
    }
  }
  options?.onStage?.('search')
  const solve = plan.topN===1 && work && plan.works.length===1 && work.ids.every((ids,i)=>ids.length===plan.pruned.candidates[i]!.length)
    ? options?.solveCartesian : undefined
  const chunk = solve ? solve({nodes:plan.pruned.nodes,minimum:plan.pruned.minimum,candidates:plan.pruned.candidates},{
    shouldCancel:callbacks?.shouldCancel,onBest:callbacks?.onBest,
    onDelta:delta=>{progress.computed+=delta.computed;progress.failed+=delta.failed;progress.skipped+=delta.skipped;progress.remaining=delta.remaining;callbacks?.onProgress?.({...progress})},
  }) : runOptimizeWorksChunk(
    {
      nodes: plan.pruned.nodes,
      minimum: plan.pruned.minimum,
      candidates: searchCandidates,
      works: searchWorks,
      topN: plan.topN,
      fastPlan: plan.fastPlan,
    },
    {
      shouldCancel: callbacks?.shouldCancel,
      onBest: build => callbacks?.onBest?.({ ...build, ids: expandIds(build.ids) }),
      onDelta: (delta) => {
        progress.computed += delta.computed
        progress.failed += delta.failed
        progress.skipped += delta.skipped
        progress.remaining = delta.remaining
        callbacks?.onProgress?.({ ...progress })
      },
    }
  )

  const builds = chunk.builds.map(build => ({ ...build, ids: expandIds(build.ids) }))
  return finalizeOptimizeBuilds(req, plan, seed ? [...builds, seed] : builds, progress, chunk.cancelled)
}

export type CritRebalanceMode = 'match_cr' | 'optimal_1_2' | 'none'

export interface SetSwapCandidateInput {
  id: string
  kind: '4pc' | '2+2'
  set4?: ArtifactSetKey | ''
  set2A?: ArtifactSetKey | ''
  set2B?: ArtifactSetKey | ''
  conditionals?: readonly ConditionalInput[]
}

export interface SetSwapCompareRequest {
  character: ICharacter
  weapon: IWeapon
  artifacts: readonly ICachedArtifact[]
  targetTag: Tag
  reaction?: ReactionMode
  frames?: readonly MultiOptFrame[]
  activeMember?: '0' | '1' | '2' | '3'
  teammates?: readonly TeammateInput[]
  conditionals?: readonly ConditionalInput[]
  customBuffs?: CustomBonusBuffs
  enemy?: EnemyConfig
  critMode?: 'avg' | 'crit' | 'nonCrit'
  mode?: 'candidates' | 'custom' | 'all_5star'
  candidates?: readonly SetSwapCandidateInput[]
  targetSet4?: ArtifactSetKey | ''
  targetSet2A?: ArtifactSetKey | ''
  targetSet2B?: ArtifactSetKey | ''
  extraConditionals?: readonly ConditionalInput[]
  rebalanceCrit: CritRebalanceMode
}

export interface SetSwapCompareEntry {
  id: string
  labelChs: string
  labelEn: string
  set4?: string
  set2A?: string
  set2B?: string
  targetValue: number
  deltaPct: number
  rawCR: number
  rawCD: number
  balancedCR: number
  balancedCD: number
  critRateAdjust: number
  critDmgAdjust: number
}

export interface SetSwapCompareResponse {
  baselineValue: number
  baselineCR: number
  baselineCD: number
  entries: SetSwapCompareEntry[]
}

/** Use the same qualifiers as the selected damage formula, including infusion and special reactions. */
function readTargetEffectiveCrit(
  params: Parameters<typeof evaluateCharacterBuild>[0],
  fallback: EvaluatedStats
): { cr: number; cd: number } {
  const target = params.targetTag
  const generic = { cr: fallback.uncappedCritRate_ ?? fallback.critRate_, cd: fallback.critDMG_ }
  if (target.qt !== 'formula' || target.q !== 'dmg') return generic
  const calc = buildCalculatorForTeam(params)
  const special = getSpecialReactionSkillSpec(target, params.character.constellation)
  if(!special&&target.sheet&&isBetaCharacterKey(target.sheet)){
    // Beta targets have their own AST, not an upstream prep.ele listing.
    // Read the exact scoped crit nodes authored by that AST (including move).
    const queries=new Map<string,NumNode[]>(),seen=new Set<unknown>()
    const visit=(value:unknown):void=>{
      if(!value||typeof value!=='object'||seen.has(value))return;seen.add(value)
      const n=value as {op?:string;tag?:Tag;x?:unknown[];br?:unknown[]}
      if(n.op==='read'&&n.tag?.qt==='final'&&(n.tag.q==='critRate_'||n.tag.q==='critDMG_')){
        const nodes=queries.get(n.tag.q)??[]
        if(!nodes.some(old=>JSON.stringify((old as typeof n).tag)===JSON.stringify(n.tag)))nodes.push(value as NumNode)
        queries.set(n.tag.q,nodes)
      }
      for(const child of [...(n.x??[]),...(n.br??[])])visit(child)
    }
    visit(buildTargetFormulaNode(target,buildOverlayTeamContext(params)))
    const value=(key:string,otherwise:number)=>{
      const nodes=queries.get(key)
      if(nodes?.length!==1)return otherwise
      const result=calc.compute(nodes[0]!).val
      return typeof result==='number'&&Number.isFinite(result)?result:otherwise
    }
    return {cr:value('critRate_',generic.cr),cd:value('critDMG_',generic.cd)}
  }
  const qualifiers: Partial<Tag> = { name: target.name }
  if (special) {
    // Special-reaction damage intentionally uses ele + trans + name, without move.
    qualifiers.ele = special.resist
    qualifiers.trans = special.variant
  } else {
    qualifiers.move = target.move
    const ele = target.ele ?? calc.compute(new Read({
      ...target, src: '0', qt: 'prep', q: 'ele',
    }, undefined)).val
    if (typeof ele === 'string') qualifiers.ele = ele as Tag['ele']
  }
  const readCrit = (q: 'critRate_' | 'critDMG_', otherwise: number) => {
    const value = calc.compute(new Read({
      et: 'own', sheet: 'agg', src: '0', qt: 'final', q, ...qualifiers,
    }, undefined)).val
    return typeof value === 'number' && Number.isFinite(value) ? value : otherwise
  }
  return { cr: readCrit('critRate_', generic.cr), cd: readCrit('critDMG_', generic.cd) }
}

export function compareArtifactSetSwaps(req: SetSwapCompareRequest): SetSwapCompareResponse {
  const names = getGameNames()
  const catalog = getCondCatalog()
  const singleTwoPiece = (arts: readonly ICachedArtifact[], set: ArtifactSetKey) => {
    const fillers = Object.entries(names.artifactSets).filter(([key, meta]) => key !== set && (meta.maxRarity ?? 5) === 5).map(([key]) => key as ArtifactSetKey)
    return arts.map((art, index) => ({ ...art, setKey: index < 2 ? set : fillers[index - 2]! }))
  }

  const baseline = evaluateCharacterBuild({
    character: req.character,
    weapon: req.weapon,
    artifacts: req.artifacts,
    targetTag: req.targetTag,
    reaction: req.reaction,
    frames: req.frames,
    activeMember: req.activeMember,
    teammates: req.teammates,
    conditionals: req.conditionals,
    customBuffs: req.customBuffs,
    enemy: req.enemy,
    critMode: req.critMode,
  })

  const candidates: Array<{
    id: string
    labelChs: string
    labelEn: string
    set4?: string
    set2A?: string
    set2B?: string
    assignSets: (arts: readonly ICachedArtifact[]) => ICachedArtifact[]
    autoConds: ConditionalInput[]
  }> = []

  if (req.candidates && req.candidates.length > 0) {
    for (const c of req.candidates) {
      if (c.kind === '4pc' && c.set4) {
        const sk = c.set4
        const meta = names.artifactSets[sk]
        candidates.push({
          id: c.id || `4pc:${sk}`,
          labelChs: `4× ${meta?.chs ?? sk}`,
          labelEn: `4pc ${meta?.en ?? sk}`,
          set4: sk,
          assignSets: (arts) => arts.map((a, idx) => (idx < 4 ? { ...a, setKey: sk } : { ...a })),
          autoConds: c.conditionals
            ? [...c.conditionals]
            : (buildDefaultSetConditionals(sk, catalog) as ConditionalInput[]),
        })
      } else if (c.kind === '2+2' && (c.set2A || c.set2B)) {
        const sA = c.set2A || c.set2B
        const sB = c.set2B || c.set2A
        if (sA && sB) {
          const mA = names.artifactSets[sA]
          const mB = names.artifactSets[sB]
          candidates.push({
            id: c.id || `2+2:${sA}:${sB}`,
            labelChs: sA === sB ? `2× ${mA?.chs ?? sA}` : `2× ${mA?.chs ?? sA} + 2× ${mB?.chs ?? sB}`,
            labelEn: sA === sB ? `2pc ${mA?.en ?? sA}` : `2pc ${mA?.en ?? sA} + 2pc ${mB?.en ?? sB}`,
            set2A: sA,
            set2B: sB,
            assignSets: (arts) => sA === sB ? singleTwoPiece(arts, sA as ArtifactSetKey) :
              arts.map((a, idx) => {
                if (idx < 2) return { ...a, setKey: sA as ArtifactSetKey }
                if (idx < 4 && sA !== sB) return { ...a, setKey: sB as ArtifactSetKey }
                return { ...a }
              }),
            autoConds: c.conditionals ? [...c.conditionals] : [],
          })
        }
      }
    }
  } else if (req.mode === 'custom') {
    if (req.targetSet4) {
      const sk = req.targetSet4
      const meta = names.artifactSets[sk]
      candidates.push({
        id: `4pc:${sk}`,
        labelChs: `4× ${meta?.chs ?? sk}`,
        labelEn: `4pc ${meta?.en ?? sk}`,
        set4: sk,
        assignSets: (arts) => arts.map((a, idx) => (idx < 4 ? { ...a, setKey: sk } : { ...a })),
        autoConds: req.extraConditionals?.length
          ? [...req.extraConditionals]
          : (buildDefaultSetConditionals(sk, catalog) as ConditionalInput[]),
      })
    } else if (req.targetSet2A || req.targetSet2B) {
      const sA = req.targetSet2A || req.targetSet2B
      const sB = req.targetSet2B || req.targetSet2A
      if (sA && sB) {
        const mA = names.artifactSets[sA]
        const mB = names.artifactSets[sB]
        candidates.push({
          id: `2+2:${sA}:${sB}`,
          labelChs: sA === sB ? `2× ${mA?.chs ?? sA}` : `2× ${mA?.chs ?? sA} + 2× ${mB?.chs ?? sB}`,
          labelEn: sA === sB ? `2pc ${mA?.en ?? sA}` : `2pc ${mA?.en ?? sA} + 2pc ${mB?.en ?? sB}`,
          set2A: sA,
          set2B: sB,
          assignSets: (arts) => sA === sB ? singleTwoPiece(arts, sA as ArtifactSetKey) :
            arts.map((a, idx) => {
              if (idx < 2) return { ...a, setKey: sA as ArtifactSetKey }
              if (idx < 4 && sA !== sB) return { ...a, setKey: sB as ArtifactSetKey }
              return { ...a }
            }),
          autoConds: [...(req.extraConditionals ?? [])],
        })
      }
    }
  } else {
    for (const [sk, meta] of Object.entries(names.artifactSets)) {
      if ((meta.maxRarity ?? 5) < 5) continue
      candidates.push({
        id: `4pc:${sk}`,
        labelChs: `4× ${meta.chs || sk}`,
        labelEn: `4pc ${meta.en || sk}`,
        set4: sk,
        assignSets: (arts) => arts.map((a, idx) => (idx < 4 ? { ...a, setKey: sk as ArtifactSetKey } : { ...a })),
        autoConds: buildDefaultSetConditionals(sk, catalog) as ConditionalInput[],
      })
    }
  }

  const artSetSheets = new Set(Object.keys(names.artifactSets))
  // Pad to 4 slots with empty 0-stat placeholders when < 4 artifacts are equipped so 4pc / 2+2 always activate
  const paddedArts: ICachedArtifact[] = [...req.artifacts]
  const usedSlots = new Set(paddedArts.map((a) => a.slotKey))
  for (const sk of allArtifactSlotKeys) {
    if (paddedArts.length >= 4) break
    if (usedSlots.has(sk)) continue
    paddedArts.push({
      [SET_ONLY_ARTIFACT]: true,
      id: `pad_${sk}`,
      setKey: 'Adventurer',
      slotKey: sk,
      rarity: 5,
      level: 0,
      mainStatKey: sk === 'flower' ? 'hp' : sk === 'plume' ? 'atk' : 'atk_',
      mainStatVal: 0,
      substats: [],
      unactivatedSubstats: [],
      location: '',
      lock: false,
    } as SetOnlyArtifact)
  }

  const baseCrit = readTargetEffectiveCrit(req, baseline.stats)
  const baseRawCR = baseCrit.cr
  const entries: SetSwapCompareEntry[] = []
  for (const cand of candidates) {
    const swappedArts = cand.assignSets(paddedArts)
    // Strip main character's previous artifact set conditionals so they never pollute swapped candidates
    const baseConds = (req.conditionals ?? []).filter(
      (c) => !(c.src === '0' && artSetSheets.has(c.sheet))
    )
    const mergedConds = [...baseConds]
    for (const ac of cand.autoConds) {
      if (!mergedConds.some((c) => c.src === ac.src && c.sheet === ac.sheet && c.name === ac.name)) {
        mergedConds.push(ac)
      }
    }

    const rawEval = evaluateCharacterBuild({
      character: req.character,
      weapon: req.weapon,
      artifacts: swappedArts,
      targetTag: req.targetTag,
      reaction: req.reaction,
      frames: req.frames,
      activeMember: req.activeMember,
      teammates: req.teammates,
      conditionals: mergedConds,
      customBuffs: req.customBuffs,
      enemy: req.enemy,
      critMode: req.critMode,
    })

    const candidateParams = { ...req, artifacts: swappedArts, conditionals: mergedConds }
    const rawCrit = readTargetEffectiveCrit(candidateParams, rawEval.stats)
    const rawCR = rawCrit.cr
    const rawCD = rawCrit.cd
    let deltaCR = 0
    let deltaCD = 0
    let finalEval = rawEval

    if (req.rebalanceCrit !== 'none') {
      const desiredCR =
        req.rebalanceCrit === 'match_cr'
          ? Math.max(0.05, Math.min(1, baseRawCR))
          : Math.max(0.05, Math.min(1, (2 * rawCR + rawCD) / 4))
      const rawDeltaCR = desiredCR - rawCR
      const minDeltaCR = 0.05 - rawCR
      const maxCapCR = 1
      const rawMaxDeltaCR = Math.min(maxCapCR - rawCR, Math.max(0, (rawCD - 0.5) / 2))
      const maxDeltaCR = Math.max(minDeltaCR, rawMaxDeltaCR)
      deltaCR = Math.max(minDeltaCR, Math.min(maxDeltaCR, rawDeltaCR))
      deltaCD = -2 * deltaCR
      if (Math.abs(deltaCR) >= 0.0005) {
        finalEval = evaluateCharacterBuild({
          character: req.character,
          weapon: req.weapon,
          artifacts: swappedArts,
          targetTag: req.targetTag,
          reaction: req.reaction,
          frames: req.frames,
          activeMember: req.activeMember,
          teammates: req.teammates,
          conditionals: mergedConds,
          customBuffs: {
            ...req.customBuffs,
            critRate_: (req.customBuffs?.critRate_ ?? 0) + deltaCR * 100,
            critDMG_: (req.customBuffs?.critDMG_ ?? 0) + deltaCD * 100,
          },
          enemy: req.enemy,
          critMode: req.critMode,
        })
      }
    }

    const deltaPct =
      baseline.targetValue > 0
        ? ((finalEval.targetValue - baseline.targetValue) / baseline.targetValue) * 100
        : 0

    const finalCrit = Math.abs(deltaCR) >= 0.0005
      ? readTargetEffectiveCrit({
          ...candidateParams,
          customBuffs: {
            ...req.customBuffs,
            critRate_: (req.customBuffs?.critRate_ ?? 0) + deltaCR * 100,
            critDMG_: (req.customBuffs?.critDMG_ ?? 0) + deltaCD * 100,
          },
        }, finalEval.stats)
      : rawCrit
    entries.push({
      id: cand.id,
      labelChs: cand.labelChs,
      labelEn: cand.labelEn,
      set4: cand.set4,
      set2A: cand.set2A,
      set2B: cand.set2B,
      targetValue: finalEval.targetValue,
      deltaPct,
      rawCR,
      rawCD,
      balancedCR: finalCrit.cr,
      balancedCD: finalCrit.cd,
      critRateAdjust: deltaCR,
      critDmgAdjust: deltaCD,
    })
  }

  entries.sort((a, b) => b.targetValue - a.targetValue)
  return {
    baselineValue: baseline.targetValue,
    baselineCR: baseCrit.cr,
    baselineCD: baseCrit.cd,
    entries,
  }
}

export interface FormulaDebugNode {
  formula: string
  label?: string
  val: number | string
  deps: FormulaDebugNode[]
}

export interface WeaponCompareCandidate {
  id: string
  weapon: IWeapon
  conditionals?: readonly ConditionalInput[]
}
export interface WeaponCompareRequest extends Omit<SetSwapCompareRequest, 'rebalanceCrit' | 'candidates'> {
  candidates: readonly WeaponCompareCandidate[]
  minimumER?: number
}
export interface WeaponCompareEntry {
  id: string
  weapon: IWeapon
  conditionals: ConditionalInput[]
  rawValue: number
  balancedValue: number
  rawDeltaPct: number
  balancedDeltaPct: number
  rawCR: number
  rawCD: number
  balancedCR: number
  balancedCD: number
  energyRecharge: number
  meetsER: boolean
  balancedArtifacts: ICachedArtifact[]
}
export interface WeaponCompareResponse {
  baseline: WeaponCompareEntry
  entries: WeaponCompareEntry[]
}

/** Continuous, bounded redistribution of artifact substats only. Never edits inputs. */
export function rebalanceArtifactCrit(artifacts: readonly ICachedArtifact[], fraction: number): ICachedArtifact[] {
  return artifacts.map(art => {
    const val=(key:SubstatKey)=>art.substats.filter(s=>s.key===key).reduce((n,s)=>n+(s.accurateValue??s.value),0)
    const cr=val('critRate_'),cd=val('critDMG_'),budget=2*cr+cd
    if(budget<=0)return {...art,substats:art.substats.map(s=>({...s}))}
    const others=art.substats.filter(s=>s.key&&s.key!=='critRate_'&&s.key!=='critDMG_')
    const tiers=(allStats.art.sub as Record<string,Record<string,readonly number[]>>)[String(art.rarity)]
    const cap=(key:SubstatKey,current:number)=>Math.max(current,Math.max(...(tiers?.[key]??[0]))*100*(1+Math.floor(art.level/4)))
    let low=Math.max(0,(budget-cap('critDMG_',cd))/2),high=Math.min(budget/2,cap('critRate_',cr))
    if(art.mainStatKey==='critRate_')low=high=0
    else if(art.mainStatKey==='critDMG_')low=high=budget/2
    else if(others.length>=3)low=high=cr // No fifth substat or deletion of another property.
    const nextCR=low+(high-low)*Math.max(0,Math.min(1,fraction)),nextCD=budget-2*nextCR
    const substats:ICachedArtifact['substats']=[...others.map(s=>({...s}))]
    if(nextCR>1e-8)substats.push({key:'critRate_',value:nextCR,accurateValue:nextCR,rolls:[],efficiency:0})
    if(nextCD>1e-8)substats.push({key:'critDMG_',value:nextCD,accurateValue:nextCD,rolls:[],efficiency:0})
    return {...art,substats}
  })
}

export function compareWeapons(req: WeaponCompareRequest, shouldCancel:()=>boolean=()=>false, options: { reference?: boolean } = {}): WeaponCompareResponse {
  const names=getGameNames(),type=names.characters[req.character.key]?.weaponType
  const weaponSheets=new Set(Object.keys(names.weapons))
  const baseConds=(req.conditionals??[]).filter(c=>!(c.src==='0'&&weaponSheets.has(c.sheet)))
  const compareOne=(candidate:WeaponCompareCandidate):WeaponCompareEntry=>{
    if(shouldCancel())throw new Error('武器对比已取消')
    if(!names.weapons[candidate.weapon.key] || names.weapons[candidate.weapon.key]!.weaponType!==type)throw new Error('候选武器类型不适合当前角色')
    const weapon=sanitizeWeaponForFormula(candidate.weapon)
    const ownConds=(candidate.conditionals??[]).filter(c=>c.src==='0'&&c.sheet===weapon.key)
    const conditionals=[...baseConds,...ownConds]
    const params={...req,weapon,conditionals}
    const raw=evaluateCharacterBuild(params),rawCrit=readTargetEffectiveCrit(params,raw.stats)
    let bestArtifacts=req.artifacts.map(a=>({...a,substats:a.substats.map(s=>({...s}))}))
    let bestValue=evaluateCharacterBuild({...params,critMode:'avg'}).targetValue,bestFraction=0.5
    let fast: ReturnType<typeof createArtifactComparisonEvaluator> | undefined
    if(!options.reference)try{
      const compiled=createArtifactComparisonEvaluator({...params,critMode:'avg'}),baseline=compiled.score(req.artifacts).targetValue
      if(Math.abs(baseline-bestValue)<=Math.max(1e-5,Math.abs(bestValue)*1e-7))fast=compiled
    }catch{ /* Preserve the original search for unsupported formula branches. */ }
    const assess=(fraction:number)=>{
      if(shouldCancel())throw new Error('武器对比已取消')
      const artifacts=rebalanceArtifactCrit(req.artifacts,fraction)
      let score=NaN
      if(fast)try{score=fast.score(artifacts).targetValue}catch{ /* Complete evaluation below. */ }
      if(!Number.isFinite(score))score=evaluateCharacterBuild({...params,artifacts,critMode:'avg'}).targetValue
      if(score>bestValue){bestValue=score;bestArtifacts=artifacts;bestFraction=fraction}
    }
    for(let i=0;i<=16;i++)assess(i/16)
    // Include the exact 1:2 target for ordinary single-hit damage, then refine the numeric search.
    const artifactCR=(arts:readonly ICachedArtifact[])=>arts.reduce((n,a)=>n+a.substats.filter(s=>s.key==='critRate_').reduce((x,s)=>x+(s.accurateValue??s.value),0),0)
    const lo=artifactCR(rebalanceArtifactCrit(req.artifacts,0)),hi=artifactCR(rebalanceArtifactCrit(req.artifacts,1))
    if(hi>lo)assess((artifactCR(req.artifacts)+(rawCrit.cd-2*rawCrit.cr)*25-lo)/(hi-lo))
    const center=bestFraction
    for(let i=-8;i<=8;i++)assess(Math.max(0,Math.min(1,center+i/128)))
    const balanced=evaluateCharacterBuild({...params,artifacts:bestArtifacts})
    const verifiedAvg=(params.critMode??'avg')==='avg' ? balanced.targetValue : evaluateCharacterBuild({...params,artifacts:bestArtifacts,critMode:'avg'}).targetValue
    if(Math.abs(verifiedAvg-bestValue)>Math.max(1e-5,Math.abs(verifiedAvg)*1e-7))throw new Error('武器配平结果与完整引擎不一致')
    const crit=readTargetEffectiveCrit({...params,artifacts:bestArtifacts},balanced.stats)
    return {id:candidate.id,weapon,conditionals:ownConds,rawValue:raw.targetValue,balancedValue:balanced.targetValue,
      rawDeltaPct:0,balancedDeltaPct:0,rawCR:rawCrit.cr,rawCD:rawCrit.cd,balancedCR:crit.cr,balancedCD:crit.cd,
      energyRecharge:balanced.stats.enerRech_,meetsER:balanced.stats.enerRech_*100>=(req.minimumER??0),balancedArtifacts:bestArtifacts}
  }
  if(req.candidates.length>8)throw new Error('一次最多对比 8 把武器')
  const baseline=compareOne({id:'baseline',weapon:req.weapon,conditionals:(req.conditionals??[]).filter(c=>c.src==='0'&&c.sheet===req.weapon.key)})
  const entries=req.candidates.map(c=>{
    const entry=compareOne(c)
    entry.rawDeltaPct=baseline.rawValue>0?(entry.rawValue/baseline.rawValue-1)*100:0
    entry.balancedDeltaPct=baseline.balancedValue>0?(entry.balancedValue/baseline.balancedValue-1)*100:0
    return entry
  }).sort((a,b)=>b.balancedValue-a.balancedValue)
  return {baseline,entries}
}

export interface InspectFormulaRequest {
  character: ICharacter
  weapon: IWeapon
  artifacts: readonly ICachedArtifact[]
  targetTag?: Tag
  statKey?: keyof EvaluatedStats
  reaction?: ReactionMode
  activeMember?: '0' | '1' | '2' | '3'
  teammates?: readonly TeammateInput[]
  conditionals?: readonly ConditionalInput[]
  customBuffs?: CustomBonusBuffs
  enemy?: EnemyConfig
  critMode?: 'avg' | 'crit' | 'nonCrit'
  locale?: 'chs' | 'en'
}

export interface InspectFormulaBreakdownItem {
  label: string
  value: number
  isPct?: boolean
}

export interface ReadableFormulaStep {
  label: string
  value: number
  operation: 'base' | 'multiply' | 'add'
  subtotal: number
}
export interface InspectFormulaResponse {
  readable?: { steps: ReadableFormulaStep[]; recomposedValue: number; note?: string }
  title: string
  value: number
  isPct?: boolean
  root: FormulaDebugNode
  breakdown: InspectFormulaBreakdownItem[]
}

const STAT_LABEL_CHS: Record<string, string> = {
  hp: '生命值上限',
  hp_: '生命值%',
  atk: '攻击力',
  atk_: '攻击力%',
  def: '防御力',
  def_: '防御力%',
  eleMas: '元素精通',
  enerRech_: '元素充能效率',
  critRate_: '暴击率',
  critDMG_: '暴击伤害',
  heal_: '治疗加成',
  dmg_: '伤害加成',
  all_dmg_: '全伤害加成',
  base: '基础值',
  premod: '面板前加成',
  total: '总计',
  final: '最终面板',
  postRes: '抗性乘区',
  defRed_: '减防',
  defIgn: '无视防御',
  ampMulti: '增幅反应乘区',
  cataAddi: '激化基础加伤',
  art: '圣遗物',
  dyn: '圣遗物词条',
  static: '基础/共鸣',
  custom: '自定义增益',
  team: '全队',
}

function humanizeDebugFormula(raw: string, names: GameNamesBundle, locale: 'chs' | 'en'): string {
  if (!raw) return ''
  let s = raw
  let prefix = ''
  const sheetMatch = s.match(/sheet:([A-Za-z0-9_]+)/)
  if (sheetMatch?.[1]) {
    const sk = sheetMatch[1]
    const ch = names.characters[sk]
    const wp = names.weapons[sk]
    const art = names.artifactSets[sk]
    const localized = ch?.[locale] || wp?.[locale] || art?.[locale]
    if (localized) prefix = `${localized} · `
  }
  if (locale === 'chs') {
    for (const [k, v] of Object.entries(STAT_LABEL_CHS)) {
      s = s.replace(new RegExp(`\\b${k}\\b`, 'g'), v)
    }
  }
  const combined = `${prefix}${s}`
  return combined.length > 140 ? `${combined.slice(0, 137)}...` : combined
}

export function inspectFormulaDebug(req: InspectFormulaRequest): InspectFormulaResponse {
  const locale = req.locale ?? 'chs'
  const names = getGameNames()
  const calc = buildCalculatorForTeam(req, false, true)
  const overlayCtx = buildOverlayTeamContext(req)
  overlayCtx.explain = []

  const stats = readCalculatorStats(calc)
  let targetNode: NumNode
  let title = ''
  let isPct = false

  if (req.statKey) {
    const sk = req.statKey
    title = (locale === 'chs' ? STAT_LABEL_CHS[sk] : sk) || sk
    isPct = sk.endsWith('_')
    if (sk === 'enerRech_') {
      targetNode = sum(1, new Read({ et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'enerRech_' }, undefined))
    } else if (sk === 'critRate_') {
      targetNode = new Read({ et: 'own', sheet: 'static', qt: 'common', q: 'cappedCritRate_' }, undefined)
    } else if (sk.endsWith('_dmg_') && sk !== 'all_dmg_') {
      const ele = sk.replace('_dmg_', '') as ElementKey | 'physical'
      targetNode = sum(
        new Read({ et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'dmg_', ele }, undefined),
        prod(-1, new Read({ et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'dmg_' }, undefined))
      )
    } else if (sk === 'all_dmg_') {
      targetNode = new Read({ et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'dmg_' }, undefined)
    } else {
      targetNode = new Read({ et: 'own', sheet: 'agg', src: '0', qt: 'final', q: sk as Tag['q'] }, undefined)
    }
  } else if (req.targetTag) {
    const fName = req.targetTag.name || req.targetTag.q || 'target'
    title = `${names.characters[req.character.key]?.[locale] ?? req.character.key} · ${getLocalizedFormulaName(req.targetTag.sheet ?? req.character.key, fName, locale) ?? (locale === 'chs' ? '技能效果' : 'Skill effect')}`
    targetNode = buildTargetFormulaNode(req.targetTag, overlayCtx)
  } else {
    throw new Error('inspectFormulaDebug requires targetTag or statKey')
  }

  const dbg = calc.toDebug()
  const res = dbg.compute(targetNode)
  const numericVal = typeof res.val === 'number' && Number.isFinite(res.val) ? res.val : 0

  // Read the same qualified factors used by upstream common/prep.ts.
  if (!req.statKey && req.targetTag?.q === 'dmg' && !overlayCtx.explain.length) {
    const tag = { src:'0', ...req.targetTag } as Tag
    const qualifiers: Partial<Tag> = {}
    for (const q of ['ele','amp','cata','move'] as const) {
      const v = calc.compute(new Read({...tag,qt:'prep',q},undefined)).val
      if (typeof v === 'string' && v) (qualifiers as any)[q] = v
    }
    const r = (qt: Tag['qt'], q: Tag['q']) => new Read({...tag,...qualifiers,sheet:qt==='dmg'?'static':'agg',qt,q},undefined)
    overlayCtx.explain.push({node:targetNode,stages:[
      {label:'天赋基础伤害',node:r('formula','base'),operation:'base'},
      {label:'激化基础加伤',node:r('reaction','cataAddi'),operation:'add'},
      {label:'伤害加成',node:sum(1,r('final','dmg_')),operation:'multiply'},
      {label:'增幅反应',node:r('reaction','ampMulti'),operation:'multiply'},
      {label:'暴击收益',node:r('dmg','critMulti'),operation:'multiply'},
      {label:'敌人防御',node:r('dmg','def_mult_'),operation:'multiply'},
      {label:'敌人抗性',node:enemy.common.postRes.with('ele',qualifiers.ele!),operation:'multiply'},
    ]})
  }
  let readable: InspectFormulaResponse['readable']
  for (const candidate of overlayCtx.explain) {
    let subtotal = 0
    let steps: ReadableFormulaStep[]
    try { steps = candidate.stages.map(({label,node,operation}) => {
      const value = Number(calc.compute(node).val)
      subtotal = operation === 'base' ? value : operation === 'multiply' ? subtotal * value : subtotal + value
      return {label,value,operation,subtotal}
    }) } catch { continue }
    if (steps.every(s=>Number.isFinite(s.value)) && Math.abs(subtotal-numericVal) <= Math.max(1e-6,Math.abs(numericVal)*1e-8)) {
      readable = {steps:steps.filter(s=>s.operation==='base' || (s.operation==='add'? Math.abs(s.value)>1e-9 : Math.abs(s.value-1)>1e-9)),recomposedValue:subtotal}
      break
    }
  }
  if (!readable) readable = {steps:[{label:req.statKey?'当前面板':'技能计算结果', value:numericVal,operation:'base',subtotal:numericVal}],recomposedValue:numericVal,
    note:req.statKey ? '面板已包含装备、队伍与当前启用的增益。' : '此项使用独立技能公式，完整计算过程见下方开发者详情。'}
  if (locale === 'en') {
    const labels: Record<string,string> = {'天赋基础伤害':'Talent base','天赋基础伤害（含额外加伤）':'Talent base with flat bonuses','反应基础倍率':'Reaction multiplier','星辉领域倍率':'Stellar Field multiplier','精通与反应增伤':'EM and reaction bonus','基础伤害提升':'Base damage bonus','额外基础伤害':'Flat damage bonus','暴击收益':'Critical multiplier','独立伤害提升':'Independent bonus','敌人抗性':'Enemy resistance','伤害加成':'Damage bonus','增幅反应':'Amplifying reaction','敌人防御':'Enemy defense','激化基础加伤':'Additive reaction','当前面板':'Current stat','技能计算结果':'Skill result'}
    readable.steps = readable.steps.map(s=>({...s,label:labels[s.label]??s.label}))
    if(readable.note) readable.note=req.statKey?'Includes equipment, team and active buffs.':'This skill uses a separate formula. See developer details below.'
  }

  const seen = new WeakSet<object>()
  const counter = { count: 0 }
  const MAX_DEPTH = 6
  const MAX_NODES = 180

  const pruneMeta = (meta: any, depth: number): FormulaDebugNode | null => {
    if (!meta || typeof meta !== 'object') return null
    if (seen.has(meta) || counter.count >= MAX_NODES || depth > MAX_DEPTH) return null
    if (typeof meta.val === 'number' && (!Number.isFinite(meta.val) || (depth > 0 && Math.abs(meta.val) < 1e-9))) {
      return null
    }
    seen.add(meta)
    counter.count++

    const rawDeps: any[] = Array.isArray(meta.deps) ? meta.deps : []
    const childNodes: FormulaDebugNode[] = []
    for (const d of rawDeps) {
      if (counter.count >= MAX_NODES) break
      const child = pruneMeta(d, depth + 1)
      if (child) childNodes.push(child)
    }

    // Flatten trivial 1-child pass-through nodes with identical numeric value
    if (childNodes.length === 1 && childNodes[0]!.val === meta.val && depth > 0) {
      return childNodes[0]!
    }

    const formulaStr = String(meta.formula ?? '')
    return {
      formula: formulaStr,
      label: humanizeDebugFormula(formulaStr, names, locale),
      val: meta.val ?? 0,
      deps: childNodes,
    }
  }

  const root: FormulaDebugNode = pruneMeta(res.meta, 0) ?? {
    formula: String(res.meta?.formula ?? title),
    label: title,
    val: numericVal,
    deps: [],
  }

  const breakdown: InspectFormulaBreakdownItem[] = req.statKey
    ? [
        { label: locale === 'chs' ? '当前最终面板' : 'Final Stat', value: numericVal, isPct },
      ]
    : [
        { label: locale === 'chs' ? '攻击力' : 'ATK', value: stats.atk },
        { label: locale === 'chs' ? '生命值' : 'HP', value: stats.hp },
        { label: locale === 'chs' ? '防御力' : 'DEF', value: stats.def },
        { label: locale === 'chs' ? '元素精通' : 'EM', value: stats.eleMas },
        { label: locale === 'chs' ? '暴击率' : 'CRIT Rate', value: stats.uncappedCritRate_ ?? stats.critRate_, isPct: true },
        { label: locale === 'chs' ? '暴击伤害' : 'CRIT DMG', value: stats.critDMG_, isPct: true },
        { label: locale === 'chs' ? '全伤加成' : 'All DMG%', value: stats.all_dmg_ ?? 0, isPct: true },
      ]

  return {
    title,
    value: numericVal,
    isPct,
    root,
    breakdown,
    readable,
  }
}

export const giLists = {
  characters: allCharacterKeys,
  weapons: allWeaponKeys,
  artifactSets: allArtifactSetKeys,
  artifactSlots: allArtifactSlotKeys,
  substats: allSubstatKeys,
} as const

export { getMainStatValue } from '@genshin-optimizer/gi/util'

/** Collect every varying input used by the target and its feasibility constraints. */
export function getOptimizationStatDependencies(req: OptimizeArtifactsRequest, artifacts: readonly ICachedArtifact[]): ReadonlySet<string> {
  const tags = [
    ...(req.statFilters ?? []).map(f => ({ ...StatFilterTagToTag(f.tag), src: '0' as const, ...(req.frames?.length ? { preset: 'preset0' as Preset } : {}) })),
    ...(req.customConstraints ?? []).map(c => c.tag),
  ]
  return createArtifactStatEvaluator({ ...req, artifacts }, tags).dependencies
}
