import type { BetaMemberContext, BetaPandoSdk } from '../packages/go-bridge/src/engine/BetaPackRegistry'
import type { ConditionalInput, FormulaTargetOption } from '../packages/go-bridge/src/engine/OptimizerAdapter'
import type { NumNode } from '@genshin-optimizer/pando/engine'
import type { Tag, TagMapNodeEntries } from '@genshin-optimizer/gi/formula'

const TALENT_RATIO = [
  0,
  0.526, 0.566, 0.606, 0.66, 0.70, 0.74, 0.793, 0.847, 0.9437, 1.0,
  1.059, 1.118, 1.1806, 1.244, 1.31,
]

function scaleCurve(lv9: number, lv10: number, lv13: number): number[] {
  const out = new Array<number>(16).fill(0)
  for (let i = 1; i <= 15; i++) {
    if (i === 9) out[i] = lv9
    else if (i === 10) out[i] = lv10
    else if (i === 13) out[i] = lv13
    else out[i] = Number((lv10 * TALENT_RATIO[i]!).toFixed(4))
  }
  return out
}

function interpolateStat(lvl: number, v10: number, v90: number, v100: number): number {
  const clv = Math.max(1, Math.min(100, lvl))
  if (clv <= 10) return v10 * (0.45 + 0.55 * ((clv - 1) / 9))
  if (clv <= 90) return v10 + ((v90 - v10) * (clv - 10)) / 80
  return v90 + ((v100 - v90) * (clv - 90)) / 10
}

const ASC_RATIO = [0, 0, 0.25, 0.5, 0.5, 0.75, 1.0]

export const ANASTASYA_SKILLS = {
  // Normal Attack
  na1: scaleCurve(0.7279, 0.7832, 0.949),
  na2: scaleCurve(0.7403, 0.7965, 0.9652),
  na3: scaleCurve(0.4638 * 2, 0.4991 * 2, 0.6048 * 2),
  na4: scaleCurve(0.3365 * 3, 0.3621 * 3, 0.4388 * 3),
  na5: scaleCurve(1.2073, 1.299, 1.5741),
  aimed: scaleCurve(0.8058, 0.867, 1.0506),
  charged: scaleCurve(2.108, 2.232, 2.635),
  plunge: scaleCurve(1.0441, 1.1234, 1.3612),
  plungeLow: scaleCurve(2.0877, 2.2462, 2.7219),
  plungeHigh: scaleCurve(2.6076, 2.8057, 3.3998),
  // Elemental Skill E
  skill_pressDmg: scaleCurve(2.0094, 2.1276, 2.5117),
  skill_holdDmg: scaleCurve(2.6792, 2.8368, 3.349),
  skill_crownCryoDmg: scaleCurve(1.088 * 2, 1.152 * 2, 1.36 * 2),
  skill_crownScDmg: scaleCurve(0.5712, 0.6048, 0.714),
  skill_crownSsDmg: scaleCurve(0.8568, 0.9072, 1.071),
  skill_lance1CryoDmg: scaleCurve(1.0659, 1.1286, 1.3323),
  skill_lance2CryoDmg: scaleCurve(0.5584 * 2, 0.5913 * 2, 0.698 * 2),
  skill_lance3CryoDmg: scaleCurve(1.3557, 1.4355, 1.6947),
  skill_lance4CryoDmg: scaleCurve(0.5001 * 3, 0.5295 * 3, 0.6251 * 3),
  skill_lance5CryoDmg: scaleCurve(0.6024 * 3, 0.6378 * 3, 0.7529 * 3),
  skill_lance1ScDmg: scaleCurve(0.7367, 0.7801, 0.9209),
  skill_lance1SsDmg: scaleCurve(1.1051, 1.1701, 1.3813),
  skill_lance2ScDmg: scaleCurve(0.772, 0.8174, 0.9649),
  skill_lance2SsDmg: scaleCurve(1.1579, 1.2261, 1.4474),
  skill_lance3ScDmg: scaleCurve(0.9371, 0.9922, 1.1713),
  skill_lance3SsDmg: scaleCurve(1.4056, 1.4883, 1.757),
  skill_lance4ScDmg: scaleCurve(1.071, 1.134, 1.3388),
  skill_lance4SsDmg: scaleCurve(1.6066, 1.7011, 2.0082),
  skill_lance5ScDmg: scaleCurve(1.3068, 1.3837, 1.6335),
  skill_lance5SsDmg: scaleCurve(1.9602, 2.0755, 2.4503),
  // Elemental Burst Q
  burst_newWorldDmg: scaleCurve(3.4068, 3.6072, 4.2585),
  burst_mercyStellarDmgBonus: scaleCurve(0.285, 0.3, 0.354),
  burst_crownExtraScDmg: scaleCurve(0.1904, 0.2016, 0.238),
  burst_crownExtraSsDmg: scaleCurve(0.2856, 0.3024, 0.357),
  burst_triumphScDmg: scaleCurve(3.7853, 4.008, 4.7317),
  burst_triumphSsDmg: scaleCurve(5.678, 6.012, 7.0975),
  burst_evernightScDmg: scaleCurve(5.2995, 5.6112, 6.6243),
  burst_evernightSsDmg: scaleCurve(7.9492, 8.4168, 9.9365),
  burst_verdict1CryoDmg: scaleCurve(0.4542 * 5, 0.481 * 5, 0.5678 * 5),
  burst_verdict1ScDmg: scaleCurve(1.1356, 1.2024, 1.4195),
  burst_verdict1SsDmg: scaleCurve(1.7034, 1.8036, 2.1293),
  burst_verdict2ScDmg: scaleCurve(1.8927, 2.004, 2.3658),
  burst_verdict2SsDmg: scaleCurve(2.839, 3.006, 3.5487),
  burst_verdict3ScDmg: scaleCurve(2.6497, 2.8056, 3.3122),
  burst_verdict3SsDmg: scaleCurve(3.9746, 4.2084, 4.9682),
}

export const ANASTASYA_FORMULA_META: Array<{
  name: string
  chs: string
  en: string
  group: FormulaTargetOption['group']
  ele: 'cryo' | 'physical'
  stellar?: 'stellarconduct' | 'stellarswirl'
}> = [
  { name: 'normal_0', chs: '普通攻击 · 一段伤害', en: 'Normal 1-Hit DMG', group: 'normal', ele: 'physical' },
  { name: 'normal_1', chs: '普通攻击 · 二段伤害', en: 'Normal 2-Hit DMG', group: 'normal', ele: 'physical' },
  { name: 'normal_2', chs: '普通攻击 · 三段伤害', en: 'Normal 3-Hit DMG', group: 'normal', ele: 'physical' },
  { name: 'normal_3', chs: '普通攻击 · 四段伤害', en: 'Normal 4-Hit DMG', group: 'normal', ele: 'physical' },
  { name: 'normal_4', chs: '普通攻击 · 五段伤害', en: 'Normal 5-Hit DMG', group: 'normal', ele: 'physical' },
  { name: 'aimed_0', chs: '重击 · 瞄准射击', en: 'Aimed Shot', group: 'charged', ele: 'physical' },
  { name: 'charged_0', chs: '重击 · 满蓄力瞄准射击', en: 'Fully-Charged Aimed Shot', group: 'charged', ele: 'cryo' },
  { name: 'plunging_dmg', chs: '下坠期间伤害', en: 'Plunge DMG', group: 'plunging', ele: 'physical' },
  { name: 'plunging_low', chs: '低空坠地冲击伤害', en: 'Low Plunge DMG', group: 'plunging', ele: 'physical' },
  { name: 'plunging_high', chs: '高空坠地冲击伤害', en: 'High Plunge DMG', group: 'plunging', ele: 'physical' },
  { name: 'skill_pressDmg', chs: '极星圣裁 · 点按技能伤害', en: 'Press Skill DMG', group: 'skill', ele: 'cryo' },
  { name: 'skill_holdDmg', chs: '极星圣裁 · 长按技能伤害', en: 'Hold Skill DMG', group: 'skill', ele: 'cryo' },
  { name: 'skill_crownCryoDmg', chs: '苍星圣冕 · 冰元素伤害', en: 'Pale Crown Cryo DMG', group: 'skill', ele: 'cryo' },
  { name: 'skill_crownScDmg', chs: '苍星圣冕 · 星超导伤害', en: 'Pale Crown (Stellar-Conduct)', group: 'skill', ele: 'cryo', stellar: 'stellarconduct' },
  { name: 'skill_crownSsDmg', chs: '苍星圣冕 · 星扩散伤害', en: 'Pale Crown (Stellar-Swirl)', group: 'skill', ele: 'cryo', stellar: 'stellarswirl' },
  { name: 'skill_lance1CryoDmg', chs: '圣佑之枪 · 一段冰元素伤害', en: 'Lance 1-Hit Cryo DMG', group: 'skill', ele: 'cryo' },
  { name: 'skill_lance2CryoDmg', chs: '圣佑之枪 · 二段冰元素伤害', en: 'Lance 2-Hit Cryo DMG', group: 'skill', ele: 'cryo' },
  { name: 'skill_lance3CryoDmg', chs: '圣佑之枪 · 三段冰元素伤害', en: 'Lance 3-Hit Cryo DMG', group: 'skill', ele: 'cryo' },
  { name: 'skill_lance4CryoDmg', chs: '圣佑之枪 · 四段冰元素伤害', en: 'Lance 4-Hit Cryo DMG', group: 'skill', ele: 'cryo' },
  { name: 'skill_lance5CryoDmg', chs: '圣佑之枪 · 五段冰元素伤害', en: 'Lance 5-Hit Cryo DMG', group: 'skill', ele: 'cryo' },
  { name: 'skill_lance1ScDmg', chs: '圣佑之枪 · 一段星超导伤害', en: 'Lance 1-Hit (Stellar-Conduct)', group: 'skill', ele: 'cryo', stellar: 'stellarconduct' },
  { name: 'skill_lance1SsDmg', chs: '圣佑之枪 · 一段星扩散伤害', en: 'Lance 1-Hit (Stellar-Swirl)', group: 'skill', ele: 'cryo', stellar: 'stellarswirl' },
  { name: 'skill_lance2ScDmg', chs: '圣佑之枪 · 二段星超导伤害', en: 'Lance 2-Hit (Stellar-Conduct)', group: 'skill', ele: 'cryo', stellar: 'stellarconduct' },
  { name: 'skill_lance2SsDmg', chs: '圣佑之枪 · 二段星扩散伤害', en: 'Lance 2-Hit (Stellar-Swirl)', group: 'skill', ele: 'cryo', stellar: 'stellarswirl' },
  { name: 'skill_lance3ScDmg', chs: '圣佑之枪 · 三段星超导伤害', en: 'Lance 3-Hit (Stellar-Conduct)', group: 'skill', ele: 'cryo', stellar: 'stellarconduct' },
  { name: 'skill_lance3SsDmg', chs: '圣佑之枪 · 三段星扩散伤害', en: 'Lance 3-Hit (Stellar-Swirl)', group: 'skill', ele: 'cryo', stellar: 'stellarswirl' },
  { name: 'skill_lance4ScDmg', chs: '圣佑之枪 · 四段星超导伤害', en: 'Lance 4-Hit (Stellar-Conduct)', group: 'skill', ele: 'cryo', stellar: 'stellarconduct' },
  { name: 'skill_lance4SsDmg', chs: '圣佑之枪 · 四段星扩散伤害', en: 'Lance 4-Hit (Stellar-Swirl)', group: 'skill', ele: 'cryo', stellar: 'stellarswirl' },
  { name: 'skill_lance5ScDmg', chs: '圣佑之枪 · 五段星超导伤害', en: 'Lance 5-Hit (Stellar-Conduct)', group: 'skill', ele: 'cryo', stellar: 'stellarconduct' },
  { name: 'skill_lance5SsDmg', chs: '圣佑之枪 · 五段星扩散伤害', en: 'Lance 5-Hit (Stellar-Swirl)', group: 'skill', ele: 'cryo', stellar: 'stellarswirl' },
  { name: 'burst_newWorldDmg', chs: '致新世界 · 技能伤害', en: 'To the New World DMG', group: 'burst', ele: 'cryo' },
  { name: 'burst_crownExtraScDmg', chs: '苍星圣冕 · 额外星超导伤害', en: 'Crown Extra (Stellar-Conduct)', group: 'burst', ele: 'cryo', stellar: 'stellarconduct' },
  { name: 'burst_crownExtraSsDmg', chs: '苍星圣冕 · 额外星扩散伤害', en: 'Crown Extra (Stellar-Swirl)', group: 'burst', ele: 'cryo', stellar: 'stellarswirl' },
  { name: 'burst_triumphScDmg', chs: '苍星圣敕·凯旋 (星超导)', en: 'Triumph (Stellar-Conduct)', group: 'burst', ele: 'cryo', stellar: 'stellarconduct' },
  { name: 'burst_triumphSsDmg', chs: '苍星圣敕·凯旋 (星扩散)', en: 'Triumph (Stellar-Swirl)', group: 'burst', ele: 'cryo', stellar: 'stellarswirl' },
  { name: 'burst_evernightScDmg', chs: '永夜将明 · 星超导伤害', en: 'Evernight (Stellar-Conduct)', group: 'burst', ele: 'cryo', stellar: 'stellarconduct' },
  { name: 'burst_evernightSsDmg', chs: '永夜将明 · 星扩散伤害', en: 'Evernight (Stellar-Swirl)', group: 'burst', ele: 'cryo', stellar: 'stellarswirl' },
  { name: 'burst_verdict1CryoDmg', chs: '苍星圣敕·裁灭 一段冰伤', en: 'Verdict 1-Hit Cryo DMG', group: 'burst', ele: 'cryo' },
  { name: 'burst_verdict1ScDmg', chs: '苍星圣敕·裁灭 一段星超导', en: 'Verdict 1-Hit (Stellar-Conduct)', group: 'burst', ele: 'cryo', stellar: 'stellarconduct' },
  { name: 'burst_verdict1SsDmg', chs: '苍星圣敕·裁灭 一段星扩散', en: 'Verdict 1-Hit (Stellar-Swirl)', group: 'burst', ele: 'cryo', stellar: 'stellarswirl' },
  { name: 'burst_verdict2ScDmg', chs: '苍星圣敕·裁灭 二段星超导', en: 'Verdict 2-Hit (Stellar-Conduct)', group: 'burst', ele: 'cryo', stellar: 'stellarconduct' },
  { name: 'burst_verdict2SsDmg', chs: '苍星圣敕·裁灭 二段星扩散', en: 'Verdict 2-Hit (Stellar-Swirl)', group: 'burst', ele: 'cryo', stellar: 'stellarswirl' },
  { name: 'burst_verdict3ScDmg', chs: '苍星圣敕·裁灭 三段星超导', en: 'Verdict 3-Hit (Stellar-Conduct)', group: 'burst', ele: 'cryo', stellar: 'stellarconduct' },
  { name: 'burst_verdict3SsDmg', chs: '苍星圣敕·裁灭 三段星扩散', en: 'Verdict 3-Hit (Stellar-Swirl)', group: 'burst', ele: 'cryo', stellar: 'stellarswirl' },
]

function isCondOn(conds: readonly ConditionalInput[], src: string, name: string): boolean {
  const v = conds.find((c) => c.src === src && c.sheet === 'Anastasya' && c.name === name)?.value
  return v !== undefined && v !== 0 && v !== '' && v !== 'none'
}

function getCondStr(conds: readonly ConditionalInput[], src: string, name: string, fallback = ''): string {
  const v = conds.find((c) => c.src === src && c.sheet === 'Anastasya' && c.name === name)?.value
  return v !== undefined ? String(v) : fallback
}

function resolveHonorStacks(
  anastasya: BetaMemberContext,
  targetSrc: string,
  blessing: string,
  honorMode: string
): number {
  if (anastasya.character.ascension < 1 || honorMode === 'none') return 0
  if (honorMode !== 'auto') {
    const parsed = Number(honorMode)
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
  }
  const c1 = anastasya.character.constellation >= 1
  if (blessing === 'mercy') {
    // Mercy: Anastasya seals herself & shares stacks equally among 3 teammates (C1: 300% / 3 = 1 extra -> 2 stacks each)
    if (targetSrc === anastasya.src) return 0
    return c1 ? 2 : 4 / 3
  }
  if (blessing === 'glory') {
    // Glory: seals 3 teammates -> Anastasya holds 4 stacks
    return targetSrc === anastasya.src ? 4 : 0
  }
  return 1
}

export function listAnastasyaFormulas(): FormulaTargetOption[] {
  return ANASTASYA_FORMULA_META.map((m) => ({
    id: `Anastasya:${m.name}:dmg`,
    sheet: 'Anastasya',
    name: m.name,
    dim: 'dmg',
    category: 'character',
    group: m.group,
    element: m.ele,
    tag: { et: 'own', sheet: 'Anastasya', qt: 'formula', q: 'dmg', name: m.name },
  }))
}

export function buildAnastasyaEntries(
  m: BetaMemberContext,
  conditionals: readonly ConditionalInput[],
  sdk: BetaPandoSdk,
  charElements: Record<string, string>
): TagMapNodeEntries {
  const { character } = m
  const baseHp = interpolateStat(character.level, 1736, 12736, 13641)
  const baseAtk = interpolateStat(character.level, 49, 356, 437)
  const baseDef = interpolateStat(character.level, 106, 779, 834)
  const ascCd_ = 0.384 * (ASC_RATIO[Math.max(0, Math.min(6, character.ascension))] ?? 0)

  const out: TagMapNodeEntries = []
  const effBurst = Math.min(15, character.talent.burst + (character.constellation >= 3 ? 3 : 0))

  out.push(
    ...sdk.withMember(
      m.src,
      sdk.ownBuff.base.hp.add(baseHp),
      sdk.ownBuff.base.atk.add(baseAtk),
      sdk.ownBuff.base.def.add(baseDef),
      sdk.ownBuff.premod.critDMG_.add(ascCd_),
      ...(character.constellation >= 3 ? [sdk.ownBuff.char.burst.add(3)] : []),
      ...(character.constellation >= 5 ? [sdk.ownBuff.char.skill.add(3)] : [])
    )
  )

  const blessing = getCondStr(conditionals, m.src, 'blessing', 'none')
  const honorMode = getCondStr(conditionals, m.src, 'honorMode', 'auto')
  const qBuffActive = isCondOn(conditionals, m.src, 'qBuffActive')
  const c4Mult = character.constellation >= 4 ? 1.3 : 1

  // A1 / C1 / C4 Honor stacks
  for (const target of m.allMembers) {
    const stacks = resolveHonorStacks(m, target.src, blessing, honorMode)
    if (stacks <= 0) continue
    const cdBonus = 0.12 * stacks * c4Mult
    out.push(...sdk.withMember(target.src, sdk.ownBuff.premod.critDMG_.add(cdBonus)))
    if (character.constellation >= 1) {
      const targetEle = charElements[target.character.key] ?? 'cryo'
      if (targetEle === 'cryo') {
        out.push(...sdk.withMember(target.src, sdk.ownBuff.premod.atk_.add(0.15 * stacks * c4Mult)))
      } else {
        out.push(...sdk.withMember(target.src, sdk.ownBuff.premod.eleMas.add(60 * stacks * c4Mult)))
      }
    }
  }

  // Q Mercy team Stellar DMG%
  if (blessing === 'mercy' && qBuffActive) {
    const stellarDmg = ANASTASYA_SKILLS.burst_mercyStellarDmgBonus[effBurst] ?? 0.3
    for (const target of m.allMembers) {
      out.push(
        ...sdk.withMember(
          target.src,
          sdk.ownBuff.premod.dmg_.stellarconduct.add(stellarDmg),
          sdk.ownBuff.premod.dmg_.stellarswirl.add(stellarDmg)
        )
      )
    }
  }

  // C2 Mercy: team Stellar CRIT DMG +50%
  if (blessing === 'mercy' && character.constellation >= 2) {
    for (const target of m.allMembers) {
      out.push(
        ...sdk.withMember(
          target.src,
          sdk.ownBuff.premod.critDMG_.stellarconduct.add(0.5),
          sdk.ownBuff.premod.critDMG_.stellarswirl.add(0.5)
        )
      )
    }
  }

  return out
}

export function getAnastasyaStellarBuckets(
  m: BetaMemberContext,
  _variant: 'stellarconduct' | 'stellarswirl',
  conditionals: readonly ConditionalInput[],
  sdk: BetaPandoSdk
): { baseDmgNodes: NumNode[]; specialDmgNodes: NumNode[]; directDmgIncNodes: NumNode[] } {
  const baseDmgNodes: NumNode[] = []
  const specialDmgNodes: NumNode[] = []
  const directDmgIncNodes: NumNode[] = []

  const anastasyaAtk = new sdk.Read({ et: 'own', sheet: 'agg', src: m.src, qt: 'final', q: 'atk' }, undefined)

  // Stellar Jubilee: per 100 ATK -> +0.7% baseDmg_, max +14%
  baseDmgNodes.push(sdk.min(sdk.prod(anastasyaAtk, 0.00007), sdk.percent(0.14)))

  const blessing = getCondStr(conditionals, m.src, 'blessing', 'none')
  // C2: team Stellar elevation +5% when either blessing is active
  if (m.character.constellation >= 2 && (blessing === 'mercy' || blessing === 'glory')) {
    specialDmgNodes.push(sdk.percent(0.05))
  }
  // C6: Mercy team +10% elevation; Glory self +20% elevation
  if (m.character.constellation >= 6) {
    if (blessing === 'mercy') {
      specialDmgNodes.push(sdk.percent(0.1))
    } else if (blessing === 'glory' && m.src === '0') {
      specialDmgNodes.push(sdk.percent(0.2))
    }
  }

  return { baseDmgNodes, specialDmgNodes, directDmgIncNodes }
}

export function buildAnastasyaTargetNode(
  tag: Tag,
  member0: BetaMemberContext,
  conditionals: readonly ConditionalInput[],
  sdk: BetaPandoSdk,
  presetOverride?: string
): NumNode | null {
  const name = tag.name ?? ''
  const preset = presetOverride ?? ((tag as Record<string, unknown>)['preset'] as string | undefined)
  const effAuto = Math.min(15, member0.character.talent.auto)
  const effSkill = Math.min(15, member0.character.talent.skill + (member0.character.constellation >= 5 ? 3 : 0))
  const effBurst = Math.min(15, member0.character.talent.burst + (member0.character.constellation >= 3 ? 3 : 0))
  const c2 = member0.character.constellation >= 2
  const c6 = member0.character.constellation >= 6
  const blessing = getCondStr(conditionals, '0', 'blessing', 'none')
  const honorMode = getCondStr(conditionals, '0', 'honorMode', 'auto')
  const isGloryC2 = c2 && blessing === 'glory'
  const a4SwirlMult = member0.character.ascension >= 4 ? 1.1 : 1.0

  const std = (mult: number, ele: 'cryo' | 'physical', move: 'normal' | 'charged' | 'plunging' | 'skill' | 'burst', multScaleVal?: number) =>
    sdk.buildStandardDmgNode({
      stat: 'atk',
      mult,
      ele,
      move,
      multScale: multScaleVal && multScaleVal !== 1 ? sdk.constant(multScaleVal) : undefined,
      preset: preset as never,
    })

  const stellar = (
    variant: 'stellarconduct' | 'stellarswirl',
    mult: number,
    multScaleVal = 1,
    extraCDVal = 0
  ) =>
    sdk.buildStellarDirectDmgNode({
      variant,
      resist: 'cryo',
      stat: 'atk',
      mult,
      reactionMult: variant === 'stellarswirl' ? a4SwirlMult : 1,
      multScale: multScaleVal !== 1 ? sdk.constant(multScaleVal) : undefined,
      extraCritDMG_: extraCDVal > 0 ? sdk.percent(extraCDVal) : undefined,
      preset: preset as never,
    })

  // C6 Verdict3 treats Anastasya as having 4 Honor stacks if unsealed
  const curStacks = resolveHonorStacks(member0, '0', blessing, honorMode)
  const c4Mult = member0.character.constellation >= 4 ? 1.3 : 1
  const verdict3ExtraCD =
    c6 && curStacks < 4 ? (4 - curStacks) * 0.12 * c4Mult : 0

  switch (name) {
    case 'normal_0': return std(ANASTASYA_SKILLS.na1[effAuto]!, 'physical', 'normal', isGloryC2 ? 1.3 : 1)
    case 'normal_1': return std(ANASTASYA_SKILLS.na2[effAuto]!, 'physical', 'normal', isGloryC2 ? 1.3 : 1)
    case 'normal_2': return std(ANASTASYA_SKILLS.na3[effAuto]!, 'physical', 'normal', isGloryC2 ? 1.3 : 1)
    case 'normal_3': return std(ANASTASYA_SKILLS.na4[effAuto]!, 'physical', 'normal', isGloryC2 ? 1.3 : 1)
    case 'normal_4': return std(ANASTASYA_SKILLS.na5[effAuto]!, 'physical', 'normal', isGloryC2 ? 1.3 : 1)
    case 'aimed_0': return std(ANASTASYA_SKILLS.aimed[effAuto]!, 'physical', 'charged')
    case 'charged_0': return std(ANASTASYA_SKILLS.charged[effAuto]!, 'cryo', 'charged')
    case 'plunging_dmg': return std(ANASTASYA_SKILLS.plunge[effAuto]!, 'physical', 'plunging')
    case 'plunging_low': return std(ANASTASYA_SKILLS.plungeLow[effAuto]!, 'physical', 'plunging')
    case 'plunging_high': return std(ANASTASYA_SKILLS.plungeHigh[effAuto]!, 'physical', 'plunging')

    case 'skill_pressDmg': return std(ANASTASYA_SKILLS.skill_pressDmg[effSkill]!, 'cryo', 'skill')
    case 'skill_holdDmg': return std(ANASTASYA_SKILLS.skill_holdDmg[effSkill]!, 'cryo', 'skill')
    case 'skill_crownCryoDmg': return std(ANASTASYA_SKILLS.skill_crownCryoDmg[effSkill]!, 'cryo', 'skill')
    case 'skill_crownScDmg': return stellar('stellarconduct', ANASTASYA_SKILLS.skill_crownScDmg[effSkill]!)
    case 'skill_crownSsDmg': return stellar('stellarswirl', ANASTASYA_SKILLS.skill_crownSsDmg[effSkill]!)

    case 'skill_lance1CryoDmg': return std(ANASTASYA_SKILLS.skill_lance1CryoDmg[effSkill]!, 'cryo', 'normal', isGloryC2 ? 1.3 : 1)
    case 'skill_lance2CryoDmg': return std(ANASTASYA_SKILLS.skill_lance2CryoDmg[effSkill]!, 'cryo', 'normal', isGloryC2 ? 1.3 : 1)
    case 'skill_lance3CryoDmg': return std(ANASTASYA_SKILLS.skill_lance3CryoDmg[effSkill]!, 'cryo', 'normal', isGloryC2 ? 1.3 : 1)
    case 'skill_lance4CryoDmg': return std(ANASTASYA_SKILLS.skill_lance4CryoDmg[effSkill]!, 'cryo', 'normal', isGloryC2 ? 1.3 : 1)
    case 'skill_lance5CryoDmg': return std(ANASTASYA_SKILLS.skill_lance5CryoDmg[effSkill]!, 'cryo', 'normal', isGloryC2 ? 1.3 : 1)

    case 'skill_lance1ScDmg': return stellar('stellarconduct', ANASTASYA_SKILLS.skill_lance1ScDmg[effSkill]!, isGloryC2 ? 1.3 : 1)
    case 'skill_lance1SsDmg': return stellar('stellarswirl', ANASTASYA_SKILLS.skill_lance1SsDmg[effSkill]!, isGloryC2 ? 1.3 : 1)
    case 'skill_lance2ScDmg': return stellar('stellarconduct', ANASTASYA_SKILLS.skill_lance2ScDmg[effSkill]!, isGloryC2 ? 1.3 : 1)
    case 'skill_lance2SsDmg': return stellar('stellarswirl', ANASTASYA_SKILLS.skill_lance2SsDmg[effSkill]!, isGloryC2 ? 1.3 : 1)
    case 'skill_lance3ScDmg': return stellar('stellarconduct', ANASTASYA_SKILLS.skill_lance3ScDmg[effSkill]!, isGloryC2 ? 1.3 : 1)
    case 'skill_lance3SsDmg': return stellar('stellarswirl', ANASTASYA_SKILLS.skill_lance3SsDmg[effSkill]!, isGloryC2 ? 1.3 : 1)
    case 'skill_lance4ScDmg': return stellar('stellarconduct', ANASTASYA_SKILLS.skill_lance4ScDmg[effSkill]!, isGloryC2 ? 1.3 : 1)
    case 'skill_lance4SsDmg': return stellar('stellarswirl', ANASTASYA_SKILLS.skill_lance4SsDmg[effSkill]!, isGloryC2 ? 1.3 : 1)
    case 'skill_lance5ScDmg': return stellar('stellarconduct', ANASTASYA_SKILLS.skill_lance5ScDmg[effSkill]!, isGloryC2 ? 1.3 : 1)
    case 'skill_lance5SsDmg': return stellar('stellarswirl', ANASTASYA_SKILLS.skill_lance5SsDmg[effSkill]!, isGloryC2 ? 1.3 : 1)

    case 'burst_newWorldDmg': return std(ANASTASYA_SKILLS.burst_newWorldDmg[effBurst]!, 'cryo', 'burst')
    case 'burst_crownExtraScDmg': return stellar('stellarconduct', ANASTASYA_SKILLS.burst_crownExtraScDmg[effBurst]!)
    case 'burst_crownExtraSsDmg': return stellar('stellarswirl', ANASTASYA_SKILLS.burst_crownExtraSsDmg[effBurst]!)
    case 'burst_triumphScDmg': return stellar('stellarconduct', ANASTASYA_SKILLS.burst_triumphScDmg[effBurst]!, c6 && blessing === 'mercy' ? 2.0 : 1)
    case 'burst_triumphSsDmg': return stellar('stellarswirl', ANASTASYA_SKILLS.burst_triumphSsDmg[effBurst]!, c6 && blessing === 'mercy' ? 2.0 : 1)
    case 'burst_evernightScDmg': return stellar('stellarconduct', ANASTASYA_SKILLS.burst_evernightScDmg[effBurst]!, isGloryC2 ? 1.3 : 1)
    case 'burst_evernightSsDmg': return stellar('stellarswirl', ANASTASYA_SKILLS.burst_evernightSsDmg[effBurst]!, isGloryC2 ? 1.3 : 1)
    case 'burst_verdict1CryoDmg': return std(ANASTASYA_SKILLS.burst_verdict1CryoDmg[effBurst]!, 'cryo', 'burst', isGloryC2 ? 1.3 : 1)
    case 'burst_verdict1ScDmg': return stellar('stellarconduct', ANASTASYA_SKILLS.burst_verdict1ScDmg[effBurst]!, isGloryC2 ? 1.3 : 1)
    case 'burst_verdict1SsDmg': return stellar('stellarswirl', ANASTASYA_SKILLS.burst_verdict1SsDmg[effBurst]!, isGloryC2 ? 1.3 : 1)
    case 'burst_verdict2ScDmg': return stellar('stellarconduct', ANASTASYA_SKILLS.burst_verdict2ScDmg[effBurst]!, isGloryC2 ? 1.3 : 1)
    case 'burst_verdict2SsDmg': return stellar('stellarswirl', ANASTASYA_SKILLS.burst_verdict2SsDmg[effBurst]!, isGloryC2 ? 1.3 : 1)
    case 'burst_verdict3ScDmg':
      return stellar(
        'stellarconduct',
        ANASTASYA_SKILLS.burst_verdict3ScDmg[effBurst]!,
        (isGloryC2 ? 1.3 : 1) * (c6 && blessing === 'glory' ? 2.5 : 1),
        verdict3ExtraCD
      )
    case 'burst_verdict3SsDmg':
      return stellar(
        'stellarswirl',
        ANASTASYA_SKILLS.burst_verdict3SsDmg[effBurst]!,
        (isGloryC2 ? 1.3 : 1) * (c6 && blessing === 'glory' ? 2.5 : 1),
        verdict3ExtraCD
      )
    default:
      return null
  }
}
