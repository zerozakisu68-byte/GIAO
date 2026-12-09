import type { BetaMemberContext, BetaPandoSdk } from '../packages/go-bridge/src/engine/BetaPackRegistry'
import type { ConditionalInput, FormulaTargetOption } from '../packages/go-bridge/src/engine/OptimizerAdapter'
import type { NumNode } from '@genshin-optimizer/pando/engine'
import type { Tag, TagMapNodeEntries } from '@genshin-optimizer/gi/formula'

// Standard 5★ talent scaling ratios normalized to Lv10 = 1.0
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
  if (clv <= 10) {
    return (v10 * (0.45 + 0.55 * ((clv - 1) / 9)))
  }
  if (clv <= 90) {
    return v10 + ((v90 - v10) * (clv - 10)) / 80
  }
  return v90 + ((v100 - v90) * (clv - 90)) / 10
}

const ASC_RATIO = [0, 0, 0.25, 0.5, 0.5, 0.75, 1.0]

export const DANICA_SKILLS = {
  // Normal Attack
  na1: scaleCurve(1.1666, 1.2552, 1.5211),
  na2: scaleCurve(1.0672, 1.1483, 1.3914),
  na3: scaleCurve(0.696 * 2, 0.7488 * 2, 0.9074 * 2),
  na4: scaleCurve(1.7055, 1.835, 2.2236),
  caSpin: scaleCurve(1.1487, 1.2359, 1.4976),
  caFinal: scaleCurve(2.0777, 2.2355, 2.7089),
  plunge: scaleCurve(1.3703, 1.4744, 1.7866),
  plungeLow: scaleCurve(2.7401, 2.9482, 3.5725),
  plungeHigh: scaleCurve(3.4225, 3.6825, 4.4623),
  // Elemental Skill E
  skill_dmg: scaleCurve(0.7268, 0.7695, 0.9085),
  skill_guardStellarDmg: scaleCurve(1.1533, 1.2211, 1.4416),
  skill_sweepStellarDmg: scaleCurve(1.3567, 1.4365, 1.6959),
  skill_coordDmg: scaleCurve(0.6474, 0.6854, 0.8092),
  skill_na1Dmg: scaleCurve(1.2524, 1.3261, 1.5655),
  skill_na2Dmg: scaleCurve(1.1457, 1.2131, 1.4321),
  skill_na3Dmg: scaleCurve(0.7471 * 2, 0.7911 * 2, 0.9339 * 2),
  skill_na4Dmg: scaleCurve(1.8309, 1.9386, 2.2886),
  // Elemental Burst Q
  burst_hit1ElectroDmg: scaleCurve(1.2713, 1.3461, 1.5892),
  burst_hit1StellarDmg: scaleCurve(0.7517, 0.7959, 0.9396),
  burst_hit234ElectroDmg: scaleCurve(0.2007, 0.2125, 0.2509),
  burst_hit5ElectroDmg: scaleCurve(1.4721, 1.5587, 1.8401),
  burst_hit5StellarDmg: scaleCurve(1.127, 1.1933, 1.4088),
  // Q Buffs
  qAtkRatio: scaleCurve(0.095, 0.1, 0.118),
  qAtkCap: scaleCurve(380, 400, 472),
  qSweepDmgBonus: scaleCurve(0.6637, 0.7027, 0.8296),
}

export const DANICA_FORMULA_META: Array<{
  name: string
  chs: string
  en: string
  group: FormulaTargetOption['group']
  ele: 'electro' | 'physical'
  stellar?: boolean
}> = [
  { name: 'normal_0', chs: '普通攻击 · 一段伤害', en: 'Normal 1-Hit DMG', group: 'normal', ele: 'physical' },
  { name: 'normal_1', chs: '普通攻击 · 二段伤害', en: 'Normal 2-Hit DMG', group: 'normal', ele: 'physical' },
  { name: 'normal_2', chs: '普通攻击 · 三段伤害', en: 'Normal 3-Hit DMG', group: 'normal', ele: 'physical' },
  { name: 'normal_3', chs: '普通攻击 · 四段伤害', en: 'Normal 4-Hit DMG', group: 'normal', ele: 'physical' },
  { name: 'charged_spin', chs: '重击循环伤害', en: 'Charged Attack Spinning DMG', group: 'charged', ele: 'physical' },
  { name: 'charged_final', chs: '重击终结伤害', en: 'Charged Attack Final DMG', group: 'charged', ele: 'physical' },
  { name: 'plunging_dmg', chs: '下坠期间伤害', en: 'Plunge DMG', group: 'plunging', ele: 'physical' },
  { name: 'plunging_low', chs: '低空坠地冲击伤害', en: 'Low Plunge DMG', group: 'plunging', ele: 'physical' },
  { name: 'plunging_high', chs: '高空坠地冲击伤害', en: 'High Plunge DMG', group: 'plunging', ele: 'physical' },
  { name: 'skill_dmg', chs: '涤尘准锚 · 技能伤害', en: 'Scouring Anchor DMG', group: 'skill', ele: 'electro' },
  { name: 'skill_guardStellarDmg', chs: '护持之志 · 星超导伤害', en: 'Will of Guard (Stellar-Conduct)', group: 'skill', ele: 'electro', stellar: true },
  { name: 'skill_sweepStellarDmg', chs: '荡除之志 · 星超导伤害', en: 'Will of Sweeping (Stellar-Conduct)', group: 'skill', ele: 'electro', stellar: true },
  { name: 'skill_coordDmg', chs: '准雷定锚 · 协同攻击伤害', en: 'Anchor Coordinated DMG', group: 'skill', ele: 'electro' },
  { name: 'skill_na1Dmg', chs: '准雷定锚 · 普攻一段雷伤', en: 'Anchor NA 1-Hit Electro DMG', group: 'skill', ele: 'electro' },
  { name: 'skill_na2Dmg', chs: '准雷定锚 · 普攻二段雷伤', en: 'Anchor NA 2-Hit Electro DMG', group: 'skill', ele: 'electro' },
  { name: 'skill_na3Dmg', chs: '准雷定锚 · 普攻三段雷伤', en: 'Anchor NA 3-Hit Electro DMG', group: 'skill', ele: 'electro' },
  { name: 'skill_na4Dmg', chs: '准雷定锚 · 普攻四段雷伤', en: 'Anchor NA 4-Hit Electro DMG', group: 'skill', ele: 'electro' },
  { name: 'burst_hit1ElectroDmg', chs: '元素爆发 · 一段雷元素伤害', en: 'Burst 1-Hit Electro DMG', group: 'burst', ele: 'electro' },
  { name: 'burst_hit1StellarDmg', chs: '元素爆发 · 一段星超导伤害', en: 'Burst 1-Hit (Stellar-Conduct)', group: 'burst', ele: 'electro', stellar: true },
  { name: 'burst_hit234ElectroDmg', chs: '元素爆发 · 二/三/四段雷伤', en: 'Burst 2/3/4-Hit Electro DMG', group: 'burst', ele: 'electro' },
  { name: 'burst_hit5ElectroDmg', chs: '元素爆发 · 五段雷元素伤害', en: 'Burst 5-Hit Electro DMG', group: 'burst', ele: 'electro' },
  { name: 'burst_hit5StellarDmg', chs: '元素爆发 · 五段星超导伤害', en: 'Burst 5-Hit (Stellar-Conduct)', group: 'burst', ele: 'electro', stellar: true },
]

function isCondOn(conds: readonly ConditionalInput[], src: string, name: string): boolean {
  const v = conds.find((c) => c.src === src && c.sheet === 'Danica' && c.name === name)?.value
  return v !== undefined && v !== 0 && v !== '' && v !== 'none'
}

function getCondStr(conds: readonly ConditionalInput[], src: string, name: string, fallback = ''): string {
  const v = conds.find((c) => c.src === src && c.sheet === 'Danica' && c.name === name)?.value
  return v !== undefined ? String(v) : fallback
}

export function listDanicaFormulas(): FormulaTargetOption[] {
  return DANICA_FORMULA_META.map((m) => ({
    id: `Danica:${m.name}:dmg`,
    sheet: 'Danica',
    name: m.name,
    dim: 'dmg',
    category: 'character',
    group: m.group,
    element: m.ele,
    tag: { et: 'own', sheet: 'Danica', qt: 'formula', q: 'dmg', name: m.name },
  }))
}

export function buildDanicaEntries(
  m: BetaMemberContext,
  conditionals: readonly ConditionalInput[],
  sdk: BetaPandoSdk
): TagMapNodeEntries {
  const { character } = m
  const baseHp = interpolateStat(character.level, 1778, 13042, 13969)
  const baseAtk = interpolateStat(character.level, 46, 337, 413)
  const baseDef = interpolateStat(character.level, 106, 776, 831)
  const ascAtk_ = 0.288 * (ASC_RATIO[Math.max(0, Math.min(6, character.ascension))] ?? 0)

  const out: TagMapNodeEntries = []
  const effBurst = Math.min(15, character.talent.burst + (character.constellation >= 3 ? 3 : 0))
  const effSkill = Math.min(15, character.talent.skill + (character.constellation >= 5 ? 3 : 0))

  // Base stats & C3/C5 talent bonus
  out.push(
    ...sdk.withMember(
      m.src,
      sdk.ownBuff.base.hp.add(baseHp),
      sdk.ownBuff.base.atk.add(baseAtk),
      sdk.ownBuff.base.def.add(baseDef),
      sdk.ownBuff.premod.atk_.add(ascAtk_),
      ...(character.constellation >= 3 ? [sdk.ownBuff.char.burst.add(3)] : []),
      ...(character.constellation >= 5 ? [sdk.ownBuff.char.skill.add(3)] : [])
    )
  )

  const anchorOn = isCondOn(conditionals, m.src, 'anchorActive')
  const gleamOn = isCondOn(conditionals, m.src, 'gleamStellarConduct')
  const form = getCondStr(conditionals, m.src, 'form', 'none')
  const qEnhanced = isCondOn(conditionals, m.src, 'qEnhanced')

  // A1: Anchor RES shred
  if (anchorOn && character.ascension >= 1) {
    out.push(sdk.enemyDebuff.common.preRes.electro.add(-0.15))
    if (gleamOn) {
      out.push(
        sdk.enemyDebuff.common.preRes.electro.add(-0.15),
        sdk.enemyDebuff.common.preRes.cryo.add(-0.3)
      )
    }
  }

  // A4: Guard form +20% self ATK
  if (form === 'guard' && character.ascension >= 4) {
    out.push(...sdk.withMember(m.src, sdk.ownBuff.premod.atk_.add(0.2)))
  }

  // Q Guard form: team ATK buff (C1 doubles it)
  if (form === 'guard' && qEnhanced) {
    const ratio = (DANICA_SKILLS.qAtkRatio[effBurst] ?? 0.1) * (character.constellation >= 1 ? 2 : 1)
    const cap = (DANICA_SKILLS.qAtkCap[effBurst] ?? 400) * (character.constellation >= 1 ? 2 : 1)
    // Match GO's Iansan/Nicole conversion layers: consume pre-conversion ATK,
    // then write converted ATK to final. Reading final here feeds our own buff
    // back into its input and makes every teammate's ATK recursively depend on itself.
    const danicaAtk = new sdk.Read({ et: 'own', sheet: 'agg', src: m.src, qt: 'premod', q: 'atk' }, undefined)
    const bonusAtk = sdk.min(sdk.prod(danicaAtk, ratio), sdk.constant(cap))
    for (const target of m.allMembers) {
      out.push(...sdk.withMember(target.src, sdk.ownBuff.final.atk.add(bonusAtk)))
    }
  }

  // C6 Guard form: on-field member gains stellarconduct DMG% (10% per 1000 ATK, max 40%)
  if (form === 'guard' && character.constellation >= 6) {
    const danicaAtk = new sdk.Read({ et: 'own', sheet: 'agg', src: m.src, qt: 'final', q: 'atk' }, undefined)
    const guardScDmg_ = sdk.min(sdk.prod(danicaAtk, 0.0001), sdk.percent(0.4))
    out.push(
      ...sdk.withMember(
        m.activeMember,
        sdk.ownBuff.premod.dmg_.stellarconduct.add(guardScDmg_)
      )
    )
  }

  // Keep unused effSkill reference cleanly for completeness
  void effSkill
  return out
}

export function getDanicaStellarBuckets(
  m: BetaMemberContext,
  variant: 'stellarconduct' | 'stellarswirl',
  activeMember: '0' | '1' | '2' | '3',
  conditionals: readonly ConditionalInput[],
  sdk: BetaPandoSdk
): { baseDmgNodes: NumNode[]; specialDmgNodes: NumNode[]; directDmgIncNodes: NumNode[] } {
  const baseDmgNodes: NumNode[] = []
  const specialDmgNodes: NumNode[] = []
  const directDmgIncNodes: NumNode[] = []
  if (variant !== 'stellarconduct') {
    return { baseDmgNodes, specialDmgNodes, directDmgIncNodes }
  }

  const danicaAtk = new sdk.Read({ et: 'own', sheet: 'agg', src: m.src, qt: 'final', q: 'atk' }, undefined)

  // Stellar Jubilee: per 100 ATK -> +0.7% baseDmg_, max +14%
  baseDmgNodes.push(sdk.min(sdk.prod(danicaAtk, 0.00007), sdk.percent(0.14)))

  // C6: Anchor active -> team stellarconduct +15% elevation
  if (m.character.constellation >= 6 && isCondOn(conditionals, m.src, 'anchorActive')) {
    specialDmgNodes.push(sdk.percent(0.15))
  }

  // C2 Hymn: feather directDmgInc (0.8 * ATK for all team members; 5.0 * ATK for self in Sweeper form)
  if (m.character.constellation >= 2 && isCondOn(conditionals, m.src, 'c2Hymn')) {
    const form = getCondStr(conditionals, m.src, 'form', 'none')
    if (m.src === '0' && form === 'sweeper') {
      directDmgIncNodes.push(sdk.prod(danicaAtk, 5.0))
    } else {
      directDmgIncNodes.push(sdk.prod(danicaAtk, 0.8))
    }
  }

  return { baseDmgNodes, specialDmgNodes, directDmgIncNodes }
}

export function buildDanicaTargetNode(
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

  const form = getCondStr(conditionals, '0', 'form', 'none')
  const qEnhanced = isCondOn(conditionals, '0', 'qEnhanced')
  const c2HoldOrder = member0.character.constellation >= 2 && isCondOn(conditionals, '0', 'c2HoldOrder')

  const std = (mult: number, ele: 'electro' | 'physical', move: 'normal' | 'charged' | 'plunging' | 'skill' | 'burst') =>
    sdk.buildStandardDmgNode({
      stat: 'atk',
      mult,
      ele,
      move,
      preset: preset as never,
    })

  switch (name) {
    case 'normal_0': return std(DANICA_SKILLS.na1[effAuto]!, 'physical', 'normal')
    case 'normal_1': return std(DANICA_SKILLS.na2[effAuto]!, 'physical', 'normal')
    case 'normal_2': return std(DANICA_SKILLS.na3[effAuto]!, 'physical', 'normal')
    case 'normal_3': return std(DANICA_SKILLS.na4[effAuto]!, 'physical', 'normal')
    case 'charged_spin': return std(DANICA_SKILLS.caSpin[effAuto]!, 'physical', 'charged')
    case 'charged_final': return std(DANICA_SKILLS.caFinal[effAuto]!, 'physical', 'charged')
    case 'plunging_dmg': return std(DANICA_SKILLS.plunge[effAuto]!, 'physical', 'plunging')
    case 'plunging_low': return std(DANICA_SKILLS.plungeLow[effAuto]!, 'physical', 'plunging')
    case 'plunging_high': return std(DANICA_SKILLS.plungeHigh[effAuto]!, 'physical', 'plunging')

    case 'skill_dmg': return std(DANICA_SKILLS.skill_dmg[effSkill]!, 'electro', 'skill')
    case 'skill_coordDmg': return std(DANICA_SKILLS.skill_coordDmg[effSkill]!, 'electro', 'skill')
    case 'skill_na1Dmg': return std(DANICA_SKILLS.skill_na1Dmg[effSkill]!, 'electro', 'normal')
    case 'skill_na2Dmg': return std(DANICA_SKILLS.skill_na2Dmg[effSkill]!, 'electro', 'normal')
    case 'skill_na3Dmg': return std(DANICA_SKILLS.skill_na3Dmg[effSkill]!, 'electro', 'normal')
    case 'skill_na4Dmg': return std(DANICA_SKILLS.skill_na4Dmg[effSkill]!, 'electro', 'normal')

    case 'skill_guardStellarDmg':
      return sdk.buildStellarDirectDmgNode({
        variant: 'stellarconduct',
        resist: 'electro',
        stat: 'atk',
        mult: DANICA_SKILLS.skill_guardStellarDmg[effSkill]!,
        preset: preset as never,
      })

    case 'skill_sweepStellarDmg': {
      const danicaAtk = new sdk.Read({ et: 'own', sheet: 'agg', src: '0', qt: 'final', q: 'atk' }, undefined)
      // Q Sweeper enhancement goes into Stellar-Conduct DMG% bucket (C1 x2.2)
      const qSweepBonus =
        form === 'sweeper' && qEnhanced
          ? (DANICA_SKILLS.qSweepDmgBonus[effBurst] ?? 0.7027) *
            (member0.character.constellation >= 1 ? 2.2 : 1)
          : 0
      const extraCR =
        form === 'sweeper' && member0.character.constellation >= 6
          ? sdk.min(sdk.prod(danicaAtk, 0.025 / 500), sdk.percent(0.1))
          : undefined
      const extraCD =
        form === 'sweeper' && member0.character.constellation >= 6
          ? sdk.min(sdk.prod(danicaAtk, 0.25 / 500), sdk.percent(1.0))
          : undefined
      return sdk.buildStellarDirectDmgNode({
        variant: 'stellarconduct',
        resist: 'electro',
        stat: 'atk',
        mult: DANICA_SKILLS.skill_sweepStellarDmg[effSkill]!,
        multScale: c2HoldOrder ? sdk.constant(1.5) : undefined,
        extraVariantDmg_: qSweepBonus > 0 ? sdk.percent(qSweepBonus) : undefined,
        extraCritRate_: extraCR,
        extraCritDMG_: extraCD,
        preset: preset as never,
      })
    }

    case 'burst_hit1ElectroDmg': return std(DANICA_SKILLS.burst_hit1ElectroDmg[effBurst]!, 'electro', 'burst')
    case 'burst_hit234ElectroDmg': return std(DANICA_SKILLS.burst_hit234ElectroDmg[effBurst]!, 'electro', 'burst')
    case 'burst_hit5ElectroDmg': return std(DANICA_SKILLS.burst_hit5ElectroDmg[effBurst]!, 'electro', 'burst')
    case 'burst_hit1StellarDmg':
      return sdk.buildStellarDirectDmgNode({
        variant: 'stellarconduct',
        resist: 'electro',
        stat: 'atk',
        mult: DANICA_SKILLS.burst_hit1StellarDmg[effBurst]!,
        preset: preset as never,
      })
    case 'burst_hit5StellarDmg':
      return sdk.buildStellarDirectDmgNode({
        variant: 'stellarconduct',
        resist: 'electro',
        stat: 'atk',
        mult: DANICA_SKILLS.burst_hit5StellarDmg[effBurst]!,
        preset: preset as never,
      })
    default:
      return null
  }
}
