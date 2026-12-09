import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import { resolveStellarField } from './StellarField'
import { allStats } from '@genshin-optimizer/gi/stats'
import { transformativeReactionLevelMultipliers } from '@genshin-optimizer/gi/keymap'
import type { Preset } from '@genshin-optimizer/game-opt/engine'
import type { NumNode } from '@genshin-optimizer/pando/engine'
import {
  cmpGE,
  constant,
  lookup,
  max,
  min,
  prod,
  sum,
  sumfrac,
} from '@genshin-optimizer/pando/engine'
import type { Tag } from '@genshin-optimizer/gi/formula'
import { enemy, own, percent, Read } from '@genshin-optimizer/gi/formula'
import {
  getRegisteredBetaPack,
  type BetaMemberContext,
  type BetaPandoSdk,
  type BetaStellarDirectDmgParams,
} from './BetaPackRegistry'

export type LunarReactionVariant = 'lunarcharged' | 'lunarbloom' | 'lunarcrystallize'
export type StellarReactionVariant = 'stellarconduct' | 'stellarswirl'
export type SpecialReactionVariant = LunarReactionVariant | StellarReactionVariant

export interface SpecialReactionSkillSpec {
  variant: SpecialReactionVariant
  resist: ElementKey
  /** Direct reaction multiplier from GO WR (`lunar.ts` / `stellar.ts`) */
  reactionMult: number
  /** Only treated as special reaction DMG at/above this constellation (e.g. Nefer C6 skill_nefer2Dmg) */
  minConstellation?: number
}

export function isLunarVariant(v: SpecialReactionVariant): v is LunarReactionVariant {
  return v === 'lunarcharged' || v === 'lunarbloom' || v === 'lunarcrystallize'
}

/**
 * Exact catalog of direct Lunar & Stellar reaction skills from upstream GO WR sheets
 * (`vendor/genshin-optimizer/libs/gi/sheets/src/Characters/*\/index.tsx`),
 * which upstream Pando v10.40.0 temporarily stubbed as normal `customDmg`/`dmg`.
 */
const SPECIAL_REACTION_SKILLS: Record<string, SpecialReactionSkillSpec> = {
  'Wriothesley:skill_hit3StellarDmg': { variant: 'stellarconduct', resist: 'cryo', reactionMult: 1 },
  'Wriothesley:skill_hit5StellarDmg': { variant: 'stellarconduct', resist: 'cryo', reactionMult: 1 },
  'Wriothesley:charged_lusterStellarDmg': { variant: 'stellarconduct', resist: 'cryo', reactionMult: 1 },
  'Wriothesley:c6_hit5StellarDmg': { variant: 'stellarconduct', resist: 'cryo', reactionMult: 1, minConstellation: 6 },
  'Wriothesley:c6_lusterStellarDmg': { variant: 'stellarconduct', resist: 'cryo', reactionMult: 1, minConstellation: 6 },
  'Zibai:skill_stride2FirstDmg': { variant: 'lunarcrystallize', resist: 'geo', reactionMult: 1.6 },
  // === Lunar-Charged (月感电直伤: ×3, Electro RES, ignores DEF, no Electro/Burst DMG%) ===
  'Flins:burst_middleLunarDmg': { variant: 'lunarcharged', resist: 'electro', reactionMult: 3 },
  'Flins:burst_finalLunarDmg': { variant: 'lunarcharged', resist: 'electro', reactionMult: 3 },
  'Flins:burst_thunderDmg': { variant: 'lunarcharged', resist: 'electro', reactionMult: 3 },
  'Flins:burst_thunderAddlDmg': { variant: 'lunarcharged', resist: 'electro', reactionMult: 3 },
  'Flins:c2': { variant: 'lunarcharged', resist: 'electro', reactionMult: 3 },

  'Ineffa:a1': { variant: 'lunarcharged', resist: 'electro', reactionMult: 3 },
  'Ineffa:c2': { variant: 'lunarcharged', resist: 'electro', reactionMult: 3 },
  'Ineffa:c6': { variant: 'lunarcharged', resist: 'electro', reactionMult: 3 },

  'Columbina:skill_lunarchargedDmg': { variant: 'lunarcharged', resist: 'electro', reactionMult: 3 },

  // === Lunar-Bloom (月绽放直伤: ×1, Dendro RES, ignores DEF, no Dendro/Skill DMG%) ===
  'Columbina:charged_dewDmg': { variant: 'lunarbloom', resist: 'dendro', reactionMult: 1 },
  'Columbina:skill_lunarbloomDmg': { variant: 'lunarbloom', resist: 'dendro', reactionMult: 1 },

  'Lauma:skill_hold2Dmg': { variant: 'lunarbloom', resist: 'dendro', reactionMult: 1 },
  'Lauma:c6_dmg1': { variant: 'lunarbloom', resist: 'dendro', reactionMult: 1 },
  'Lauma:c6_dmg2': { variant: 'lunarbloom', resist: 'dendro', reactionMult: 1 },

  'Nefer:skill_shade1Dmg': { variant: 'lunarbloom', resist: 'dendro', reactionMult: 1 },
  'Nefer:skill_shade2Dmg': { variant: 'lunarbloom', resist: 'dendro', reactionMult: 1 },
  'Nefer:skill_shade3Dmg': { variant: 'lunarbloom', resist: 'dendro', reactionMult: 1 },
  'Nefer:c6': { variant: 'lunarbloom', resist: 'dendro', reactionMult: 1 },
  'Nefer:skill_nefer2Dmg': {
    variant: 'lunarbloom',
    resist: 'dendro',
    reactionMult: 1,
    minConstellation: 6,
  },

  // === Lunar-Crystallize (月结晶直伤: ×1.6, Geo RES, ignores DEF, no Geo/Skill DMG%) ===
  'Columbina:skill_lunarcrystallizeDmg': {
    variant: 'lunarcrystallize',
    resist: 'geo',
    reactionMult: 1.6,
  },

  'Zibai:skill_stride2Dmg': { variant: 'lunarcrystallize', resist: 'geo', reactionMult: 1.6 },
  'Zibai:skill_shift4GleamDmg': { variant: 'lunarcrystallize', resist: 'geo', reactionMult: 1.6 },
  'Zibai:burst_skill2Dmg': { variant: 'lunarcrystallize', resist: 'geo', reactionMult: 1.6 },

  'Linnea:skill_hammerDmg': { variant: 'lunarcrystallize', resist: 'geo', reactionMult: 1.6 },
  'Linnea:skill_crushDmg': { variant: 'lunarcrystallize', resist: 'geo', reactionMult: 1.6 },

  // === Stellar-Conduct (星导直伤: ×1, Electro/Cryo RES, ignores DEF) ===
  'Mitya:charged_detonationStellarDmg': { variant: 'stellarconduct', resist: 'electro', reactionMult: 1 },
  'Mitya:skill_steadyConsumptionDmg': { variant: 'stellarconduct', resist: 'electro', reactionMult: 1 },
  'Mitya:skill_steadyDetonationDmg': { variant: 'stellarconduct', resist: 'electro', reactionMult: 1 },
  'Mitya:burst_stellarDmg': { variant: 'stellarconduct', resist: 'electro', reactionMult: 1 },
  'Odette:skill_codaStellarconductDmg': { variant: 'stellarconduct', resist: 'cryo', reactionMult: 1 },
  'Odette:skill_plumeStellarconductDmg': { variant: 'stellarconduct', resist: 'cryo', reactionMult: 1 },
  'Odette:skill_wingStellarconductDmg': { variant: 'stellarconduct', resist: 'cryo', reactionMult: 1 },
  'Odette:c1_stellarconduct_dmg': { variant: 'stellarconduct', resist: 'cryo', reactionMult: 1 },
  'Odette:c4_stellarconduct_dmg': { variant: 'stellarconduct', resist: 'cryo', reactionMult: 1 },
  'Sandrone:charged_beamStellarDmg': { variant: 'stellarconduct', resist: 'cryo', reactionMult: 1 },
  'Sandrone:c4': { variant: 'stellarconduct', resist: 'cryo', reactionMult: 1, minConstellation: 4 },
  'Sandrone:c6_dmg2': { variant: 'stellarconduct', resist: 'cryo', reactionMult: 1, minConstellation: 6 },
  'Sandrone:skill_prismStellarDmg': { variant: 'stellarconduct', resist: 'cryo', reactionMult: 1 },
  'Sandrone:burst_rayStellarDmg': { variant: 'stellarconduct', resist: 'cryo', reactionMult: 1 },
  'Qiqi:burst_stellar': { variant: 'stellarconduct', resist: 'cryo', reactionMult: 1 },
  'YaeMiko:a1_stellar': { variant: 'stellarconduct', resist: 'electro', reactionMult: 1 },
  'YaeMiko:lock_stellar': { variant: 'stellarconduct', resist: 'electro', reactionMult: 1 },
  'Cyno:a1_bolt_stellar': { variant: 'stellarconduct', resist: 'electro', reactionMult: 1 },
  'TravelerCryo:burst_javelinStellarconductDmg': {
    variant: 'stellarconduct',
    resist: 'cryo',
    reactionMult: 1,
  },
  'TravelerCryo:lockedPassive_stellarconductDmg1': {
    variant: 'stellarconduct',
    resist: 'cryo',
    reactionMult: 1,
  },
  'TravelerCryo:lockedPassive_stellarconductDmg2': {
    variant: 'stellarconduct',
    resist: 'cryo',
    reactionMult: 1,
  },

  // === Stellar-Swirl (星旋直伤: ×1, Anemo/Cryo RES, ignores DEF) ===
  'Sandrone:charged_beamSsDmg': { variant: 'stellarswirl', resist: 'cryo', reactionMult: 1 },
  'Sandrone:c4_ssDmg': { variant: 'stellarswirl', resist: 'cryo', reactionMult: 1, minConstellation: 4 },
  'Sandrone:c6_ssDmg': { variant: 'stellarswirl', resist: 'cryo', reactionMult: 1, minConstellation: 6 },
  'Odette:skill_codaStellarswirlDmg': { variant: 'stellarswirl', resist: 'cryo', reactionMult: 1 },
  'Odette:skill_plumeStellarswirlDmg': { variant: 'stellarswirl', resist: 'cryo', reactionMult: 1 },
  'Odette:skill_wingStellarswirlDmg': { variant: 'stellarswirl', resist: 'cryo', reactionMult: 1 },
  'Odette:c1_stellarswirl_dmg': { variant: 'stellarswirl', resist: 'cryo', reactionMult: 1 },
  'Odette:c4_stellarswirl_dmg': { variant: 'stellarswirl', resist: 'cryo', reactionMult: 1 },
  'Sandrone:skill_prismSsDmg': { variant: 'stellarswirl', resist: 'cryo', reactionMult: 1 },
  'Sandrone:burst_raySsDmg': { variant: 'stellarswirl', resist: 'cryo', reactionMult: 1 },
  'Vesna:skill_sword2SpiritStellarswirlDmg': { variant: 'stellarswirl', resist: 'anemo', reactionMult: 1 },
  'Vesna:skill_sword3SpiritStellarswirlDmg': { variant: 'stellarswirl', resist: 'anemo', reactionMult: 1 },
  'Vesna:skill_sword3SpiritFinalStellarswirlDmg': {
    variant: 'stellarswirl',
    resist: 'anemo',
    reactionMult: 1,
  },
  'Vesna:burst_spiritStellarswirlDmg': { variant: 'stellarswirl', resist: 'anemo', reactionMult: 1 },
  'Vesna:constellation6_swordStellarswirlDmg': {
    variant: 'stellarswirl',
    resist: 'anemo',
    reactionMult: 1,
  },
  'TravelerCryo:burst_javelinStellarswirlDmg': { variant: 'stellarswirl', resist: 'cryo', reactionMult: 1 },
  'TravelerCryo:lockedPassive_stellarswirlDmg1': { variant: 'stellarswirl', resist: 'cryo', reactionMult: 1 },
  'TravelerCryo:lockedPassive_stellarswirlDmg2': { variant: 'stellarswirl', resist: 'cryo', reactionMult: 1 },
  'YumemizukiMizuki:skill_contSsDmg': { variant: 'stellarswirl', resist: 'anemo', reactionMult: 1 },
}

export function getFormulaSpecialReactionMeta(
  sheet: string,
  name: string
): SpecialReactionSkillSpec | null {
  const builtin = SPECIAL_REACTION_SKILLS[`${sheet}:${name}`]
  if (builtin) return builtin
  const betaPatch = getRegisteredBetaPack()?.specialReactionMetaPatch[`${sheet}:${name}`]
  if (betaPatch) {
    return {
      variant: betaPatch.variant,
      resist: betaPatch.resist,
      reactionMult: betaPatch.reactionMult,
    }
  }
  return null
}

export interface OverlayMemberInfo {
  level?: number
  src: '0' | '1' | '2' | '3'
  charKey: CharacterKey
  element: ElementKey
  ascension: number
  constellation: number
  isMoonsign: boolean
}

export interface OverlayCustomBuffs {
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

export interface FormulaStageNode { label: string; node: NumNode; operation: 'base' | 'multiply' | 'add' }
export interface OverlayTeamContext {
  explain?: { node: NumNode; stages: FormulaStageNode[] }[]
  members: OverlayMemberInfo[]
  moonsignCount: number
  conditionals: ReadonlyArray<{
    src: '0' | '1' | '2' | '3' | 'all'
    sheet: string
    name: string
    value: number | string
  }>
  customBuffs?: OverlayCustomBuffs
  betaMembers?: BetaMemberContext[]
  activeMember?: '0' | '1' | '2' | '3'
  betaSdk?: BetaPandoSdk
}

export function getSpecialReactionSkillSpec(
  tag: Tag,
  mainConstellation: number
): SpecialReactionSkillSpec | null {
  if (tag.qt !== 'formula' || tag.q !== 'dmg' || !tag.sheet || !tag.name) return null
  const spec =
    SPECIAL_REACTION_SKILLS[`${tag.sheet}:${tag.name}`] ??
    (() => {
      const betaPatch = getRegisteredBetaPack()?.specialReactionMetaPatch[`${tag.sheet}:${tag.name}`]
      return betaPatch
        ? {
            variant: betaPatch.variant,
            resist: betaPatch.resist,
            reactionMult: betaPatch.reactionMult,
          }
        : undefined
    })()
  if (!spec) return null
  if (spec.minConstellation !== undefined && mainConstellation < spec.minConstellation) {
    return null
  }
  return spec
}

function readMemberFinal(src: '0' | '1' | '2' | '3', q: 'hp' | 'atk' | 'def' | 'eleMas'): NumNode {
  return new Read({ et: 'own', sheet: 'agg', src, qt: 'final', q }, undefined)
}

function readMemberParam(src: '0' | '1' | '2' | '3', sheet: CharacterKey, name: string): NumNode {
  return new Read({ et: 'own', sheet, src, qt: 'formula', q: 'param', name }, undefined)
}

function hasActiveCond(
  ctx: OverlayTeamContext,
  src: '0' | '1' | '2' | '3',
  sheet: string,
  name: string
): boolean {
  const found = ctx.conditionals.find((c) => c.src === src && c.sheet === sheet && c.name === name)
  if (!found) return false
  if (typeof found.value === 'number') return found.value > 0
  return found.value !== '' && found.value !== '0'
}

function getNumericCond(
  ctx: OverlayTeamContext,
  src: '0' | '1' | '2' | '3',
  sheet: string,
  name: string
): number {
  const found = ctx.conditionals.find((c) => c.src === src && c.sheet === sheet && c.name === name)
  if (!found) return 0
  const n = Number(found.value)
  return Number.isFinite(n) && n > 0 ? n : 0
}

/**
 * Computes the separated `baseDmg_` (基础倍率提升区) & `specialDmg_` (濯升独立乘区)
 * terms that upstream Pando v10.40.0 sheets lumped into `premod.dmg_[variant]`,
 * so we can cleanly subtract them from `dmg_[variant]` and multiply them in their
 * exact independent multiplicative buckets matching GO WR `special.ts`.
 */
function buildSeparatedBuckets(
  variant: SpecialReactionVariant,
  ctx: OverlayTeamContext,
  /** Member whose hit/reaction owns self-only elevation buckets. Defaults to focused. */
  selfSrc: '0' | '1' | '2' | '3' = '0'
): {
  baseDmgNodes: NumNode[]
  specialDmgNodes: NumNode[]
  customBaseDmgNodes: NumNode[]
  customSpecialDmgNodes: NumNode[]
  extraVariantDmgNodes: NumNode[]
} {
  const baseDmgNodes: NumNode[] = []
  const specialDmgNodes: NumNode[] = []
  const customBaseDmgNodes: NumNode[] = []
  const customSpecialDmgNodes: NumNode[] = []
  const extraVariantDmgNodes: NumNode[] = []
  const gleam = ctx.moonsignCount >= 2

  for (const m of ctx.members) {
    const { src, charKey, constellation } = m
    const isSelf = src === selfSrc

    // === 1. A0 Base DMG Bonus (`*_baseDmg_`) — team-wide in both WR and Pando ===
    if (variant === 'lunarcharged') {
      if (charKey === 'Flins') {
        baseDmgNodes.push(readMemberParam(src, 'Flins', 'a0_base_lc_dmg_'))
      } else if (charKey === 'Ineffa') {
        baseDmgNodes.push(readMemberParam(src, 'Ineffa', 'a0_base_lc_dmg_'))
      } else if (charKey === 'Columbina') {
        baseDmgNodes.push(readMemberParam(src, 'Columbina', 'a0_lunar_baseDmg_'))
      }
    } else if (variant === 'lunarbloom') {
      if (charKey === 'Columbina') {
        baseDmgNodes.push(readMemberParam(src, 'Columbina', 'a0_lunar_baseDmg_'))
      } else if (charKey === 'Lauma') {
        baseDmgNodes.push(readMemberParam(src, 'Lauma', 'a0_lunarbloom_baseDmg_'))
      } else if (charKey === 'Nefer') {
        baseDmgNodes.push(readMemberParam(src, 'Nefer', 'a0_lunarbloom_baseDmg_'))
      }
    } else if (variant === 'lunarcrystallize') {
      if (charKey === 'Columbina') {
        baseDmgNodes.push(readMemberParam(src, 'Columbina', 'a0_lunar_baseDmg_'))
      } else if (charKey === 'Zibai') {
        baseDmgNodes.push(readMemberParam(src, 'Zibai', 'a0_lunarcrystallize_baseDmg_'))
      } else if (charKey === 'Linnea') {
        baseDmgNodes.push(readMemberParam(src, 'Linnea', 'a0_lunarcrystallize_baseDmg_'))
      }
    } else if (variant === 'stellarconduct') {
      if (charKey === 'Mitya') {
        baseDmgNodes.push(readMemberParam(src, 'Mitya', 'a0_stellarconduct_baseDmg_'))
      } else if (charKey === 'Odette') {
        baseDmgNodes.push(readMemberParam(src, 'Odette', 'a0_stellarconduct_baseDmg_'))
      } else if (charKey === 'Sandrone') {
        baseDmgNodes.push(readMemberParam(src, 'Sandrone', 'a0_stellarconduct_baseDmg_'))
      } else if (charKey === 'TravelerCryo') {
        baseDmgNodes.push(readMemberParam(src, 'TravelerCryo', 'a0_stellarconduct_baseDmg_'))
      }
    } else if (variant === 'stellarswirl') {
      if (charKey === 'Odette') {
        baseDmgNodes.push(readMemberParam(src, 'Odette', 'a0_stellarswirl_baseDmg_'))
      } else if (charKey === 'Sandrone') {
        baseDmgNodes.push(readMemberParam(src, 'Sandrone', 'a0_stellarswirl_baseDmg_'))
      } else if (charKey === 'Vesna') {
        baseDmgNodes.push(readMemberParam(src, 'Vesna', 'a0_stellarswirl_baseDmg_'))
      } else if (charKey === 'TravelerCryo') {
        baseDmgNodes.push(readMemberParam(src, 'TravelerCryo', 'a0_stellarswirl_baseDmg_'))
      }
    }

    // === 2. Elevation / Special Multiplier (`*_specialDmg_`, 濯升独立乘区) ===
    if (isLunarVariant(variant) && charKey === 'Columbina' && constellation >= 1) {
      const sp = allStats.char.skillParam.Columbina
      let totalSpec = 0
      if (constellation >= 1) totalSpec += sp.constellation1[6] ?? 0
      if (constellation >= 2) totalSpec += sp.constellation2[6] ?? 0
      if (constellation >= 3) totalSpec += sp.constellation3[0] ?? 0
      if (constellation >= 4) totalSpec += sp.constellation4[5] ?? 0
      if (constellation >= 5) totalSpec += sp.constellation5[0] ?? 0
      if (constellation >= 6) totalSpec += sp.constellation6[1] ?? 0
      if (totalSpec > 0) specialDmgNodes.push(percent(totalSpec))
    }

    if (variant === 'lunarcharged' && charKey === 'Flins' && constellation >= 6) {
      const sp = allStats.char.skillParam.Flins
      const selfSpec = isSelf ? (sp.constellation6[0] ?? 0) : 0
      const teamSpec = gleam ? (sp.constellation6[1] ?? 0) : 0
      const totalSpec = selfSpec + teamSpec
      if (totalSpec > 0) specialDmgNodes.push(percent(totalSpec))
    }

    if (variant === 'lunarbloom' && gleam && constellation >= 6) {
      if (charKey === 'Lauma') {
        const v = allStats.char.skillParam.Lauma.constellation6[5] ?? 0
        if (v > 0) specialDmgNodes.push(percent(v))
      } else if (charKey === 'Nefer' && isSelf) {
        const v = allStats.char.skillParam.Nefer.constellation6[2] ?? 0
        if (v > 0) specialDmgNodes.push(percent(v))
      }
    }

    if (variant === 'lunarcrystallize' && constellation >= 6) {
      if (charKey === 'Zibai' && isSelf) {
        const pts = getNumericCond(ctx, src, 'Zibai', 'c6Point')
        const perPt = allStats.char.skillParam.Zibai.constellation6[0] ?? 0
        if (pts > 0 && perPt > 0) specialDmgNodes.push(percent(pts * perPt))
      } else if (charKey === 'Linnea' && gleam) {
        const v = allStats.char.skillParam.Linnea.constellation6[0] ?? 0
        if (v > 0) specialDmgNodes.push(percent(v))
      }
    }

    if (variant === 'stellarconduct' && charKey === 'Mitya' && constellation >= 6) {
      const v = allStats.char.skillParam.Mitya.constellation6[1] ?? 0
      if (v > 0) specialDmgNodes.push(percent(v))
    }
    if ((variant === 'stellarconduct' || variant === 'stellarswirl') && charKey === 'Sandrone' && isSelf && constellation >= 6) {
      const v = allStats.char.skillParam.Sandrone.constellation6[2] ?? 0
      if (v > 0) specialDmgNodes.push(percent(v))
    }
    if (variant === 'stellarswirl' && charKey === 'Vesna' && isSelf && constellation >= 6) {
      const v = allStats.char.skillParam.Vesna.constellation6[3] ?? 0
      if (v > 0) specialDmgNodes.push(percent(v))
    }
    if ((variant === 'stellarconduct' || variant === 'stellarswirl') && charKey === 'Odette' && constellation >= 6) {
      const sp = allStats.char.skillParam.Odette
      if (isSelf) {
        const v = sp.constellation6[1] ?? 0
        if (v > 0) specialDmgNodes.push(percent(v))
      }
      if (getNumericCond(ctx, src, 'Odette', 'a1TeamSplendor') >= 1) {
        const v = sp.constellation6[0] ?? 0
        if (v > 0) specialDmgNodes.push(percent(v))
      }
    }
    if (variant === 'stellarswirl' && charKey === 'Vodyanitsa' && constellation >= 6) {
      if (hasActiveCond(ctx, src, 'Vodyanitsa', 'skillSong')) {
        const v = allStats.char.skillParam.Vodyanitsa.constellation6[0] ?? 0
        if (v > 0) specialDmgNodes.push(percent(v))
      }
    }
  }

  // === 2b. Custom Bonus Buffs (`*_baseDmg_` & `*_specialDmg_`, never added to Pando `dmg_[variant]`) ===
  if (ctx.customBuffs) {
    const customBaseKey: Record<SpecialReactionVariant, keyof OverlayCustomBuffs> = {
      lunarcharged: 'lunarCharged_baseDmg_',
      lunarbloom: 'lunarBloom_baseDmg_',
      lunarcrystallize: 'lunarCrystallize_baseDmg_',
      stellarconduct: 'stellarConduct_baseDmg_',
      stellarswirl: 'stellarSwirl_baseDmg_',
    }
    const customSpecialKey: Record<SpecialReactionVariant, keyof OverlayCustomBuffs> = {
      lunarcharged: 'lunarCharged_specialDmg_',
      lunarbloom: 'lunarBloom_specialDmg_',
      lunarcrystallize: 'lunarCrystallize_specialDmg_',
      stellarconduct: 'stellarConduct_specialDmg_',
      stellarswirl: 'stellarSwirl_specialDmg_',
    }
    const baseVal = ctx.customBuffs[customBaseKey[variant]]
    if (baseVal) customBaseDmgNodes.push(constant(baseVal / 100))
    const specVal = ctx.customBuffs[customSpecialKey[variant]]
    if (specVal) customSpecialDmgNodes.push(constant(specVal / 100))
  }

  // === 3. Non-Moonsign Teammate Moonsign Ascendant Buff (`moonsignAfterSkillBurst`, non-stacking max 36%) ===
  if (isLunarVariant(variant) && gleam) {
    const nonMoonsignCandidates: NumNode[] = []
    for (const m of ctx.members) {
      if (m.isMoonsign) continue
      const active =
        hasActiveCond(ctx, m.src, m.charKey, 'moonsignAfterSkillBurst') ||
        hasActiveCond(ctx, m.src, 'moonsign', 'moonsignAfterSkillBurst')
      if (!active) continue

      let scalingNode: NumNode
      switch (m.element) {
        case 'pyro':
        case 'electro':
        case 'cryo':
          scalingNode = prod(readMemberFinal(m.src, 'atk'), 1 / 100, percent(0.009))
          break
        case 'hydro':
          scalingNode = prod(readMemberFinal(m.src, 'hp'), 1 / 1000, percent(0.006))
          break
        case 'geo':
          scalingNode = prod(readMemberFinal(m.src, 'def'), 1 / 100, percent(0.01))
          break
        case 'anemo':
        case 'dendro':
          scalingNode = prod(readMemberFinal(m.src, 'eleMas'), 1 / 100, percent(0.0225))
          break
      }
      nonMoonsignCandidates.push(min(scalingNode, percent(0.36)))
    }
    if (nonMoonsignCandidates.length === 1) {
      extraVariantDmgNodes.push(nonMoonsignCandidates[0]!)
    } else if (nonMoonsignCandidates.length > 1) {
      extraVariantDmgNodes.push(max(...nonMoonsignCandidates))
    }
  }

  const betaPack = getRegisteredBetaPack()
  if (
    betaPack?.getStellarExtraBuckets &&
    (variant === 'stellarconduct' || variant === 'stellarswirl') &&
    ctx.betaMembers &&
    ctx.betaSdk
  ) {
    const extra = betaPack.getStellarExtraBuckets(
      variant,
      {
        members: ctx.betaMembers,
        activeMember: ctx.activeMember ?? '0',
        conditionals: ctx.conditionals,
      },
      ctx.betaSdk
    )
    // Beta pack entries (e.g. Anastasya / Danica) never inject A0 baseDmg_ or C2/C6 specialDmg_
    // into Pando `premod.dmg_[variant]`, so route them to the non-subtracted custom buckets.
    if (extra.baseDmgNodes?.length) customBaseDmgNodes.push(...extra.baseDmgNodes)
    if (extra.specialDmgNodes?.length) customSpecialDmgNodes.push(...extra.specialDmgNodes)
  }

  return { baseDmgNodes, specialDmgNodes, customBaseDmgNodes, customSpecialDmgNodes, extraVariantDmgNodes }
}

/** Party-wide flat damage applies to both direct and ordinary lunar crystallize. */
function buildLinneaTeamDmgInc(ctx: OverlayTeamContext): NumNode[] {
  return ctx.members.filter(m => m.charKey === 'Linnea' && m.constellation >= 1)
    .map(m => readMemberParam(m.src, 'Linnea', 'c1TeamStacks_lunarcrystallize_dmgInc'))
}

/**
 * Extracts skill-local `directDmgInc` that Pando's stubbed sheets added into `formula.base`
 * (plus cross-team flat directDmgInc like Lauma Q/C2 Pale Hymn & Illuga Q/A4) so it is placed
 * in the exact GO WR slot: AFTER `reactionMult * transformative_dmg_ * (1 + baseDmg_)`
 * and BEFORE `critMulti * (1 + specialDmg_) * postRes`.
 */
function buildDirectDmgIncAdjustments(
  tag: Tag,
  variant: SpecialReactionVariant,
  ctx: OverlayTeamContext
): {
  /** Nodes to subtract from Pando's `formula.base` because Pando mixed flat dmgInc into `formula.base` */
  subtractFromBase: NumNode[]
  /** Nodes to add to `directDmgInc` (outside reactionMult/baseDmg_, inside crit/specialDmg/res) */
  addToDirectDmgInc: NumNode[]
  /** Skill-local extra reaction DMG% (e.g. Zibai C1 first stride) */
  skillLocalReactionDmg_: NumNode[]
} {
  const subtractFromBase: NumNode[] = []
  const addToDirectDmgInc: NumNode[] = []
  const skillLocalReactionDmg_: NumNode[] = []
  const main = ctx.members[0]
  if (!main) return { subtractFromBase, addToDirectDmgInc, skillLocalReactionDmg_ }

  const key = `${tag.sheet}:${tag.name === 'skill_stride2FirstDmg' ? 'skill_stride2Dmg' : tag.name}`

  // Columbina C4 flat Lunar DMG Inc (Pando added to skill's formula.base)
  if (key === 'Columbina:skill_lunarchargedDmg' && main.constellation >= 4) {
    const n = readMemberParam('0', 'Columbina', 'c4Buff_lunarcharged_dmgInc')
    subtractFromBase.push(n)
    addToDirectDmgInc.push(n)
  } else if (key === 'Columbina:skill_lunarbloomDmg' && main.constellation >= 4) {
    const n = readMemberParam('0', 'Columbina', 'c4Buff_lunarbloom_dmgInc')
    subtractFromBase.push(n)
    addToDirectDmgInc.push(n)
  } else if (key === 'Columbina:skill_lunarcrystallizeDmg' && main.constellation >= 4) {
    const n = readMemberParam('0', 'Columbina', 'c4Buff_lunarcrystallize_dmgInc')
    subtractFromBase.push(n)
    addToDirectDmgInc.push(n)
  }

  // Lauma Pale Hymn flat Lunar-Bloom DMG Inc (applies to self AND teammates like Nefer/Columbina!)
  if (variant === 'lunarbloom') {
    for (const m of ctx.members) {
      if (m.charKey !== 'Lauma') continue
      const qInc = readMemberParam(m.src, 'Lauma', 'burstPaleHymn_lunarbloom_dmgInc')
      const c2Inc = m.constellation >= 2
        ? readMemberParam(m.src, 'Lauma', 'c2PaleHymn_lunarbloom_dmgInc')
        : constant(0)
      addToDirectDmgInc.push(qInc, c2Inc)
      if (m.src === '0' && (key === 'Lauma:skill_hold2Dmg' || key === 'Lauma:c6_dmg1' || key === 'Lauma:c6_dmg2')) {
        subtractFromBase.push(qInc, c2Inc)
      }
    }
  }

  // Zibai A1/C2 stride flat DMG Inc + C1 first stride +220% lunarcrystallize DMG%
  if (key === 'Zibai:skill_stride2Dmg') {
    if (main.ascension >= 1) {
      const a1Inc = readMemberParam('0', 'Zibai', 'a1Moonfall_stride_dmgInc')
      subtractFromBase.push(a1Inc)
      addToDirectDmgInc.push(a1Inc)
    }
    if (main.constellation >= 2 && main.ascension >= 1 && ctx.moonsignCount >= 2 && hasActiveCond(ctx, '0', 'Zibai', 'a1Moonfall')) {
      const c2Inc = readMemberParam('0', 'Zibai', 'c2Moonfall_stride_dmgInc')
      subtractFromBase.push(c2Inc)
      addToDirectDmgInc.push(c2Inc)
    }
    if (main.constellation >= 1 && tag.name === 'skill_stride2FirstDmg') {
      const c1Dmg = allStats.char.skillParam.Zibai.constellation1[0] ?? 0
      if (c1Dmg > 0) skillLocalReactionDmg_.push(percent(c1Dmg))
    }
  }

  // Linnea C1 flat Lunar-Crystallize DMG Inc
  if (key === 'Linnea:skill_hammerDmg' && main.constellation >= 1) {
    const n = readMemberParam('0', 'Linnea', 'c1TeamStacks_lunarcrystallize_dmgInc')
    subtractFromBase.push(n)
  } else if (key === 'Linnea:skill_crushDmg' && main.constellation >= 1) {
    const n = readMemberParam('0', 'Linnea', 'c1LumiStacks_lunarcrystallize_dmgInc')
    subtractFromBase.push(n)
    // Lumi's crush replaces the team charge, rather than stacking with it.
    addToDirectDmgInc.push(sum(n, prod(-1,
      readMemberParam('0', 'Linnea', 'c1TeamStacks_lunarcrystallize_dmgInc'))))
  }
  if (variant === 'lunarcrystallize') addToDirectDmgInc.push(...buildLinneaTeamDmgInc(ctx))

  // Team-wide Pando `formula.base[variant]` (e.g. Illuga Q/A4 lunarcrystallize_dmgInc, Qiqi C6, Mizuki C1)
  if (main.charKey === 'Wriothesley' && main.constellation >= 1 && variant === 'stellarconduct') {
    const fifth = tag.name === 'skill_hit5StellarDmg' || tag.name === 'c6_hit5StellarDmg'
    const luster = tag.name === 'charged_lusterStellarDmg' || tag.name === 'c6_lusterStellarDmg'
    if ((fifth && hasActiveCond(ctx, '0', 'Wriothesley', 'c1Luster')) || (luster && hasActiveCond(ctx, '0', 'Wriothesley', 'c15Hit'))) {
      skillLocalReactionDmg_.push(percent(allStats.char.skillParam.Wriothesley.constellation1[fifth ? 3 : 4]!))
    }
  }
  addToDirectDmgInc.push(
    new Read({ et: 'own', sheet: 'agg', src: '0', qt: 'formula', q: 'base', trans: variant }, undefined)
  )

  const betaPack = getRegisteredBetaPack()
  if (
    betaPack?.getStellarExtraBuckets &&
    (variant === 'stellarconduct' || variant === 'stellarswirl') &&
    ctx.betaMembers &&
    ctx.betaSdk
  ) {
    const extra = betaPack.getStellarExtraBuckets(
      variant,
      {
        members: ctx.betaMembers,
        activeMember: ctx.activeMember ?? '0',
        conditionals: ctx.conditionals,
      },
      ctx.betaSdk
    )
    if (extra.directDmgIncNodes?.length) addToDirectDmgInc.push(...extra.directDmgIncNodes)
  }

  return { subtractFromBase, addToDirectDmgInc, skillLocalReactionDmg_ }
}

/**
 * Builds an exact Pando `NumNode` implementing GO's official `specialReactionDmgNode`
 * (`vendor/genshin-optimizer/libs/gi/wr/src/reaction/special.ts`) for any Lunar or Stellar
 * direct reaction skill.
 *
 * Works seamlessly in BOTH `calc.compute(...)` (live stats & per-buff deltas)
 * AND `detach(...)` + `prune(...)` + `SolverWorker` (fast Branch-and-Bound artifact solver)!
 */
export function buildSpecialReactionTargetNode(
  tag: Tag,
  spec: SpecialReactionSkillSpec,
  ctx: OverlayTeamContext,
  preset?: Preset
): NumNode {
  const { variant, resist, reactionMult } = spec
  const presetObj = preset ? { preset } : {}

  // 1. Base talent scaling (`stat * talent%`) from Pando's `formula.base` for this skill
  const rawFormulaBase = new Read(
    { et: 'own', sheet: 'agg', src: '0', qt: 'formula', q: 'base', name: tag.name, ...presetObj },
    undefined
  )

  const { baseDmgNodes, specialDmgNodes, customBaseDmgNodes, customSpecialDmgNodes, extraVariantDmgNodes } =
    buildSeparatedBuckets(variant, ctx)
  const { subtractFromBase, addToDirectDmgInc, skillLocalReactionDmg_ } =
    buildDirectDmgIncAdjustments(tag, variant, ctx)

  const pureBaseScaling =
    subtractFromBase.length > 0
      ? sum(rawFormulaBase, ...subtractFromBase.map((n) => prod(-1, n)))
      : rawFormulaBase

  // 2. Reaction DMG% bucket: STRICTLY `trans: variant` entries ONLY!
  //    Subtract untagged `all_dmg_` (like Furina Q / custom dmg_) AND subtract the lumped
  //    `baseDmg_` / `specialDmg_` terms that Pando v10.40.0 put into `dmg_[variant]`.
  const rawVariantDmg_ = new Read(
    { et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'dmg_', trans: variant, ...presetObj },
    undefined
  )
  const untaggedAllDmg_ = new Read(
    { et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'dmg_', ...presetObj },
    undefined
  )
  const pureVariantDmg_ = sum(
    rawVariantDmg_,
    prod(-1, untaggedAllDmg_),
    ...baseDmgNodes.map((n) => prod(-1, n)),
    ...specialDmgNodes.map((n) => prod(-1, n)),
    ...extraVariantDmgNodes,
    ...skillLocalReactionDmg_
  )

  // 3. Transformative EM + Reaction DMG% multiplier: `1 + 6 * EM / (EM + 2000) + pureVariantDmg_`
  const emNode = new Read(
    { et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'eleMas', ...presetObj },
    undefined
  )
  const transformativeDmgMulti = sum(
    percent(1),
    prod(6, sumfrac(emNode, 2000)),
    pureVariantDmg_
  )

  // 4. Independent Base DMG multiplier (`1 + baseDmg_`)
  const allBaseDmgNodes = [...baseDmgNodes, ...customBaseDmgNodes]
  const baseDmgMulti =
    allBaseDmgNodes.length > 0 ? sum(percent(1), ...allBaseDmgNodes) : constant(1)

  // 5. Direct Base + Direct Flat DMG Inc
  const scaledReactionTerm = prod(
    pureBaseScaling,
    reactionMult,
    variant === 'stellarconduct' && (ctx.activeMember ?? '0') === '0'
      ? 1 + resolveStellarField(ctx.members.map(m => ({ key: m.charKey, ascension: m.ascension })), ctx.conditionals).multiplier : 1,
    transformativeDmgMulti,
    baseDmgMulti
  )
  const preCritDmg =
    addToDirectDmgInc.length > 0
      ? sum(scaledReactionTerm, ...addToDirectDmgInc)
      : scaledReactionTerm

  // 6. CRIT Rate & CRIT DMG: combined Read `{ ele: resist, trans: variant }` automatically captures
  //    generic, element-specific, variant-specific, AND compound (e.g. EpochalAdvent cryo+stellar) without double counting.
  const combinedCR = new Read(
    { et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'critRate_', ele: resist, trans: variant, name: tag.name, ...presetObj },
    undefined
  )
  const cappedCR = max(min(combinedCR, percent(1)), percent(0))

  const totalCD = new Read(
    { et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'critDMG_', ele: resist, trans: variant, name: tag.name, ...presetObj },
    undefined
  )

  const critMulti = lookup(own.common.critMode, {
    crit: sum(1, totalCD),
    nonCrit: constant(1),
    avg: sum(1, prod(cappedCR, totalCD)),
  })

  // 7. Independent Elevation / Special DMG multiplier (`1 + specialDmg_`)
  const allSpecialDmgNodes = [...specialDmgNodes, ...customSpecialDmgNodes]
  const specialDmgMulti =
    allSpecialDmgNodes.length > 0 ? sum(percent(1), ...allSpecialDmgNodes) : constant(1)

  // 8. Enemy Resistance Multiplier (IGNORES Enemy DEF: transDef = 1.0!)
  const enemyPostRes = enemy.common.postRes.with('ele', resist)

  const result = prod(preCritDmg, critMulti, specialDmgMulti, enemyPostRes)
  ctx.explain?.push({ node: result, stages: [
    {label:'天赋基础伤害', node:pureBaseScaling, operation:'base'},
    {label:'反应基础倍率', node:constant(reactionMult), operation:'multiply'},
    {label:'星辉领域倍率', node:constant(variant === 'stellarconduct' && (ctx.activeMember ?? '0') === '0' ? 1 + resolveStellarField(ctx.members.map(m => ({ key: m.charKey, ascension: m.ascension })), ctx.conditionals).multiplier : 1), operation:'multiply'},
    {label:'精通与反应增伤', node:transformativeDmgMulti, operation:'multiply'},
    {label:'基础伤害提升', node:baseDmgMulti, operation:'multiply'},
    {label:'额外基础伤害', node:sum(preCritDmg, prod(-1,scaledReactionTerm)), operation:'add'},
    {label:'暴击收益', node:critMulti, operation:'multiply'},
    {label:'独立伤害提升', node:specialDmgMulti, operation:'multiply'},
    {label:'敌人抗性', node:enemyPostRes, operation:'multiply'},
  ] })
  return result
}

/**
 * Evaluates a Beta Stellar-Conduct or Stellar-Swirl direct reaction skill using the exact
 * GO WR `specialReactionDmgNode` pipeline + `buildSeparatedBuckets(variant, ctx)`.
 */
export function buildStellarDirectDmgForBeta(
  params: BetaStellarDirectDmgParams,
  ctx: OverlayTeamContext
): NumNode {
  const { variant, resist, stat, mult, reactionMult = 1, preset } = params
  const presetObj = preset ? { preset } : {}

  const statNode = new Read(
    { et: 'own', sheet: 'agg', src: '0', qt: 'final', q: stat, ...presetObj },
    undefined
  )
  const scaledMult = params.multScale ? prod(mult, params.multScale) : constant(mult)
  const pureBaseScaling = prod(statNode, scaledMult)

  const { baseDmgNodes, specialDmgNodes, customBaseDmgNodes, customSpecialDmgNodes, extraVariantDmgNodes } =
    buildSeparatedBuckets(variant, ctx)

  const rawVariantDmg_ = new Read(
    { et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'dmg_', trans: variant, ...presetObj },
    undefined
  )
  const untaggedAllDmg_ = new Read(
    { et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'dmg_', ...presetObj },
    undefined
  )
  const pureVariantDmg_ = sum(
    rawVariantDmg_,
    prod(-1, untaggedAllDmg_),
    ...baseDmgNodes.map((n) => prod(-1, n)),
    ...specialDmgNodes.map((n) => prod(-1, n)),
    ...extraVariantDmgNodes,
    ...(params.extraVariantDmg_ ? [params.extraVariantDmg_] : [])
  )

  const emNode = new Read(
    { et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'eleMas', ...presetObj },
    undefined
  )
  const transformativeDmgMulti = sum(
    percent(1),
    prod(6, sumfrac(emNode, 2000)),
    pureVariantDmg_
  )

  const allBaseDmgNodes = [
    ...baseDmgNodes,
    ...customBaseDmgNodes,
    ...(params.extraBaseDmg_ ? [params.extraBaseDmg_] : []),
  ]
  const baseDmgMulti =
    allBaseDmgNodes.length > 0 ? sum(percent(1), ...allBaseDmgNodes) : constant(1)

  const scaledReactionTerm = prod(
    pureBaseScaling,
    reactionMult,
    variant === 'stellarconduct' && (ctx.activeMember ?? '0') === '0'
      ? 1 + resolveStellarField(ctx.members.map(m => ({ key: m.charKey, ascension: m.ascension })), ctx.conditionals).multiplier : 1,
    transformativeDmgMulti,
    baseDmgMulti
  )

  const directDmgIncRead = new Read(
    { et: 'own', sheet: 'agg', src: '0', qt: 'formula', q: 'base', trans: variant, ...presetObj },
    undefined
  )
  const betaPack = getRegisteredBetaPack()
  const betaDirectInc =
    betaPack?.getStellarExtraBuckets && ctx.betaMembers && ctx.betaSdk
      ? (betaPack.getStellarExtraBuckets(
          variant,
          {
            members: ctx.betaMembers,
            activeMember: ctx.activeMember ?? '0',
            conditionals: ctx.conditionals,
          },
          ctx.betaSdk
        ).directDmgIncNodes ?? [])
      : []
  const preCritDmg = sum(
    scaledReactionTerm,
    directDmgIncRead,
    ...(params.extraBaseDmg ? [params.extraBaseDmg] : []),
    ...betaDirectInc
  )

  // Combine generic + ele + trans + (ele+trans) in a single Read so e.g. EpochalAdvent
  // { ele: 'cryo', trans: 'stellarconduct' } ONLY applies to Cryo Stellar hits!
  const combinedCR = new Read(
    { et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'critRate_', ele: resist, trans: variant, ...presetObj },
    undefined
  )
  const cappedCR = max(
    min(
      sum(
        combinedCR,
        ...(params.extraCritRate_ ? [params.extraCritRate_] : [])
      ),
      percent(1)
    ),
    percent(0)
  )

  const combinedCD = new Read(
    { et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'critDMG_', ele: resist, trans: variant, ...presetObj },
    undefined
  )
  const totalCD = sum(
    combinedCD,
    ...(params.extraCritDMG_ ? [params.extraCritDMG_] : [])
  )

  const critMulti = lookup(own.common.critMode, {
    crit: sum(1, totalCD),
    nonCrit: constant(1),
    avg: sum(1, prod(cappedCR, totalCD)),
  })

  const allSpecialDmgNodes = [
    ...specialDmgNodes,
    ...customSpecialDmgNodes,
    ...(params.extraSpecialDmg_ ? [params.extraSpecialDmg_] : []),
    ...(params.extraElevation ? [params.extraElevation] : []),
  ]
  const specialDmgMulti =
    allSpecialDmgNodes.length > 0 ? sum(percent(1), ...allSpecialDmgNodes) : constant(1)

  const enemyPostRes = enemy.common.postRes.with('ele', resist)
  const result = prod(preCritDmg, critMulti, specialDmgMulti, enemyPostRes)
  ctx.explain?.push({ node: result, stages: [
    {label:'天赋基础伤害', node:pureBaseScaling, operation:'base'},
    {label:'反应基础倍率', node:constant(reactionMult), operation:'multiply'},
    {label:'星辉领域倍率', node:constant(variant === 'stellarconduct' && (ctx.activeMember ?? '0') === '0' ? 1 + resolveStellarField(ctx.members.map(m => ({ key: m.charKey, ascension: m.ascension })), ctx.conditionals).multiplier : 1), operation:'multiply'},
    {label:'精通与反应增伤', node:transformativeDmgMulti, operation:'multiply'},
    {label:'基础伤害提升', node:baseDmgMulti, operation:'multiply'},
    {label:'额外基础伤害', node:sum(preCritDmg, prod(-1,scaledReactionTerm)), operation:'add'},
    {label:'暴击收益', node:critMulti, operation:'multiply'},
    {label:'独立伤害提升', node:specialDmgMulti, operation:'multiply'},
    {label:'敌人抗性', node:enemyPostRes, operation:'multiply'},
  ] })
  return result
}

/** Official player transformative level multipliers (keymap), indexed by character level. */
export const TRANS_LVL_MULTIS_EXACT = transformativeReactionLevelMultipliers.slice(0, 101)

/**
 * Pick which party member's panel drives ordinary lunar transformative reaction DMG.
 * Prefers the focused/optimized character when they can trigger; otherwise the first
 * capable teammate (typical off-field 副C), then falls back to src '0'.
 */
export function resolveLunarReactionTriggerSrc(
  variant: 'lunarcharged' | 'lunarcrystallize',
  ctx: OverlayTeamContext
): '0' | '1' | '2' | '3' {
  const need = variant === 'lunarcharged' ? new Set(['hydro', 'electro']) : new Set(['hydro', 'geo'])
  const focused = ctx.members.find((m) => m.src === '0')
  if (focused && need.has(focused.element)) return '0'
  const offField = ctx.members.find((m) => m.src !== '0' && need.has(m.element))
  if (offField) return offField.src
  return '0'
}

/**
 * Computes exact transformative Lunar reaction DMG
 * (Lunar-Charged = 3 × lvlMulti × …, Lunar-Crystallize = 1.6 × lvlMulti × …)
 * using the triggerer's panel (level / EM / CR / CD / reaction DMG%),
 * plus separated Moonsign bucket totals for the Full Damage Sheet summary.
 */
export function buildTransformativeLunarNode(
  variant: 'lunarcharged' | 'lunarcrystallize',
  charLevel: number,
  ctx: OverlayTeamContext,
  triggerSrc: '0' | '1' | '2' | '3' = '0'
): {
  dmgNode: NumNode
  baseDmgNode: NumNode
  specialDmgNode: NumNode
  variantDmgNode: NumNode
} {
  const resist: ElementKey = variant === 'lunarcharged' ? 'electro' : 'geo'
  const reactionMult = variant === 'lunarcharged' ? 3 : 1.6
  const trigger = ctx.members.find((m) => m.src === triggerSrc)
  const lvlIdx = Math.max(1, Math.min(100, Math.round(trigger?.level ?? charLevel)))
  const lvlMulti = TRANS_LVL_MULTIS_EXACT[lvlIdx] ?? TRANS_LVL_MULTIS_EXACT[90] ?? 1446.8535

  const { baseDmgNodes, specialDmgNodes, customBaseDmgNodes, customSpecialDmgNodes, extraVariantDmgNodes } =
    buildSeparatedBuckets(variant, ctx, triggerSrc)

  const rawVariantDmg_ = new Read(
    { et: 'own', sheet: 'agg', src: triggerSrc, qt: 'final', q: 'dmg_', trans: variant },
    undefined
  )
  const untaggedAllDmg_ = new Read(
    { et: 'own', sheet: 'agg', src: triggerSrc, qt: 'final', q: 'dmg_' },
    undefined
  )
  const pureVariantDmg_ = sum(
    rawVariantDmg_,
    prod(-1, untaggedAllDmg_),
    ...baseDmgNodes.map((n) => prod(-1, n)),
    ...specialDmgNodes.map((n) => prod(-1, n)),
    ...extraVariantDmgNodes
  )

  const emNode = new Read({ et: 'own', sheet: 'agg', src: triggerSrc, qt: 'final', q: 'eleMas' }, undefined)
  const transformativeDmgMulti = sum(percent(1), prod(6, sumfrac(emNode, 2000)), pureVariantDmg_)
  const allBaseDmgNodes = [...baseDmgNodes, ...customBaseDmgNodes]
  const allSpecialDmgNodes = [...specialDmgNodes, ...customSpecialDmgNodes]
  const baseDmgSumNode = allBaseDmgNodes.length > 0 ? sum(...allBaseDmgNodes) : constant(0)
  const specialDmgSumNode = allSpecialDmgNodes.length > 0 ? sum(...allSpecialDmgNodes) : constant(0)

  const combinedCR = new Read({ et: 'own', sheet: 'agg', src: triggerSrc, qt: 'final', q: 'critRate_', ele: resist, trans: variant }, undefined)
  const cappedCR = max(min(combinedCR, percent(1)), percent(0))

  const totalCD = new Read({ et: 'own', sheet: 'agg', src: triggerSrc, qt: 'final', q: 'critDMG_', ele: resist, trans: variant }, undefined)

  const critMulti = lookup(own.common.critMode, {
    crit: sum(1, totalCD),
    nonCrit: constant(1),
    avg: sum(1, prod(cappedCR, totalCD)),
  })

  const enemyPostRes = enemy.common.postRes.with('ele', resist)
  // Shared flat damage is outside EM/base scaling and inside crit/elevation/RES.
  // Do not read formula.base[variant] here: Illuga's entries are direct-only.
  const preCritDmg = sum(
    prod(lvlMulti, reactionMult, transformativeDmgMulti, sum(percent(1), baseDmgSumNode)),
    ...(variant === 'lunarcrystallize' ? buildLinneaTeamDmgInc(ctx) : [])
  )
  const dmgNode = prod(
    preCritDmg,
    critMulti,
    sum(percent(1), specialDmgSumNode),
    enemyPostRes
  )

  return {
    dmgNode,
    baseDmgNode: baseDmgSumNode,
    specialDmgNode: specialDmgSumNode,
    variantDmgNode: pureVariantDmg_,
  }
}

/**
 * Computes exact Moonsign Ascendant non-Moonsign buff value for UI previews.
 */
export function computeNonMoonsignBonusPreview(
  element: ElementKey,
  stats: { hp: number; atk: number; def: number; eleMas: number }
): number {
  let raw = 0
  switch (element) {
    case 'pyro':
    case 'electro':
    case 'cryo':
      raw = (stats.atk / 100) * 0.009
      break
    case 'hydro':
      raw = (stats.hp / 1000) * 0.006
      break
    case 'geo':
      raw = (stats.def / 100) * 0.01
      break
    case 'anemo':
    case 'dendro':
      raw = (stats.eleMas / 100) * 0.0225
      break
  }
  return Math.min(0.36, Math.max(0, raw))
}
