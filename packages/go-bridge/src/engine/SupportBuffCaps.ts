import type { TeammateStatOverrides } from './OptimizerAdapter'

export type SupportCapStatKey = keyof TeammateStatOverrides

export interface SupportBuffCapNote {
  stat: SupportCapStatKey
  value: number
  chs: string
  en: string
}

export interface SupportBuffCapSuggestion {
  /** Merged official max-cap stat overrides from character + weapon. */
  overrides: TeammateStatOverrides
  /** Human-readable reasons for each auto-capped threshold. */
  notes: SupportBuffCapNote[]
  /** Linear / uncapped team-buff scaling stats that should be entered manually rather than auto-maxed. */
  uncappedStats: Array<{ stat: SupportCapStatKey; chs: string; en: string }>
}

interface CapRule {
  stat: SupportCapStatKey
  value: number
  chs: string
  en: string
}

/**
 * Exact team-buff cap thresholds verified against upstream GO/Pando and local Beta formulas.
 * Only buffs with a real mathematical ceiling are auto-filled so linear scalers never inflate damage.
 */
const CHARACTER_BUFF_CAPS: Record<string, CapRule[]> = {
  // Beta & Nod-Krai / Stellar / Moonsign roster
  Danica: [{ stat: 'atk', value: 4000, chs: '达尼卡 Q 加攻／C6 星超导吃满需 4000 攻击', en: 'Danica Q ATK / C6 Stellar cap at 4000 ATK' }],
  Anastasya: [{ stat: 'atk', value: 2000, chs: '女皇星烁欢庆吃满需 2000 攻击', en: 'Anastasya Stellar Jubilee cap at 2000 ATK' }],
  Vodyanitsa: [{ stat: 'hp', value: 65000, chs: '沃雅尼莎 A4 水冰／星扩散附伤吃满需 65000 生命', en: 'Vodyanitsa A4 DMG Inc cap at 65000 HP' }],
  Odette: [{ stat: 'atk', value: 3000, chs: '奥黛塔 A4 星超导倍率吃满需 3000 攻击', en: 'Odette A4 Stellar mult cap at 3000 ATK' }],
  Nicole: [{ stat: 'atk', value: 4000, chs: '尼可 E 全队加攻吃满需 4000 攻击', en: 'Nicole E team ATK cap at 4000 ATK' }],
  Prune: [{ stat: 'atk', value: 4000, chs: 'Prune A4 增伤吃满需 4000 攻击', en: 'Prune A4 DMG cap at 4000 ATK' }],
  Sandrone: [{ stat: 'atk', value: 2000, chs: '桑多涅星超导基础增伤吃满需 2000 攻击', en: 'Sandrone Stellar-Conduct base DMG cap at 2000 ATK' }],
  Vesna: [{ stat: 'atk', value: 2000, chs: '维斯娜星扩散基础增伤吃满需 2000 攻击', en: 'Vesna Stellar-Swirl base DMG cap at 2000 ATK' }],
  Alyosha: [{ stat: 'enerRech_', value: 200, chs: '阿罗夏 A4 充能转化吃满需 200% 充能', en: 'Alyosha A4 ER cap at 200% ER' }],
  Mitya: [{ stat: 'eleMas', value: 500, chs: '米提亚星超导基础增伤吃满需 500 精通', en: 'Mitya Stellar-Conduct base DMG cap at 500 EM' }],
  Columbina: [{ stat: 'hp', value: 35000, chs: '少女月曜基础增伤吃满需 35000 生命', en: 'Columbina Lunar base DMG cap at 35000 HP' }],
  Ineffa: [{ stat: 'atk', value: 2000, chs: '伊涅芙月感电基础增伤／C1 吃满需 2000 攻击', en: 'Ineffa Lunar-Charged base / C1 cap at 2000 ATK' }],
  Lauma: [{ stat: 'eleMas', value: 800, chs: '拉乌玛月绽放基础增伤吃满需 800 精通', en: 'Lauma Lunar-Bloom base DMG cap at 800 EM' }],
  Nefer: [{ stat: 'eleMas', value: 800, chs: '奈芙尔月绽放基础增伤吃满需 800 精通', en: 'Nefer Lunar-Bloom base DMG cap at 800 EM' }],
  Flins: [{ stat: 'atk', value: 2000, chs: '菲林斯月感电基础增伤吃满需 2000 攻击', en: 'Flins Lunar-Charged base DMG cap at 2000 ATK' }],
  Linnea: [{ stat: 'def', value: 2000, chs: '琳妮娅月结晶基础增伤吃满需 2000 防御', en: 'Linnea Lunar-Crystallize base DMG cap at 2000 DEF' }],
  Zibai: [{ stat: 'def', value: 2000, chs: '兹白月结晶基础增伤吃满需 2000 防御', en: 'Zibai Lunar-Crystallize base DMG cap at 2000 DEF' }],
  // Classic & Natlan supports with explicit team-buff caps
  Iansan: [{ stat: 'atk', value: 3000, chs: '伊安珊 Q 加攻吃满需约 3000 攻击', en: 'Iansan Q ATK cap at 3000 ATK' }],
  Chevreuse: [{ stat: 'hp', value: 40000, chs: '夏沃蕾 A4 全队加攻吃满需 40000 生命', en: 'Chevreuse A4 team ATK cap at 40000 HP' }],
  Baizhu: [{ stat: 'hp', value: 50000, chs: '白术 A4 反应增伤吃满需 50000 生命', en: 'Baizhu A4 reaction DMG cap at 50000 HP' }],
  Nilou: [{ stat: 'hp', value: 74445, chs: '妮露 A4 丰穰之核增伤吃满需 74445 生命', en: 'Nilou A4 Bountiful Core cap at 74445 HP' }],
  Dahlia: [{ stat: 'hp', value: 40000, chs: '塔利雅 A4 攻速吃满需 40000 生命', en: 'Dahlia A4 ATK SPD cap at 40000 HP' }],
  Sigewinne: [{ stat: 'hp', value: 65000, chs: '希格雯 A1 后台战技附伤吃满需 65000 生命', en: 'Sigewinne A1 skill DMG Inc cap at 65000 HP' }],
  Xianyun: [{ stat: 'atk', value: 4500, chs: '闲云 A4 下落附伤吃满需 4500 攻击', en: 'Xianyun A4 plunge DMG Inc cap at 4500 ATK' }],
  Albedo: [{ stat: 'def', value: 3000, chs: '阿贝多魔导全队增伤吃满需 3000 防御', en: 'Albedo Hexerei team DMG cap at 3000 DEF' }],
  Nahida: [{ stat: 'eleMas', value: 1000, chs: '纳西妲 A1 精通共享吃满需 1000 精通', en: 'Nahida A1 EM share cap at 1000 EM' }],
}

const WEAPON_BUFF_CAPS: Record<string, CapRule[]> = {
  PeakPatrolSong: [{ stat: 'def', value: 3200, chs: '岩峰巡歌全队增伤吃满需 3200 防御', en: 'Peak Patrol Song team DMG cap at 3200 DEF' }],
  HymnOfTheMaelstrom: [{ stat: 'hp', value: 60000, chs: '漩涡圣歌团队加成吃满需 60000 生命', en: 'Hymn of the Maelstrom buff cap at 60000 HP' }],
  AngelosHeptades: [{ stat: 'atk', value: 2700, chs: '武器全队增伤吃满需约 2700 攻击', en: 'Angelos Heptades team DMG cap at 2700 ATK' }],
}

const UNCAPPED_TEAM_SCALERS: Record<string, Array<{ stat: SupportCapStatKey; chs: string; en: string }>> = {
  KaedeharaKazuha: [{ stat: 'eleMas', chs: '万叶 A4 增伤随元素精通无上限增长，请按目标精通填写', en: 'Kazuha A4 scales linearly with EM (no cap)' }],
  Sucrose: [{ stat: 'eleMas', chs: '砂糖 A4 精通共享随自身精通无上限增长，请按目标精通填写', en: 'Sucrose A4 scales linearly with EM (no cap)' }],
  Shenhe: [{ stat: 'atk', chs: '申鹤冰翎附伤随攻击力无上限增长，请按目标攻击填写', en: 'Shenhe Icy Quill scales linearly with ATK (no cap)' }],
  YunJin: [{ stat: 'def', chs: '云堇 Q 普攻附伤随防御力无上限增长，请按目标防御填写', en: 'Yun Jin Q scales linearly with DEF (no cap)' }],
  Candace: [{ stat: 'hp', chs: '坎蒂丝 A4 普攻增伤随生命值无上限增长，请按目标生命填写', en: 'Candace A4 scales linearly with HP (no cap)' }],
  Xilonen: [{ stat: 'def', chs: '希诺宁 C4 附伤随防御力无上限增长（专武已单独计算上限）', en: 'Xilonen C4 scales linearly with DEF (no cap)' }],
}

export function getSupportBuffCapSuggestion(
  charKey: string,
  weaponKey?: string
): SupportBuffCapSuggestion {
  const rules: CapRule[] = [
    ...(CHARACTER_BUFF_CAPS[charKey] ?? []),
    ...(weaponKey ? WEAPON_BUFF_CAPS[weaponKey] ?? [] : []),
  ]
  const overrides: TeammateStatOverrides = {}
  const notes: SupportBuffCapNote[] = []
  for (const rule of rules) {
    const prev = overrides[rule.stat]
    if (prev === undefined || rule.value > prev) {
      overrides[rule.stat] = rule.value
    }
    notes.push({ stat: rule.stat, value: rule.value, chs: rule.chs, en: rule.en })
  }
  const uncappedStats = UNCAPPED_TEAM_SCALERS[charKey] ?? []
  return { overrides, notes, uncappedStats }
}
