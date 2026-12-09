import formulaNamesData from '../generated/formula_names.json' with { type: 'json' }
import { getRegisteredBetaPack } from './BetaPackRegistry'

export interface LocalizedFormulaName {
  chs: string
  en: string
}

export type FormulaNamesMap = Record<string, Record<string, LocalizedFormulaName>>

const EXTRA_FORMULA_NAMES: FormulaNamesMap = {
  Wriothesley: {
    skill_hit3StellarDmg: { chs: '强化普攻第三段·星超导伤害', en: 'Enhanced Normal Hit 3: Stellar-Conduct DMG' },
    skill_hit5StellarDmg: { chs: '强化普攻第五段·星超导伤害', en: 'Enhanced Normal Hit 5: Stellar-Conduct DMG' },
    charged_lusterStellarDmg: { chs: '寒光跃击·星超导伤害', en: 'Chilling Luster: Stellar-Conduct DMG' },
    c6_hit5StellarDmg: { chs: '满命追加冰棱·第五段星超导伤害', en: 'C6 Extra Icicle: Hit 5 Stellar-Conduct DMG' },
    c6_lusterStellarDmg: { chs: '满命追加冰棱·跃击星超导伤害', en: 'C6 Extra Icicle: Luster Stellar-Conduct DMG' },
    c6_icicleDmg: { chs: '满命追加冰棱伤害', en: 'C6 Extra Icicle DMG' },
  },
  Zibai: {
    skill_stride2Dmg: { chs: '灵驹飞踏二段伤害（普通）', en: 'Light Sunder: Second Hit (Normal)' },
    skill_stride2FirstDmg: { chs: '灵驹飞踏二段伤害（首次强化）', en: 'Light Sunder: Second Hit (First Enhanced)' },
  },
  Kinich: {
    skill_cannon: { chs: '迴猎贯鳞炮伤害（普通）', en: 'Scalespiker Cannon DMG (Normal)' },
    skill_cannonFirstDmg: { chs: '迴猎贯鳞炮伤害（首次强化）', en: 'Scalespiker Cannon DMG (First Enhanced)' },
  },
  reaction: {lunarcharged:{chs:'月感电反应伤害',en:'Lunar-Charged DMG'},lunarcrystallize:{chs:'月笼伤害（月结晶反应）',en:'Moondrift DMG (Lunar-Crystallize)'}},
  stat: {
    hp: { chs: '生命值', en: 'HP' },
    atk: { chs: '攻击力', en: 'ATK' },
    def: { chs: '防御力', en: 'DEF' },
    eleMas: { chs: '元素精通', en: 'Elemental Mastery' },
    enerRech_: { chs: '元素充能效率', en: 'Energy Recharge' },
    cappedCritRate_: { chs: '有效暴击率', en: 'Effective CRIT Rate' },
    critRate_: { chs: '暴击率', en: 'CRIT Rate' },
    critDMG_: { chs: '暴击伤害', en: 'CRIT DMG' },
    heal_: { chs: '治疗加成', en: 'Healing Bonus' },
    hydro_dmg_: { chs: '水元素伤害加成', en: 'Hydro DMG Bonus' },
    pyro_dmg_: { chs: '火元素伤害加成', en: 'Pyro DMG Bonus' },
    cryo_dmg_: { chs: '冰元素伤害加成', en: 'Cryo DMG Bonus' },
    electro_dmg_: { chs: '雷元素伤害加成', en: 'Electro DMG Bonus' },
    anemo_dmg_: { chs: '风元素伤害加成', en: 'Anemo DMG Bonus' },
    geo_dmg_: { chs: '岩元素伤害加成', en: 'Geo DMG Bonus' },
    dendro_dmg_: { chs: '草元素伤害加成', en: 'Dendro DMG Bonus' },
    physical_dmg_: { chs: '物理伤害加成', en: 'Physical DMG Bonus' },
  },
  fun: {
    cv_total: { chs: '总面板双暴分 (CV = 2×暴击+暴伤)', en: 'Total Panel CRIT Value (CV)' },
    cv_art: { chs: '纯圣遗物双暴分 (CV)', en: 'Artifact-Only CRIT Value (CV)' },
    crit_mult: { chs: '不溢出极限双暴乘区', en: 'Non-Overcap CRIT Multiplier' },
    rv_total: { chs: '最高有效词条数 (RV)', en: 'Max Effective Substat Rolls (RV)' },
    flat_troll: { chs: '大怨种三小词条王 (小生命/攻/防)', en: 'Flat Troll Build (HP/ATK/DEF)' },
  },
  Chiori: {
    turretDmg: { chs: '袖伤害', en: 'Tamoto DMG' },
    sweepDmg: { chs: '上挑攻击伤害', en: 'Upward Sweep DMG' },
    bloomDmg: { chs: '技能伤害（比翼）', en: 'Twin Blades Skill DMG' },
    dollDmg: { chs: '量体裁衣 · 「裁锦」协同伤害', en: 'Tailoring · Doll Coordinated DMG' },
    c2_dollDmg: { chs: '落染五色 · 「绢」伤害', en: 'C2 · Kinu Doll DMG' },
  },
  Arlecchino: { bloodfireDmg: { chs: '2命追加 · 厄月血火伤害', en: 'C2 Extra Balemoon Bloodfire DMG' } },
  Diona: {
    c2_pressShield: { chs: '2命联机护盾 · 点按吸收量', en: 'C2 Co-op Shield: Press Absorption' },
    c2_pressCryoShield: { chs: '2命联机护盾 · 点按冰伤吸收量', en: 'C2 Co-op Shield: Press Cryo Absorption' },
    c2_holdShield: { chs: '2命联机护盾 · 长按吸收量', en: 'C2 Co-op Shield: Hold Absorption' },
    c2_holdCryoShield: { chs: '2命联机护盾 · 长按冰伤吸收量', en: 'C2 Co-op Shield: Hold Cryo Absorption' },
  },
  Durin: { a4Stack_burstPeriodic_mult_: { chs: '爆发周期伤害倍率', en: 'Burst Periodic DMG Mult.' } },
  Kirara: {
    c2_shield: {chs:'2命联机护盾吸收量',en:'C2 Co-op Shield Absorption'},
    c2_dendroShield: {chs:'2命联机护盾草伤吸收量',en:'C2 Co-op Shield Dendro Absorption'},
    skill_maxDendroShield: { chs: '最大草元素护盾吸收量', en: 'Max Shield Dendro DMG Absorption' },
    c4: { chs: '韦驮小猫草豆蔻伤害', en: 'Small Cat Grass Cardamom DMG' },
  },
  Klee: { a1_charged: { chs: '砰砰礼物重击伤害', en: 'Boom-Boom Strike DMG' } },
  Layla: {
    c1PartyShield:{chs:'1命联机护盾吸收量',en:'C1 Co-op Shield Absorption'},
    c1PartyCryoShield:{chs:'1命联机护盾冰伤吸收量',en:'C1 Co-op Shield Cryo Absorption'},
  },
  Mitya: {
    skillDetonationMult_: { chs: '稳态核心引爆倍率', en: 'Steady State Core Detonation DMG Mult.' },
    a0_stellarconduct_baseDmg_: { chs: '星超导基础伤害提高', en: 'Base Stellar-Conduct DMG Bonus' },
  },
  Mualani: {
    c1: { chs: '1命强化 · 首次巨浪鲨鲨撕咬伤害', en: 'C1 Enhanced First Surging Bite DMG' },
    skill_stack1Dmg: { chs: '1层浪势伤害', en: '1 Wave Momentum DMG' },
    skill_stack2Dmg: { chs: '2层浪势伤害', en: '2 Wave Momentum DMG' },
  },
  Neuvillette: { c6: { chs: '洪流额外伤害', en: 'Current DMG' } },
  SangonomiyaKokomi: { c4_energy: { chs: '每次攻击回复能量', en: 'Energy Regeneration per Hit' } },
  Vesna: {
    a1Stacks_spiritMult_: { chs: '灵剑伤害倍率', en: 'Spirit Blade DMG Mult.' },
    constellation6_transposeDmg: { chs: '6命 · 变调风刃伤害', en: 'Windborne Sword: Transpose DMG' },
    constellation6_swordDmg: { chs: '6命 · 变调灵剑伤害', en: 'Windborne Sword: Transpose Spirit Blade DMG' },
    constellation6_swordStellarswirlDmg: {
      chs: '6命 · 变调灵剑星扩散伤害',
      en: 'Windborne Sword: Transpose Spirit Blade Stellar Swirl DMG',
    },
  },
  Vodyanitsa: {
    skillSong_burst_mult_: { chs: '爆发伤害倍率', en: 'Burst DMG Mult.' },
    c4State_heal_: { chs: '往昔之歌治疗倍率', en: 'Song of Ages Past Healing Mult.' },
  },
  Xilonen: {
    plunging_ns_dmg: { chs: '刃轮下坠期间伤害', en: 'Blade Roller Plunge DMG' },
    plunging_ns_low: { chs: '刃轮低空坠地冲击伤害', en: 'Blade Roller Low Plunge DMG' },
    plunging_ns_high: { chs: '刃轮高空坠地冲击伤害', en: 'Blade Roller High Plunge DMG' },
  },
  YaeMiko: {
    a1: { chs: '天狐霆雷伤害', en: 'Lightning Strike DMG' },
    a1_stellar: { chs: '天狐霆雷星超导伤害', en: 'Lightning Strike Stellar-Conduct DMG' },
    lock_stellar: { chs: '额外星超导伤害', en: 'Additional Stellar-Conduct DMG' },
  },
  Yoimiya: Object.fromEntries(['一', '二', '三', '四', '五'].map((hit, i) => [`c6_${i}`, { chs: `6命追加箭 · 第${hit}段`, en: `C6 Extra Arrow: Hit ${i + 1}` }])),
  Wanderer: Object.fromEntries(['一', '二', '三'].map((hit, i) => [`c6_${i}`, { chs: `6命追加攻击 · 第${hit}段`, en: `C6 Extra Attack: Hit ${i + 1}` }])),
  KamisatoAyaka: {
    c2_cutting: { chs: '2命小霜见雪关扉 · 切割伤害', en: 'C2 Smaller Frostflake Seki no To: Cutting DMG' },
    c2_bloom: { chs: '2命小霜见雪关扉 · 绽放伤害', en: 'C2 Smaller Frostflake Seki no To: Bloom DMG' },
  },
  Amber: {
    c1_secondAimed: { chs: '1命额外箭 · 瞄准射击', en: 'C1 Extra Arrow: Aimed Shot' },
    c1_secondAimedCharged: { chs: '1命额外箭 · 满蓄力瞄准射击', en: 'C1 Extra Arrow: Fully-Charged Aimed Shot' },
    c2: { chs: '2命强化 · 兔兔伯爵手动引爆伤害', en: 'C2 Enhanced Baron Bunny Manual Detonation DMG' },
  },
  Charlotte: { c6Dmg: { chs: '6命协同攻击伤害', en: 'C6 Coordinated Attack DMG' } },
  KukiShinobu: { markDmg: { chs: '4命追加 · 雷草标伤害', en: 'C4 Extra Thundergrass Mark DMG' } },
}

let cachedFormulaNames: FormulaNamesMap | null = null

const INFUSION_CONSTELLATIONS: Record<string, string> = {
  Bennett: 'pyro', KaedeharaKazuha: 'anemo', Dori: 'electro', Lynette: 'anemo', Emilie: 'dendro',
}

export function getFormulaNames(): FormulaNamesMap {
  if (!cachedFormulaNames) {
    const raw = formulaNamesData as unknown as FormulaNamesMap
    const merged: FormulaNamesMap = { ...raw }
    for (const [sheet, overrides] of Object.entries(EXTRA_FORMULA_NAMES)) {
      merged[sheet] = { ...(raw[sheet] ?? {}), ...overrides }
    }
    // Disambiguate generic '伤害' / 'DMG' entries with C1..C6 / A1 / A4 prefix where unambiguous
    for (const [sheet, map] of Object.entries(merged)) {
      if (sheet === 'fun') continue
      let nextMap: Record<string, LocalizedFormulaName> | null = null
      for (const [name, entry] of Object.entries(map)) {
        const infusionC6 = INFUSION_CONSTELLATIONS[sheet] && name.endsWith(`_${INFUSION_CONSTELLATIONS[sheet]}`) && /^(normal_|charged_|plunging_)/.test(name)
        const source = /^c([1-6])(?:_|[A-Z]|$)/.exec(name) ?? (infusionC6 ? ['', '6'] : null)
        const ascension = /^a([14])(?:_|$)/.exec(name)
        const chsPrefix = source && !/命/.test(entry.chs) ? `${source[1]}命 · `
          : ascension && !/固有天赋/.test(entry.chs) ? `固有天赋${ascension[1] === '1' ? '1' : '2'} · ` : ''
        const enPrefix = source && !new RegExp(`\\bC${source[1]}\\b`, 'i').test(entry.en) ? `C${source[1]} · `
          : ascension && !/Passive|Ascension/i.test(entry.en) ? `Ascension ${ascension[1]} Passive · ` : ''
        if (chsPrefix || enPrefix) {
          if (!nextMap) nextMap = { ...map }
          nextMap[name] = { chs: chsPrefix + entry.chs, en: enPrefix + entry.en }
          continue
        }
        if (entry.chs === '伤害') {
          const cMatch = /^c([1-6])(?:_|$)/i.exec(name)
          const prefixChs = cMatch
            ? `${cMatch[1]}命 · `
            : name.startsWith('a1')
              ? '固有天赋1 · '
              : name.startsWith('a4')
                ? '固有天赋2 · '
                : ''
          if (prefixChs) {
            if (!nextMap) nextMap = { ...map }
            nextMap[name] = {
              chs: `${prefixChs}伤害`,
              en: entry.en,
            }
          }
        }
      }
      if (nextMap) merged[sheet] = nextMap
    }
    cachedFormulaNames = merged
  }
  const betaPatch = getRegisteredBetaPack()?.formulaNamesPatch
  if (!betaPatch) return cachedFormulaNames
  const withBeta: FormulaNamesMap = { ...cachedFormulaNames }
  for (const [sheet, map] of Object.entries(betaPatch)) {
    withBeta[sheet] = { ...(cachedFormulaNames[sheet] ?? {}), ...map }
  }
  return withBeta
}

export function getLocalizedFormulaName(
  sheet: string,
  name: string,
  locale: 'chs' | 'en'
): string | undefined {
  const entry = getFormulaNames()[sheet]?.[name]
  if (!entry) return undefined
  return locale === 'chs' ? entry.chs || entry.en : entry.en || entry.chs
}
