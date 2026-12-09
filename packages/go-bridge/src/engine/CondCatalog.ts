import { clarifyConditionalDef } from './ConditionalLabels'
import type { CharacterKey, ElementKey } from '@genshin-optimizer/gi/consts'
import condCatalogData from '../generated/cond_catalog.json' with { type: 'json' }
import sheetDescriptionsData from '../generated/sheet_descriptions.json' with { type: 'json' }
import weaponDescriptionsData from '../generated/weapon_descriptions.json' with { type: 'json' }
import { getRegisteredBetaPack } from './BetaPackRegistry'

export const MOONSIGN_CHARACTER_KEYS = new Set<CharacterKey>([
  'Aino',
  'Columbina',
  'Flins',
  'Illuga',
  'Ineffa',
  'Jahoda',
  'Lauma',
  'Linnea',
  'Nefer',
  'Zibai',
])

export function isMoonsignCharacter(charKey: CharacterKey): boolean {
  return MOONSIGN_CHARACTER_KEYS.has(charKey)
}

export function isConditionalUnlocked(
  def: { minAscension?: number; minConstellation?: number },
  ascension: number,
  constellation: number
): boolean {
  if (def.minAscension !== undefined && ascension < def.minAscension) return false
  if (def.minConstellation !== undefined && constellation < def.minConstellation) return false
  return true
}

export interface LocalizedText {
  chs: string
  en: string
}

export interface LocalizedConditionalDef {
  sheet: string
  name: string
  kind: 'char' | 'weapon' | 'art' | 'reso'
  type: 'bool' | 'num' | 'list'
  min?: number
  max?: number
  intOnly?: boolean
  list?: string[]
  optionLabels?: Record<string, LocalizedText>
  section: string
  teamBuff: boolean
  affectsTeammateStats?: boolean
  minAscension?: number
  minConstellation?: number
  label: LocalizedText
  sectionTitle: LocalizedText
  desc?: LocalizedText
}

export type CondCatalogMap = Record<string, Record<string, LocalizedConditionalDef>>

const EXTRA_COND_CATALOG: CondCatalogMap = {
  Wriothesley: Object.fromEntries([
    ['c1Luster', '寒光跃击后：第五段星超导伤害提高', 'After Chilling Luster: Hit 5 Stellar-Conduct Bonus'],
    ['c15Hit', '第五段命中后：寒光跃击星超导伤害提高', 'After Hit 5: Chilling Luster Stellar-Conduct Bonus'],
  ].map(([name, chs, en]) => [name!, {
    sheet: 'Wriothesley', name: name!, kind: 'char', type: 'bool', section: 'constellation1',
    teamBuff: false, minConstellation: 1, minAscension: 1,
    label: { chs: chs!, en: en! }, sectionTitle: { chs: '命之座第1层·启示强化', en: 'Constellation 1: Revelation' },
  }])),
  Somnia: {
    cycloneActive: {
      sheet: 'Somnia',
      name: 'cycloneActive',
      kind: 'char',
      type: 'bool',
      section: 'skill',
      teamBuff: true,
      label: { chs: '气旋激活 (Cyclone Active)', en: 'Cyclone Active' },
      sectionTitle: { chs: '元素战技 · 气旋', en: 'Elemental Skill · Cyclone' },
    },
    multiplication: {
      sheet: 'Somnia',
      name: 'multiplication',
      kind: 'char',
      type: 'bool',
      section: 'burst',
      teamBuff: true,
      label: { chs: '乘法态 (与气旋共同触发雷附魔)', en: 'Multiplication (Electro Infusion w/ Cyclone)' },
      sectionTitle: { chs: '元素爆发 · 乘法态', en: 'Elemental Burst · Multiplication' },
    },
  },
}

const LIST_OPTION_LABELS_OVERRIDE: Record<string, Record<string, Record<string, LocalizedText>>> = {
  Aloy: {
    coil: { rush: { chs: '冰驰状态 (普攻转冰)', en: 'Rushing Ice' } },
  },
  Baizhu: {
    a1HpStatus: {
      below: { chs: '生命值 < 50% (治疗加成 +20%)', en: 'HP < 50% (+20% Healing)' },
      above: { chs: '生命值 ≥ 50% (草伤 +25%)', en: 'HP ≥ 50% (+25% Dendro DMG)' },
    },
  },
  BlizzardStrayer: {
    state: { frozen: { chs: '敌人处于冻结状态 (+40% 暴击)', en: 'Frozen (+40% CRIT Rate)' } },
  },
  BloodstainedChivalry: {
    defeat: { hit: { chs: '击败敌人后 (重击 +50%)', en: 'After Defeating Opponent' } },
  },
  Chongyun: {
    asc4: { hit: { chs: '灵刃命中降冰抗 (-10%)', en: 'Spirit Blade Hit (-10% Cryo RES)' } },
  },
  Columbina: {
    c2Lunarbloom: { lunarbloom: { chs: '月绽放 (队内精通)', en: 'Lunar-Bloom (EM)' } },
    c2Lunarcharged: { lunarcharged: { chs: '月感电 (队内攻击)', en: 'Lunar-Charged (ATK)' } },
    c2Lunarcrystallize: { lunarcrystallize: { chs: '月结晶 (队内防御)', en: 'Lunar-Crystallize (DEF)' } },
    c6Lunarbloom: { lunarbloom: { chs: '月绽放（水／草暴伤 +80%，8 秒）', en: 'Lunar-Bloom (+80% Dendro CD)' } },
    c6Lunarcharged: { lunarcharged: { chs: '月感电（水／雷暴伤 +80%，8 秒）', en: 'Lunar-Charged (+80% Electro CD)' } },
    c6Lunarcrystallize: { lunarcrystallize: { chs: '月结晶（水／岩暴伤 +80%，8 秒）', en: 'Lunar-Crystallize (+80% Geo CD)' } },
  },
  Diona: {
    Constellation6: {
      lower: { chs: '生命值 ≤ 50% (受治疗 +30%)', en: 'HP ≤ 50% (+30% Incoming Heal)' },
      higher: { chs: '生命值 > 50% (+200 精通)', en: 'HP > 50% (+200 EM)' },
    },
    lockStellarRadianceSc: {
      on: { chs: '星超导 (SC · 星辉共鸣)', en: 'Stellar-Conduct (SC)' },
      ss: { chs: '星扩散 (SS · 星辉共鸣)', en: 'Stellar Swirl (SS)' },
    },
  },
  Durin: {
    burstForm: {
      white: { chs: '白昼形态 (群体辅助/减抗)', en: 'White Form (Support)' },
      dark: { chs: '黑夜形态 (单体爆发)', en: 'Dark Form (DPS)' },
    },
  },
  FadingTwilight: {
    state: {
      evengleam: { chs: '幽暮 (增伤 6%~12%)', en: 'Evengleam (6%-12%)' },
      afterglow: { chs: '夕辉 (增伤 10%~20%)', en: 'Afterglow (10%-20%)' },
      dawnblaze: { chs: '朝霞 (增伤 14%~28%)', en: 'Dawnblaze (14%-28%)' },
    },
  },
  Gaming: {
    a4HpState: {
      below: { chs: '生命值 < 50% (受治疗 +20%)', en: 'HP < 50% (+20% Incoming Heal)' },
      above: { chs: '生命值 ≥ 50% (下落增伤 +20%)', en: 'HP ≥ 50% (+20% Plunge DMG)' },
    },
  },
  MemoryOfDust: {
    WithShield: { protected: { chs: '处于护盾庇护下 (效果翻倍)', en: 'Protected by Shield (2x)' } },
  },
  Mitya: {
    a0StellarRadianceSc: { sc: { chs: '星超导 (SC · 星辉共鸣)', en: 'Stellar-Conduct (SC)' } },
    c2CoreType: {
      steady: { chs: '稳定核心', en: 'Steady Core' },
      overloaded: { chs: '过载核心', en: 'Overloaded Core' },
    },
  },
  Odette: {
    a0StellarRadiance: {
      sc: { chs: '星超导 (SC · 雷冰星烁)', en: 'Stellar-Conduct (SC)' },
      ss: { chs: '星扩散 (SS · 风冰星烁)', en: 'Stellar Swirl (SS)' },
    },
  },
  Qiqi: {
    lockStellarRadianceSc: {
      on: { chs: '星超导 (SC · 星辉共鸣)', en: 'Stellar-Conduct (SC)' },
      ss: { chs: '星扩散 (SS · 星辉共鸣)', en: 'Stellar Swirl (SS)' },
    },
  },
  Sandrone: {
    a0StellarRadianceSc: {
      on: { chs: '星超导 (SC · 星辉共鸣)', en: 'Stellar-Conduct (SC)' },
      ss: { chs: '星扩散 (SS · 星辉共鸣)', en: 'Stellar Swirl (SS)' },
    },
  },
  Shenhe: {
    asc1: { field: { chs: '领域内 (+15% 冰伤)', en: 'Inside Field (+15% Cryo DMG)' } },
    asc4: { press: { chs: '点按战技 (战技/爆发 +15%)', en: 'Press Skill (+15% Skill/Burst)' } },
    asc4Hold: { hold: { chs: '长按战技 (普攻/重击/下落 +15%)', en: 'Hold Skill (+15% NA/CA/Plunge)' } },
    burst: { burst: { chs: '冰翎领域 (减冰抗/物抗)', en: 'Burst Field (RES Shred)' } },
  },
  SolarPearl: {
    solarShineNormal: { normal: { chs: '普攻命中后 (战技/爆发增伤)', en: 'After Normal Attack' } },
  },
  SummitShaper: {
    WithShield: { protected: { chs: '处于护盾庇护下 (效果翻倍)', en: 'Protected by Shield (2x)' } },
  },
  TheBell: {
    WithShield: { protected: { chs: '处于护盾庇护下 (+增伤)', en: 'Protected by Shield (+DMG)' } },
  },
  TheUnforged: {
    WithShield: { protected: { chs: '处于护盾庇护下 (效果翻倍)', en: 'Protected by Shield (2x)' } },
  },
  Tighnari: {
    c4: {
      after: { chs: '施放元素爆发 (+60 精通)', en: 'After Burst (+60 EM)' },
      react: { chs: '触发草元素反应 (+120 精通)', en: 'Trigger Dendro Reaction (+120 EM)' },
    },
  },
  Valeriy: {
    a0StellarRadianceSc: { sc: { chs: '星超导 (SC · 星辉共鸣)', en: 'Stellar-Conduct (SC)' } },
  },
  Venti: {
    c2: {
      hit: { chs: '战技命中 (-12% 风/物抗)', en: 'Skill Hit (-12% Anemo/Phys RES)' },
      launched: { chs: '击飞敌人 (额外 -12% 风/物抗)', en: 'Opponent Launched (-24% Total)' },
    },
    c4: { pickup: { chs: '拾取元素微粒 (+25% 风伤)', en: 'Pickup Particle (+25% Anemo DMG)' } },
  },
  Vesna: {
    a0StellarRadiance: { ss: { chs: '星扩散 (SS · 风冰星烁)', en: 'Stellar Swirl (SS)' } },
  },
  Vodyanitsa: {
    c2State: {
      voice: { chs: '声域 (+60% 水/冰暴伤)', en: 'Voice (+60% Hydro/Cryo CD)' },
      vortex: { chs: '涡流 (+60% 星扩散暴伤)', en: 'Vortex (+60% Stellar-Swirl CD)' },
    },
    c4State: {
      below: { chs: '生命 ≤ 50% (+治疗加成)', en: 'HP ≤ 50% (+Healing Bonus)' },
    },
  },
  VortexVanquisher: {
    WithShield: { protected: { chs: '处于护盾庇护下 (效果翻倍)', en: 'Protected by Shield (2x)' } },
  },
  YaeMiko: {
    c4: { hit: { chs: '杀生樱命中 (+20% 雷伤)', en: 'Sesshou Sakura Hit (+20% Electro DMG)' } },
  },
  Yoimiya: {
    skill: { skill: { chs: '炽焰箭附魔状态', en: 'Blazing Arrow Infusion' } },
  },
  YumemizukiMizuki: {
    lockStellarRadiance: { ss: { chs: '星扩散 (SS · 星辉共鸣)', en: 'Stellar Swirl (SS)' } },
  },
}

let cachedCatalog: CondCatalogMap | null = null

export function getCondCatalog(): CondCatalogMap {
  if (!cachedCatalog) {
    const raw = condCatalogData as unknown as CondCatalogMap
    cachedCatalog = Object.fromEntries(Object.entries(raw).map(([sheet,defs])=>[sheet,Object.fromEntries(Object.entries(defs).map(([name,def])=>[name,clarifyConditionalDef(def)]))]))
    for (const [sheet, defs] of Object.entries(EXTRA_COND_CATALOG)) {
      cachedCatalog[sheet] = { ...(cachedCatalog[sheet] ?? {}), ...defs }
    }
    // Keep an explicit zero-mirror state separate from the common off value 0.
    const mirrors = cachedCatalog.Alhaitham?.mirrorsConsumed
    if (mirrors) cachedCatalog.Alhaitham.mirrorsConsumed = { ...mirrors, type: 'list', list: ['zero', '1', '2', '3'],
      optionLabels: Object.fromEntries(['zero', '1', '2', '3'].map((value, i) => [value, { chs: `消耗 ${i} 枚镜`, en: `${i} mirrors consumed` }])) }
    for(const def of Object.values(cachedCatalog.Columbina??{})){
      const match=/^c([26])Lunar/.exec(def.name)
      if(match){def.desc=cachedCatalog.Columbina?.[`c${match[1]}Lunarcharged`]?.desc;def.section=`constellation${match[1]}`;def.minConstellation=Number(match[1]);def.sectionTitle={chs:`命之座 第${match[1]}层`,en:`Constellation ${match[1]}`}}
    }
    // Apply clean bilingual option labels & fix numeric float artifacts (e.g. EchoesOfAnOffering 0.35000000000000003)
    for (const [sheet, sheetMap] of Object.entries(cachedCatalog)) {
      const sheetOverrides = LIST_OPTION_LABELS_OVERRIDE[sheet]
      for (const [name, def] of Object.entries(sheetMap)) {
        if (def.type !== 'list' || !def.list?.length) continue
        const nextLabels: Record<string, LocalizedText> = { ...(def.optionLabels ?? {}) }
        let changed = false
        for (const opt of def.list) {
          const ov = sheetOverrides?.[name]?.[opt]
          if (ov) {
            nextLabels[opt] = ov
            changed = true
          } else if (def.list.length === 1 && !/[\u4e00-\u9fff]/.test(nextLabels[opt]?.chs ?? '')) {
            const optionNames: Record<string,string> = {burstUsed:'施放元素爆发后',c6Crystallize:'处于结晶护盾下',belowHp:'生命值低于阈值',skillInField:'处于战技领域内',activeInArea:'处于领域内',underHP:'生命值低于阈值',belowEner:'元素能量低于阈值',afterBurst:'施放元素爆发后',afterSkillBurst:'施放战技或爆发后',inField:'处于领域内',afterApplySprint:'冲刺附魔后',afterSkill:'施放元素战技后',afterReact:'触发反应后',afterRecast:'再次施放战技后',TenguJuuraiAmbush:'天狗咒雷·伏生效',skillBurst:'施放战技或爆发后',swirl:'触发扩散后',skillEye:'雷罚恶曜之眼生效',inBurst:'元素爆发状态'}
            nextLabels[opt] = {chs:optionNames[opt] ?? `${def.label.chs} · 已启用`,en:nextLabels[opt]?.en ?? opt}
            changed = true
          } else if (sheet === 'EchoesOfAnOffering' && name === 'mode') {
            if (opt === 'on') {
              nextLabels[opt] = { chs: '平均期望 (36%~50%)', en: 'Avg Expectation' }
              changed = true
            } else {
              const num = Number(opt)
              if (Number.isFinite(num)) {
                const pct = `${Math.round(num * 1000) / 10}%`
                nextLabels[opt] = { chs: `固定触发率 ${pct}`, en: `Fixed Rate ${pct}` }
                changed = true
              }
            }
          }
        }
        if (changed) {
          cachedCatalog[sheet] = {
            ...cachedCatalog[sheet],
            [name]: { ...def, optionLabels: nextLabels },
          }
        }
      }
    }
  }
  const betaPatch = getRegisteredBetaPack()?.condCatalogPatch
  if (!betaPatch) return cachedCatalog
  const withBeta: CondCatalogMap = { ...cachedCatalog }
  for (const [sheet, defs] of Object.entries(betaPatch)) {
    withBeta[sheet] = { ...(cachedCatalog[sheet] ?? {}), ...Object.fromEntries(Object.entries(defs).map(([name,def])=>[name,clarifyConditionalDef(def)])) }
  }
  return withBeta
}

export function getSheetLocalizedConditionals(
  sheet: string,
  options?: { teamBuffOnly?: boolean; includeTeammateStats?: boolean; catalog?: CondCatalogMap }
): LocalizedConditionalDef[] {
  const sheetMap = (options?.catalog ?? getCondCatalog())[sheet]
  if (!sheetMap) return []
  const list = Object.values(sheetMap).filter(d=>!(d.kind==='art'&&d.name.startsWith('override')) &&
    !(sheet === 'Zibai' && d.name === 'c1FirstStride') && !(sheet === 'Kinich' && d.name === 'c2FirstHit'))
  if (options?.teamBuffOnly) {
    return list.filter((c) => c.teamBuff || (options.includeTeammateStats && c.affectsTeammateStats))
  }
  return list
}

export function getLocalizedConditionalsForSheets(
  sheets: readonly string[],
  options?: { teamBuffOnly?: boolean }
): LocalizedConditionalDef[] {
  const out: LocalizedConditionalDef[] = []
  const seen = new Set<string>()
  for (const sheet of sheets) {
    if (!sheet || seen.has(sheet)) continue
    seen.add(sheet)
    out.push(...getSheetLocalizedConditionals(sheet, options))
  }
  return out
}

const PHEC_ELEMENTS = new Set<ElementKey>(['pyro', 'hydro', 'cryo', 'electro'])

/**
 * Returns a localized lock reason when a conditional requires a specific team elemental composition
 * (e.g. Xilonen C2/sourceActive needs >=2 PHEC teammates; Chevreuse A1 needs Pyro+Electro only;
 * Nilou A1/C2 needs Hydro+Dendro only; Escoffier C1 needs 4 Hydro/Cryo).
 */
export function getConditionalTeamLockReason(
  sheet: string,
  name: string,
  teamElements: readonly ElementKey[],
  locale: 'chs' | 'en'
): string | undefined {
  if (sheet === 'Xilonen' && name === 'sourceActive') {
    const phecCount = teamElements.filter((e) => PHEC_ELEMENTS.has(e)).length
    if (phecCount < 2) {
      return locale === 'chs'
        ? '需队伍含 ≥2 名火/水/冰/雷角色'
        : 'Requires ≥2 Pyro/Hydro/Cryo/Electro teammates'
    }
    return undefined
  }
  if (sheet === 'Chevreuse' && name === 'a1AfterOverload') {
    const hasPyro = teamElements.includes('pyro')
    const hasElectro = teamElements.includes('electro')
    const onlyPE = teamElements.every((e) => e === 'pyro' || e === 'electro')
    if (teamElements.length < 2 || !hasPyro || !hasElectro || !onlyPE) {
      return locale === 'chs'
        ? '需全队仅含火+雷角色'
        : 'Requires Pyro & Electro only team'
    }
    return undefined
  }
  if (
    sheet === 'Nilou' &&
    (name === 'a1AfterSkill' || name === 'a1AfterHit' || name === 'c2Hydro' || name === 'c2Dendro')
  ) {
    const hasHydro = teamElements.includes('hydro')
    const hasDendro = teamElements.includes('dendro')
    const onlyHD = teamElements.every((e) => e === 'hydro' || e === 'dendro')
    if (teamElements.length < 2 || !hasHydro || !hasDendro || !onlyHD) {
      return locale === 'chs'
        ? '需全队仅含水+草角色'
        : 'Requires Hydro & Dendro only team'
    }
    return undefined
  }
  if (sheet === 'Escoffier' && name === 'c1AfterSkillBurst') {
    const allHC = teamElements.length === 4 && teamElements.every((e) => e === 'hydro' || e === 'cryo')
    if (!allHC) {
      return locale === 'chs'
        ? '需全队 4 名均为水/冰角色'
        : 'Requires 4 Hydro/Cryo characters'
    }
    return undefined
  }
  return undefined
}

export function isConditionalTeamUnlocked(
  sheet: string,
  name: string,
  teamElements: readonly ElementKey[]
): boolean {
  return getConditionalTeamLockReason(sheet, name, teamElements, 'en') === undefined
}

const SHEET_DESCRIPTIONS = sheetDescriptionsData as Record<
  string,
  Record<string, { chs: string; en: string }>
>

function normalizeDescSection(kind: LocalizedConditionalDef['kind'], section: string): string[] {
  const s = section.toLowerCase()
  if (kind === 'weapon') return ['passive']
  if (kind === 'art') {
    if (s.includes('2') && !s.includes('4')) return ['set2', 'all']
    if (s.includes('4')) return ['set4', 'all']
    return ['all', 'set4', 'set2']
  }
  if (s === 'normal' || s === 'auto') return ['auto']
  if (s === 'skill' || s === 'e') return ['skill']
  if (s === 'burst' || s === 'q') return ['burst']
  if (s === 'a1' || s === 'passive1') return ['passive1']
  if (s === 'a4' || s === 'passive2') return ['passive2']
  if (s === 'passive3') return ['passive3']
  const cMatch = s.match(/^(?:constellation|c)([1-6])$/)
  if (cMatch) return [`c${cMatch[1]}`]
  return [section, 'passive3', 'passive']
}

/**
 * Resolves the cleaned official Chinese/English skill, constellation, weapon, or artifact description
 * for a conditional definition (C1).
 */
export function getCondDescription(
  def: Pick<LocalizedConditionalDef, 'sheet' | 'kind' | 'section' | 'desc'>,
  refinement=1
): LocalizedText | undefined {
  if(def.kind==='weapon'){
    const descriptions=weaponDescriptionsData as Record<string,LocalizedText[]>
    const text=descriptions[def.sheet]?.[Math.max(1,Math.min(5,Math.round(refinement)))-1]
    if(text?.chs||text?.en)return text
  }
  if (def.desc && (def.desc.chs || def.desc.en)) return def.desc
  const secMap = SHEET_DESCRIPTIONS[def.sheet]
  if (!secMap) return undefined
  for (const key of normalizeDescSection(def.kind, def.section)) {
    const entry = secMap[key]
    if (entry && (entry.chs || entry.en)) return entry
  }
  return undefined
}
