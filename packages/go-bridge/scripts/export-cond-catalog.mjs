import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..', '..', '..')
const goRoot = path.join(repoRoot, 'vendor', 'genshin-optimizer')
const locRoot = path.join(goRoot, 'libs', 'gi', 'localization', 'assets', 'locales')
const dmLocRoot = path.join(goRoot, 'libs', 'gi', 'dm-localization', 'assets', 'locales')

const jsonCache = new Map()
function readLocJson(locale, ns) {
  const cacheKey = `${locale}:${ns}`
  if (jsonCache.has(cacheKey)) return jsonCache.get(cacheKey)
  const dmPath = path.join(dmLocRoot, locale, `${ns}.json`)
  const locPath = path.join(locRoot, locale, `${ns}.json`)
  let obj = null
  if (fs.existsSync(locPath)) {
    obj = JSON.parse(fs.readFileSync(locPath, 'utf-8'))
  } else if (fs.existsSync(dmPath)) {
    obj = JSON.parse(fs.readFileSync(dmPath, 'utf-8'))
  }
  jsonCache.set(cacheKey, obj)
  return obj
}

function getNested(obj, dottedKey) {
  if (!obj || typeof obj !== 'object') return undefined
  if (Object.prototype.hasOwnProperty.call(obj, dottedKey)) return obj[dottedKey]
  const parts = dottedKey.split('.')
  let cur = obj
  for (const p of parts) {
    if (cur == null || typeof cur !== 'object') return undefined
    cur = cur[p]
  }
  return cur
}

function flattenTextValue(val) {
  if (typeof val === 'string') return val
  if (typeof val === 'number') return String(val)
  if (Array.isArray(val)) return val.map(flattenTextValue).filter(Boolean).join('\n')
  if (val && typeof val === 'object') {
    return Object.values(val).map(flattenTextValue).filter(Boolean).join('\n')
  }
  return ''
}

function cleanI18nText(raw, values) {
  let out = flattenTextValue(raw)
  if (!out) return ''
  if (values && typeof values === 'object') {
    for (const [k, v] of Object.entries(values)) {
      out = out.replaceAll(`{{${k}}}`, String(v))
    }
  }
  // Remove ALL React/i18next inline tags including attribute-bearing <tooltip ns=... baseKey18=... values=[]>
  out = out
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?[a-zA-Z0-9_-]+(?:\s+[^>]*)?>/g, '')
    .replace(/\s+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return out
}

const CHS_SUPPLEMENT_SHEET = {
  'afterUse.skillPress': '点按元素战技后',
  'afterUse.skillHold': '长按元素战技后',
  charOffField: '处于队伍后台时',
  hpChange: '当前生命值提升或降低时',
  'hitOp.normalChargedSkillBurst': '普攻、重击、战技或爆发命中敌人',
  protectedByShieldCrystalOrLunar: '处于结晶护盾庇护下',
  'bond.changes': '生命之契数值提升或降低时',
  'elementalReaction.pyro': '触发火元素相关反应后',
  'elementalReaction.hydro': '触发水元素相关反应后',
  'elementalReaction.electro': '触发雷元素相关反应后',
  'elementalReaction.cryo': '触发冰元素相关反应后',
  'elementalReaction.anemo': '触发风元素相关反应后',
  'elementalReaction.geo': '触发岩元素相关反应后',
  'elementalReaction.dendro': '触发草元素相关反应后',
  'elementalReaction.nightsoul.pyro': '夜魂加持下触发火元素相关反应后',
  'elementalReaction.nightsoul.hydro': '夜魂加持下触发水元素相关反应后',
  'elementalReaction.nightsoul.electro': '夜魂加持下触发雷元素相关反应后',
  'elementalReaction.nightsoul.cryo': '夜魂加持下触发冰元素相关反应后',
  'elementalReaction.nightsoul.anemo': '夜魂加持下触发风元素相关反应后',
  'elementalReaction.nightsoul.geo': '夜魂加持下触发岩元素相关反应后',
  'elementalReaction.nightsoul.dendro': '夜魂加持下触发草元素相关反应后',
}

const CHS_SUPPLEMENT_CHAR_COND = {
  'Furina:burstFanfare': '元素爆发「气氛值」层数',
  'Furina:c2Overstack': '二命溢出气氛值（提升生命上限）',
  'Furina:skillHpConsumeStacks': '消耗生命值的队友数量',
  'Furina:c6': '六命「万众瞩目」水附魔',
  'Furina:c6Pneuma': '荒性/芒性形态（芒性额外生命倍率）',
  'Xilonen:nsBlessing': '处于「夜魂加持」状态',
  'Xilonen:sourceActive': '激活「源音采样」降低对应元素抗性',
  'Xilonen:c4Blooming': '四命「荣花之赐」普攻/重击/下落增伤',
  'Xilonen:c6Imperishable': '六命「永夜祝福」状态',
  'Xilonen:nsBurst': '触发「夜魂迸发」后防御力提升',
  'Chevreuse:overloaded': '触发超载反应（降低火雷抗性 40%）',
  'Chevreuse:a4': '固有天赋二：基于生命上限提升全队攻击力',
  'Chevreuse:c6': '六命治疗叠加火雷伤害加成层数',
  'Citlali:a1': '冻结/融化反应降低敌人火水抗性',
  'Citlali:c1': '一命「星刃」基于精通提升伤害',
  'Citlali:c2': '二命盾下角色提升元素精通 250 点',
  'Xianyun:a1': '固有天赋一：按命中敌人数提升下落攻击暴击率',
  'Xianyun:a4': '固有天赋二：仙力助推提升下落攻击伤害',
  'Mavuika:a4': '固有天赋二：消耗战意提升场上角色伤害',
  'Mavuika:c2': '二命减防 / 基础攻击力提升',
  'Iansan:burst': '元素爆发基于攻击力提升场上角色攻击力',
  'Escoffier:a4': '固有天赋二：按队内水冰人数降低敌人水冰抗性',
  'Columbina:burstDomain': '处于元素爆发「月之领域」内（提升月曜反应伤害）',
  'Columbina:c2Brilliance': '二命「皎辉」效果生效（提升生命上限并触发月兆·满辉加成）',
  'Columbina:c2Lunarcharged': '二命满辉 · 月感电（基于哥伦比娅生命提升场上角色攻击力）',
  'Columbina:c2Lunarbloom': '二命满辉 · 月绽放（基于哥伦比娅生命提升场上角色精通）',
  'Columbina:c2Lunarcrystallize': '二命满辉 · 月结晶（基于哥伦比娅生命提升场上角色防御力）',
  'Columbina:c4Buff': '四命触发引力干涉后月曜反应伤害提升',
  'Columbina:c6Lunarcharged': '六命 · 月感电暴击伤害 +80%',
  'Columbina:c6Lunarbloom': '六命 · 月绽放暴击伤害 +80%',
  'Columbina:c6Lunarcrystallize': '六命 · 月结晶暴击伤害 +80%',
  'Columbina:a1Stacks': '固有天赋一「月诱」层数（提升暴击率）',
  'Flins:c2AfterElectro': '二命雷元素攻击命中后降低敌人雷元素抗性',
  'Ineffa:a4AfterBurst': '固有天赋二：施放元素爆发后基于攻击力提升全队元素精通',
  'Ineffa:c1AfterShield': '一命护盾庇护下提升全队月感电伤害',
  'NocturnesCurtainCall:passive': '触发月曜反应/恢复能量后生命上限 +14%~22%（提升哥伦比娅生命转化）',
  'FracturedHalo:afterSkillBurst': '施放战技/爆发后攻击力 +24%~48%（提升伊涅芙攻击转化）',
  'NightOfTheSkysUnveiling:4GleamingMoon': '触发月曜反应后获得「月辉明光·蓄念」效果（暴击率 +15%/30%）',
  'SilkenMoonsSerenade:4GleamingMoon': '造成元素伤害后获得「月辉明光·崇信」（全队精通 +60/120）',
  'PeakPatrolSong:odeMaxed': '达到 2 层时基于防御力提升全队所有元素伤害',
  'PeakPatrolSong:odeStacks': '「荣花之歌」层数（提升防御力与元素伤害）',
  'Nicole:lockHomework': '魔女的课业（计入全队魔女会人数）',
  'UrakuMisugiri:teamGeo': '队伍中附近角色在场上造成岩元素伤害后（普攻/战技增伤进一步提升 100%）',
  'AThousandBlazingSuns:nightsoul': '处于夜魂加持状态（焚光效果提升 75%）',
  'Albedo:a1LockSilver': '场上存在「银华」',
  'Albedo:c4LockAfterJump': '附近场上角色在银华附近跃起后',
  'Albedo:c6LockAfterDestroy': '施放元素爆发并摧毁银华后',
  'Albedo:lockCreateSilver': '生成「银华」后',
  'Albedo:lockCreateSolar': '创造「阳华」后',
  'Albedo:lockHomework': '完成「魔女的课业」后',
  'Arlecchino:bondPercent': '当前生命之契百分比',
  'Arlecchino:c2AfterAbsorb': '回收「血偿勒令·结」后',
  'Baizhu:a1HpStatus': '当前场上角色生命值状态',
  'Beidou:lockRevelation': '完成「魔女的启示」后',
  'Beidou:lockStellarRadianceSc': '角色处于「极星辉域」内',
  'Chasca:a1InMultitarget': '处于多重瞄准状态',
  'Chasca:c6FatalRounds': '处于「命袭」状态',
  'Chevreuse:a1AfterOverload': '触发超载反应后',
  'Chevreuse:a4AfterBall': '发射「超量装药弹头」后',
  'Chevreuse:c6AfterHealStacks': '受到「近迫式急促拦射」治疗层数',
  'Chiori:a1Infusion': '处于「裁锦」效果下（获得岩元素附魔）',
  'Chiori:a4Construct': '队伍中附近的角色创造岩元素创造物后',
  'Clorinde:a1Reactions': '队伍中附近的角色触发雷元素相关反应层数',
  'Clorinde:c4BondPercent': '当前生命之契百分比',
  'CrimsonMoonsSemblance:bond': '当前生命之契百分比（触发增伤条件）',
  'Dahlia:burstActive': '场上角色处于「西风之眷」效果影响下',
  'Dahlia:c2BurstConsumed': '消耗「祝颂」唤出圣眷护盾后',
  'Diluc:DilucC2': '迪卢克受到伤害后（可叠加 3 层）',
  'Diona:lockRevelation': '完成「魔女的启示」后',
  'Diona:lockStellarRadianceSc': '处于「极星辉域」辉映效果下',
  'DisasterAndRemorse:irreparable': '处于「无愈」效果下（战技与爆发增伤）',
  'DisasterAndRemorse:unforgivable': '处于「无赦」效果下（普攻与重击增伤）',
  'DisenchantmentInDeepShadow:state': '敌人处于超导或星超导反应影响下',
  'Durin:burstForm': '精质转变状态（白化之是 / 黑化之非）',
  'Emilie:a4Burning': '敌人处于燃烧状态下',
  'Emilie:c2Hit': '战技、爆发或清露香氛命中敌人后',
  'Emilie:c6Fragrance': '处于「香迹留驻」效果下',
  'FinaleOfTheDeep:bond': '清除生命之契数值（提升攻击力）',
  'FinaleOfTheDeepGalleries:0EnergyNoBurst': '元素能量为 0 且 6 秒内未造成元素爆发伤害（普攻增伤）',
  'FinaleOfTheDeepGalleries:0EnergyNoNormal': '元素能量为 0 且 6 秒内未造成普通攻击伤害（爆发增伤）',
  'Fischl:lockC6Oz': '奥兹协同攻击后',
  'Fischl:lockEcLc': '队伍角色触发感电或月感电反应后',
  'Fischl:lockHomework': '完成「魔女的课业」后',
  'Fischl:lockOverload': '队伍角色触发超载反应后',
  'FlowingPurity:bond': '清除生命之契数值（提升全元素增伤）',
  'GildedDreams:overrideOther': '手动覆盖不同元素队友数',
  'GildedDreams:overrideSame': '手动覆盖同元素队友数',
  'HeartOfTheFurnace:4Stellar': '触发星烁反应或造成星烁反应伤害后',
  'Ifa:a1Essentials': '「救援要义」点数',
  'Ifa:a4NsBurst': '队伍中附近的角色触发「夜魂迸发」后',
  'Klee:lockBadge': '持有的「轰轰勋章」数量',
  'Klee:lockC1': '召唤火花轰击敌人后',
  'Klee:lockHomework': '完成「魔女的课业」后',
  'Lauma:skillVerdantDew': '消耗的「草露」数量',
  'Lohen:lockBuff': '施放特殊战技或爆发后「争胜」不低于 50%',
  'Lohen:willConsumed': '消耗的「争胜」层数',
  'Lynette:c6AfterThrust': '施放谜影突刺后（风附魔与风伤加成）',
  'Lyney:propStacks': '清除的「隐具余数」层数',
  'Mitya:a0StellarRadianceSc': '角色处于「极星辉域」内',
  'Mitya:a1Beacons': '稳态：携带的「递变信标」数量',
  'Mitya:a4Stacks': '创造「递变信标」层数',
  'Mitya:c1Core': '场上存在「侦测炉心」',
  'Mitya:c2CoreField': '存在「侦测炉心」且敌人处于极星辉域内',
  'Mitya:c2CoreType': '「侦测炉心」状态（稳态 / 过载）',
  'Mitya:skillDetonation': '消耗的「递变信标」数量',
  'Mona:lockHomework': '完成「魔女的课业」后',
  'Mona:lockStacks': '「水星的星光」层数',
  'Mualani:a4Stacks': '清除的「逐浪心得」层数',
  'Navia:shotsHit': '玫瑰晶弹命中枚数',
  'Navia:skillCharges': '消耗的「裂晶弹片」枚数',
  'Nefer:a1VeilStacks': '「伪秘之帷」层数',
  'Nefer:burstVeilsAbsorbed': '施放爆发消耗的「伪秘之帷」层数',
  'Nefer:c4ShadowDance': '奈芙尔处于「影舞」状态下',
  'Neuvillette:a1Stacks': '「遗龙之荣」层数',
  'ObsidianCodex:2NightsoulBlessing': '装备者在场上且处于夜魂加持状态',
  'ObsidianCodex:4NightsoulConsume': '装备者在场上消耗 1 点夜魂值后',
  'Qiqi:QiqiC6': '场上角色消耗「玄微一瞥」效果',
  'Qiqi:QiqiLk': '「寒病鬼差」存在期间',
  'Qiqi:lockRevelation': '完成「魔女的启示」后',
  'Qiqi:lockStellarRadianceSc': '角色处于「极星辉域」内',
  'RaidenShogun:InBurst': '处于「梦想一心」状态下',
  'Razor:lockC6Sigil': '消耗「雷之印」后',
  'Razor:lockHomework': '完成「魔女的课业」后',
  'Sandrone:a1Decoding': '法洁欧的解算功率超过 50 点',
  'Sandrone:a1Tactics': '消耗的「精算战术」层数',
  'ScarletProof:4Ss': '装备者触发星扩散反应后',
  'Sigewinne:skillTier': '激愈水球阶数',
  'SongOfDaysPast:healing': '「渴盼」效果记录的治疗量',
  'SongOfStillness:afterHeal': '装备者受到治疗后',
  'TidalShadow:afterHeal': '装备者受到治疗后',
  'Valeriy:a0StellarRadianceSc': '角色处于「极星辉域」内（辉映·星超导）',
  'Valeriy:a4Momentum': '消耗的「冲击势能」层数',
  'Valeriy:c6Hit': '敌人被特殊重击或雷霰重弹命中后',
  'Valeriy:chargedOffensive': '消耗 1 层「攻斥指令」',
  'Varesa:a1Rainbow': '处于「虹色坠击」效果下',
  'Varesa:c4Diligent': '处于「精进勇猛」效果下',
  'Varesa:c4FpApex': '处于炽热激情或极限驱动状态下',
  'Venti:lockBurstSwirl': '暴风之眼存在且附近场上角色触发扩散反应',
  'Venti:lockHomework': '完成「魔女的课业」后',
  'Vesna:a0StellarRadiance': '队伍角色触发星扩散反应后',
  'Vesna:a1Stacks': '「整肃」层数',
  'Vesna:skillArmed': '处于「巡风列装」状态下',
  'VividNotions:dawn': '处于「初霞之彩」效果下（进行下落攻击后）',
  'VividNotions:twilight': '处于「苍暮之辉」效果下（施放战技或爆发后）',
  'Vodyanitsa:a1Vortex': '创造或引爆「流荡风旋」后',
  'Vodyanitsa:a4Chorus': '消耗 1 层「重唱」',
  'Vodyanitsa:a4LeadVocal': '消耗 1 层「领唱」',
  'Vodyanitsa:c1Heal': '触发「遥久之歌」治疗效果后',
  'Vodyanitsa:c2State': '处于「黑与白的双音」状态下',
  'Vodyanitsa:c4State': '触发「遥久之歌」治疗效果后（受治疗角色生命值状态）',
  'Vodyanitsa:skillSong': '处于「遥久之歌」状态下',
  'Wriothesley:a4EdictStacks': '「检偿之敕」层数',
  'Wriothesley:lockRevelation': '完成「魔女的启示」后',
  'Wriothesley:lockStellarRadianceSc': '角色处于「极星辉域」内',
  'YaeMiko:c1': '触发超导/星超导反应或造成星超导伤害后',
  'YaeMiko:c2': '杀生樱位阶',
  'YunJin:c4': '触发结晶或月结晶反应后',
  'TravelerAnemo:skillAbsorption': '风涡剑发生元素转化',
  'TravelerAnemo:anemoBurstAbsorption': '风息激荡发生元素转化',
  'TravelerAnemo:anemoC6Hit': '六命：敌人受到风息激荡伤害（降风抗及转化元素抗性 20%）',
  'TravelerGeo:geoC1BurstArea': '一命：处于岩潮叠嶂岩嶂内（场上角色暴击率 +10%）',
  'TravelerGeo:lockedPassiveHit': '重击·镇岩命中敌人（全队护盾强效提升）',
  'TravelerElectro:electroSkillAmulet': '角色吸收丰穰勾玉（提升元素充能效率）',
  'TravelerElectro:electroC2Thunder': '二命：威光落雷命中敌人（雷抗 -15%）',
  'TravelerDendro:a1Stacks': '固有天赋一：「莲光遍照」层数（场上角色每层 +6 精通）',
  'TravelerDendro:c6BurstEffect': '六命：处于草灯莲领域内（草伤及幻变元素伤害 +12%）',
  'TravelerDendro:c6BurstEle': '六命：草灯莲发生幻变的元素类型',
  'TravelerHydro:suffusion': '处于「充盈」状态（露滴伤害基于生命上限提高）',
  'TravelerHydro:a4HpConsumedPercent': '固有天赋二：充盈消耗生命上限比例（喷发激流基础伤害提升，上限 5000）',
  'TravelerHydro:lockedPassiveHp': '重击·水狱时生命值 ≥ 50%（消耗 10% 生命，额外 +100% 攻击力伤害）',
  'TravelerPyro:c1SkillActive': '一命：焰烈之槛或灼火之槛存在期间（场上角色增伤 +6%）',
  'TravelerPyro:c1Ns': '一命：场上角色处于夜魂加持状态（额外增伤 +9%）',
  'TravelerPyro:c4AfterBurst': '四命：施放元素爆发后（自身火元素伤害 +20%）',
  'TravelerPyro:c6InNs': '六命：处于夜魂加持状态（火附魔，普攻/重击/下落暴伤 +40%）',
  'TravelerCryo:a0StellarRadiance': '固有天赋：星辉共鸣形态（星超导 / 星扩散）',
  'TravelerCryo:a1ScStar': '固有天赋一：场上存在霜刺星（冰附魔与普攻/重击/下落基础伤害提升）',
  'TravelerCryo:burstFrostglow': '元素爆发：消耗的霜辉层数',
  'TravelerCryo:c2Crystal': '二命：冰晶命中敌人后（场上角色元素精通提升）',
  'TravelerCryo:c2ActiveStellar': '二命：场上角色处于星烁状态下（精通加成翻倍）',
}

const TRAVELER_NORMALIZED_RE = /^Traveler(Anemo|Geo|Electro|Dendro|Hydro|Pyro|Cryo)$/

const TRAVELER_SHARED_LABELS = {
  bonusCanned: {
    section: 'questBonus',
    chs: '魔神任务「近在咫尺的目标」激活罐装知识（基础攻击力 +3）',
    en: 'After using Activated - Canned Knowledge in Archon Quest "Ever So Close" (+3 Base ATK)',
  },
  bonusSkirk1: {
    section: 'questBonus',
    chs: '丝柯克传说任务特训第 2 阶段（基础攻击力 +7）',
    en: "After completing step 2 of Special Training in Skirk's Story Quest (+7 Base ATK)",
  },
  bonusSkirk2: {
    section: 'questBonus',
    chs: '丝柯克传说任务特训第 6 阶段（元素精通 +15）',
    en: "After completing step 6 of Special Training in Skirk's Story Quest (+15 EM)",
  },
  bonusSkirk3: {
    section: 'questBonus',
    chs: '丝柯克传说任务特训第 9 阶段（基础生命值 +50）',
    en: "After completing step 9 of Special Training in Skirk's Story Quest (+50 Base HP)",
  },
  lockedPassive: {
    section: 'lockedPassive',
    chs: '完成魔神任务「真月」后天赋强化（解锁特殊重击与元素共鸣加成）',
    en: 'After completing the Archon Quest "True Moon" (Talents enhanced)',
  },
}

const TRAVELER_RESONANCE_CONDS = [
  { name: 'traveleranemo', chs: '已与风元素共鸣（暴击率 +10%）', en: 'Resonated with Anemo (+10% CRIT Rate)' },
  { name: 'travelergeo', chs: '已与岩元素共鸣（防御力 +20%）', en: 'Resonated with Geo (+20% DEF)' },
  { name: 'travelerelectro', chs: '已与雷元素共鸣（元素充能效率 +20%）', en: 'Resonated with Electro (+20% Energy Recharge)' },
  { name: 'travelerdendro', chs: '已与草元素共鸣（元素精通 +60）', en: 'Resonated with Dendro (+60 Elemental Mastery)' },
  { name: 'travelerhydro', chs: '已与水元素共鸣（生命值上限 +20%）', en: 'Resonated with Hydro (+20% HP)' },
  { name: 'travelerpyro', chs: '已与火元素共鸣（攻击力 +20%）', en: 'Resonated with Pyro (+20% ATK)' },
  { name: 'travelercryo', chs: '已与冰元素共鸣（暴击伤害 +20%）', en: 'Resonated with Cryo (+20% CRIT DMG)' },
]

function resolveRef(locale, ref) {
  if (!ref || !ref.ns || !ref.key) return ''
  if (locale === 'chs' && ref.ns === 'sheet' && CHS_SUPPLEMENT_SHEET[ref.key]) {
    return cleanI18nText(CHS_SUPPLEMENT_SHEET[ref.key], ref.values)
  }
  const data = readLocJson(locale, ref.ns)
  const raw = getNested(data, ref.key)
  if (raw !== undefined) {
    const cleaned = cleanI18nText(raw, ref.values)
    if (cleaned) return cleaned
  }
  // Fallback to en if chs missing
  if (locale !== 'en') {
    const enData = readLocJson('en', ref.ns)
    const enRaw = getNested(enData, ref.key)
    if (enRaw !== undefined) {
      return cleanI18nText(enRaw, ref.values)
    }
  }
  return ''
}

function resolveCandidates(locale, refs) {
  for (const ref of refs) {
    const text = resolveRef(locale, ref)
    if (text) return text
  }
  return ''
}

function parseTsFile(filePath) {
  const code = fs.readFileSync(filePath, 'utf-8')
  return ts.createSourceFile(filePath, code, ts.ScriptTarget.Latest, true)
}

function evalSimpleLiteral(node) {
  if (!node) return undefined
  while (
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isParenthesizedExpression(node) ||
    ts.isTypeAssertionExpression(node)
  ) {
    node = node.expression
  }
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text
  if (ts.isNumericLiteral(node)) return Number(node.text)
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false
  if (node.kind === ts.SyntaxKind.NullKeyword) return null
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken) {
    const v = evalSimpleLiteral(node.operand)
    return typeof v === 'number' ? -v : undefined
  }
  if (ts.isArrayLiteralExpression(node)) {
    return node.elements.map(evalSimpleLiteral)
  }
  if (ts.isObjectLiteralExpression(node)) {
    const out = {}
    for (const prop of node.properties) {
      if (ts.isPropertyAssignment(prop)) {
        const key = getPropName(prop.name)
        if (key !== undefined) out[key] = evalSimpleLiteral(prop.initializer)
      }
    }
    return out
  }
  return undefined
}

function getPropName(nameNode) {
  if (!nameNode) return undefined
  if (ts.isIdentifier(nameNode) || ts.isStringLiteral(nameNode) || ts.isNumericLiteral(nameNode)) {
    return nameNode.text
  }
  return undefined
}

function extractTopLevelConstObject(filePath, varName) {
  const sf = parseTsFile(filePath)
  let found = null
  function visit(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === varName) {
      found = evalSimpleLiteral(node.initializer)
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return found ?? {}
}

function humanizeCondName(name) {
  return name
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/(\d+)([A-Za-z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d+)/g, '$1 $2')
    .trim()
}

const ELEMENT_LABELS = {
  pyro: { chs: '火元素', en: 'Pyro' },
  hydro: { chs: '水元素', en: 'Hydro' },
  electro: { chs: '雷元素', en: 'Electro' },
  cryo: { chs: '冰元素', en: 'Cryo' },
  anemo: { chs: '风元素', en: 'Anemo' },
  geo: { chs: '岩元素', en: 'Geo' },
  dendro: { chs: '草元素', en: 'Dendro' },
  physical: { chs: '物理', en: 'Physical' },
}

const SECTION_DEFAULT_TITLES = {
  auto: { chs: '普通攻击', en: 'Normal Attack' },
  skill: { chs: '元素战技', en: 'Elemental Skill' },
  burst: { chs: '元素爆发', en: 'Elemental Burst' },
  passive1: { chs: '固有天赋 1', en: 'Ascension 1 Passive' },
  passive2: { chs: '固有天赋 2', en: 'Ascension 4 Passive' },
  passive3: { chs: '固有天赋 3', en: 'Passive Talent' },
  lockedPassive: { chs: '固有天赋 · 真月强化', en: 'Passive · True Moon' },
  questBonus: { chs: '任务永久加成', en: 'Quest Bonuses' },
  constellation1: { chs: '命之座 第1层', en: 'Constellation 1' },
  constellation2: { chs: '命之座 第2层', en: 'Constellation 2' },
  constellation3: { chs: '命之座 第3层', en: 'Constellation 3' },
  constellation4: { chs: '命之座 第4层', en: 'Constellation 4' },
  constellation5: { chs: '命之座 第5层', en: 'Constellation 5' },
  constellation6: { chs: '命之座 第6层', en: 'Constellation 6' },
  set2: { chs: '2 件套效果', en: '2-Piece Set' },
  set4: { chs: '4 件套效果', en: '4-Piece Set' },
  passive: { chs: '武器特效', en: 'Weapon Passive' },
  resonance: { chs: '元素共鸣 / 通用条件', en: 'Elemental Resonance / Combat' },
}

function parseCharUiSheets() {
  const sheetsDir = path.join(goRoot, 'libs', 'gi', 'formula-ui', 'src', 'char', 'sheets')
  const files = fs.readdirSync(sheetsDir).filter((f) => f.endsWith('.tsx') && f !== 'index.ts')
  // charKey -> condName -> { section, teamBuff, explicitRef }
  const result = {}

  for (const file of files) {
    const charKey = file.replace(/\.tsx$/, '')
    const sf = parseTsFile(path.join(sheetsDir, file))
    const map = {}

    function extractLabelRef(expr) {
      if (!expr || !ts.isCallExpression(expr)) return null
      const arg0 = expr.arguments[0]
      if (!arg0 || !ts.isStringLiteral(arg0)) return null
      const keyStr = arg0.text
      const values = expr.arguments[1] ? evalSimpleLiteral(expr.arguments[1]) : undefined
      if (ts.isIdentifier(expr.expression)) {
        if (expr.expression.text === 'st') return { ns: 'sheet', key: keyStr, values }
        if (expr.expression.text === 'stg') return { ns: 'sheet_gen', key: keyStr, values }
      }
      if (ts.isPropertyAccessExpression(expr.expression)) {
        const fn = expr.expression.name.text
        if (fn === 'ch') return { ns: `char_${charKey}`, key: keyStr, values }
        if (fn === 'chg') return { ns: `char_${charKey}_gen`, key: keyStr, values }
      }
      return null
    }

    function walkSection(node, currentSection) {
      if (ts.isCallExpression(node)) {
        const expr = node.expression
        const fnName = ts.isIdentifier(expr) ? expr.text : ''
        if (fnName === 'charConditionalDocument' && node.arguments.length >= 2) {
          const condArg = node.arguments[1]
          let condName = ''
          if (ts.isPropertyAccessExpression(condArg)) {
            condName = condArg.name.text
          } else if (ts.isElementAccessExpression(condArg) && ts.isStringLiteral(condArg.argumentExpression)) {
            condName = condArg.argumentExpression.text
          }
          if (condName) {
            let teamBuff = false
            let explicitRef = null
            const optsArg = node.arguments[2]
            if (optsArg && ts.isObjectLiteralExpression(optsArg)) {
              for (const prop of optsArg.properties) {
                if (ts.isPropertyAssignment(prop)) {
                  const pName = getPropName(prop.name)
                  if (pName === 'teamBuff') {
                    teamBuff = evalSimpleLiteral(prop.initializer) === true
                  } else if (pName === 'label') {
                    explicitRef = extractLabelRef(prop.initializer)
                  }
                }
              }
            }
            const existing = map[condName]
            map[condName] = {
              section: existing?.section || currentSection || 'skill',
              teamBuff: Boolean(existing?.teamBuff || teamBuff),
              explicitRef: explicitRef || existing?.explicitRef || null,
            }
          }
        }
      }
      ts.forEachChild(node, (child) => walkSection(child, currentSection))
    }

    function visitTop(node) {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === 'sheet') {
        if (node.initializer && ts.isObjectLiteralExpression(node.initializer)) {
          for (const prop of node.initializer.properties) {
            if (ts.isPropertyAssignment(prop)) {
              const sec = getPropName(prop.name)
              if (sec) walkSection(prop.initializer, sec)
            }
          }
        }
      }
      ts.forEachChild(node, visitTop)
    }
    visitTop(sf)
    result[charKey] = map
  }
  return result
}

function detectTeamBuffCondsInDataDir(dirPath) {
  const res = new Map()
  if (!fs.existsSync(dirPath)) return res
  const files = fs.readdirSync(dirPath).filter((f) => f.endsWith('.ts') && f !== 'index.ts' && f !== 'util.ts')
  for (const file of files) {
    const sheetKey = file.replace(/\.ts$/, '')
    const code = fs.readFileSync(path.join(dirPath, file), 'utf-8')
    const sf = parseTsFile(path.join(dirPath, file))
    const teamExprTexts = []
    const ownStatExprTexts = []
    function collect(node) {
      if (ts.isCallExpression(node)) {
        const txt = node.getText(sf)
        if (/^(teamBuff|notOwnBuff|enemyDebuff)\./.test(txt) || /^hexereiTally\s*\(/.test(txt)) {
          teamExprTexts.push(txt)
          return
        }
        if (/^ownBuff\.(premod|final)\.(hp|hp_|atk|atk_|def|def_|eleMas|enerRech_|critRate_)\b/.test(txt)) {
          ownStatExprTexts.push(txt)
          return
        }
      }
      ts.forEachChild(node, collect)
    }
    collect(sf)
    res.set(sheetKey, { code, teamExprs: teamExprTexts, ownStatExprs: ownStatExprTexts })
  }
  return res
}

function isCondReferencedInExprs(condName, code, exprs) {
  if (!exprs || exprs.length === 0) return false
  const aliases = new Set([condName])
  for (let pass = 0; pass < 4; pass++) {
    let added = false
    const declRe = /const\s+(\w+)\s*=([^;\n]+(?:\n\s+[^;\n]+)*)/g
    let m
    while ((m = declRe.exec(code)) !== null) {
      const varName = m[1]
      const rhs = m[2]
      if (aliases.has(varName)) continue
      for (const sym of aliases) {
        if (new RegExp(`\\b${sym}\\b`).test(rhs)) {
          aliases.add(varName)
          added = true
          break
        }
      }
    }
    const destructRe = /const\s*\{([^}]+)\}\s*=([^;\n]+(?:\n\s+[^;\n]+)*)/g
    while ((m = destructRe.exec(code)) !== null) {
      const namesBlock = m[1]
      const rhs = m[2]
      let matchesSym = false
      for (const sym of aliases) {
        if (new RegExp(`\\b${sym}\\b`).test(rhs)) {
          matchesSym = true
          break
        }
      }
      if (!matchesSym) continue
      for (const part of namesBlock.split(',')) {
        const trimmed = part.trim()
        if (!trimmed) continue
        const colonIdx = trimmed.indexOf(':')
        const bound = (colonIdx >= 0 ? trimmed.slice(colonIdx + 1) : trimmed).trim()
        if (/^\w+$/.test(bound) && !aliases.has(bound)) {
          aliases.add(bound)
          added = true
        }
      }
    }
    if (!added) break
  }
  for (const sym of aliases) {
    const re = new RegExp(`\\b${sym}\\b`)
    if (exprs.some((t) => re.test(t))) return true
  }
  return false
}

const CHS_SUPPLEMENT_OPTION_LABEL = {
  'Aloy:coil:coil1': '线圈 1 层',
  'Aloy:coil:coil2': '线圈 2 层',
  'Aloy:coil:coil3': '线圈 3 层',
  'Aloy:coil:rush': '冰驰状态',
  'Baizhu:a1HpStatus:below': '生命值低于 50%（治疗加成 +20%）',
  'Baizhu:a1HpStatus:above': '生命值不低于 50%（草伤 +25%）',
  'BlizzardStrayer:state:frozen': '处于冻结状态（暴击率 +40%）',
  'Deathmatch:stack:oneOrNone': '身边敌人少于 2 个（攻击力提升）',
  'Deathmatch:stack:moreThanOne': '身边敌人不少于 2 个（攻击/防御提升）',
  'Diona:Constellation6:lower': '生命值不高于 50%（受治疗加成 +30%）',
  'Diona:Constellation6:higher': '生命值高于 50%（元素精通 +200）',
  'Durin:burstForm:white': '白化之是',
  'Durin:burstForm:dark': '黑化之非',
  'Eula:Grimheart:stack1': '冷酷之心 1 层',
  'Eula:Grimheart:stack2': '冷酷之心 2 层',
  'FadingTwilight:state:evengleam': '夕暮',
  'FadingTwilight:state:afterglow': '流霞',
  'FadingTwilight:state:dawnblaze': '朝晖',
  'Gaming:a4HpState:below': '生命值低于 50%（受治疗加成 +20%）',
  'Gaming:a4HpState:above': '生命值不低于 50%（瑞兽登楼增伤 +20%）',
  'Mitya:c2CoreType:steady': '稳态（全队精通提升）',
  'Mitya:c2CoreType:overloaded': '过载（场上角色精通提升）',
  'Tighnari:c4:after': '施放爆发后（全队精通 +60）',
  'Tighnari:c4:react': '触发草元素反应后（额外精通 +60）',
  'Venti:c2:hit': '元素战技命中（减风/物抗 12%）',
  'Venti:c2:launched': '敌人被击飞落地前（额外减抗 12%）',
  'Vodyanitsa:c2State:voice': '黑与白的双音',
  'Vodyanitsa:c2State:vortex': '存在流荡风旋 / 辉映状态',
  'Vodyanitsa:c4State:below': '受治疗角色生命值 < 40%（治疗量 +50%）',
  'Vodyanitsa:c4State:above1': '受治疗角色生命值 ≥ 40% · 1 层',
  'Vodyanitsa:c4State:above2': '受治疗角色生命值 ≥ 40% · 2 层',
  'Vodyanitsa:c4State:above3': '受治疗角色生命值 ≥ 40% · 3 层',
  'TravelerHydro:a4HpConsumedPercent:0.04': '消耗 4% 生命上限',
  'TravelerHydro:a4HpConsumedPercent:0.08': '消耗 8% 生命上限',
  'TravelerHydro:a4HpConsumedPercent:0.12': '消耗 12% 生命上限',
  'TravelerHydro:a4HpConsumedPercent:0.16': '消耗 16% 生命上限',
  'TravelerHydro:a4HpConsumedPercent:0.2': '消耗 20% 生命上限',
  'TravelerHydro:a4HpConsumedPercent:0.24': '消耗 24% 生命上限',
  'TravelerCryo:a0StellarRadiance:sc': '星超导 (SC · 星辉共鸣)',
  'TravelerCryo:a0StellarRadiance:ss': '星扩散 (SS · 星辉共鸣)',
}

const EN_SUPPLEMENT_OPTION_LABEL = {
  'TravelerHydro:a4HpConsumedPercent:0.04': '4% Max HP consumed',
  'TravelerHydro:a4HpConsumedPercent:0.08': '8% Max HP consumed',
  'TravelerHydro:a4HpConsumedPercent:0.12': '12% Max HP consumed',
  'TravelerHydro:a4HpConsumedPercent:0.16': '16% Max HP consumed',
  'TravelerHydro:a4HpConsumedPercent:0.2': '20% Max HP consumed',
  'TravelerHydro:a4HpConsumedPercent:0.24': '24% Max HP consumed',
  'TravelerCryo:a0StellarRadiance:sc': 'Stellar-Conduct (SC)',
  'TravelerCryo:a0StellarRadiance:ss': 'Stellar Swirl (SS)',
}

function resolveOptionLabel(locale, sheet, kind, optVal, condName = '') {
  if (locale === 'chs' && condName && CHS_SUPPLEMENT_OPTION_LABEL[`${sheet}:${condName}:${optVal}`]) {
    return CHS_SUPPLEMENT_OPTION_LABEL[`${sheet}:${condName}:${optVal}`]
  }
  if (locale === 'en' && condName && EN_SUPPLEMENT_OPTION_LABEL[`${sheet}:${condName}:${optVal}`]) {
    return EN_SUPPLEMENT_OPTION_LABEL[`${sheet}:${condName}:${optVal}`]
  }
  const lower = String(optVal).toLowerCase()
  if (ELEMENT_LABELS[lower]) return ELEMENT_LABELS[lower][locale]
  if (/^\d+$/.test(optVal)) return locale === 'chs' ? `${optVal} 层` : `${optVal} Stack${optVal === '1' ? '' : 's'}`

  const candidates = []
  if (kind === 'art') {
    candidates.push({ ns: `artifact_${sheet}`, key: optVal })
    candidates.push({ ns: `artifact_${sheet}`, key: `state.${optVal}` })
    candidates.push({ ns: `artifact_${sheet}`, key: `cond.${optVal}` })
  } else if (kind === 'weapon') {
    candidates.push({ ns: `weapon_${sheet}`, key: optVal })
  } else if (kind === 'char') {
    candidates.push({ ns: `char_${sheet}`, key: optVal })
  }
  candidates.push({ ns: 'sheet', key: optVal })
  candidates.push({ ns: 'sheet', key: `enemyAffected.${optVal}` })
  candidates.push({ ns: 'sheet', key: `swirlReaction.${lower}` })
  const found = resolveCandidates(locale, candidates)
  if (found) return found
  return humanizeCondName(optVal)
}

function buildPatternRefs(name) {
  const refs = []
  const swirl = /^swirl(.+)$/i.exec(name)
  if (swirl && ELEMENT_LABELS[swirl[1].toLowerCase()]) {
    refs.push({ ns: 'sheet', key: `swirlReaction.${swirl[1].toLowerCase()}` })
  }
  const react = /^react_(.+)$/.exec(name)
  if (react && ELEMENT_LABELS[react[1].toLowerCase()]) {
    refs.push({ ns: 'sheet', key: `elementalReaction.${react[1].toLowerCase()}` })
  }
  const nightsoul = /^nightsoul_(.+)$/.exec(name)
  if (nightsoul && ELEMENT_LABELS[nightsoul[1].toLowerCase()]) {
    refs.push({ ns: 'sheet', key: `elementalReaction.nightsoul.${nightsoul[1].toLowerCase()}` })
  }
  return refs
}

function main() {
  const metaPath = path.join(goRoot, 'libs', 'gi', 'formula', 'src', 'meta.ts')
  const metaConds = extractTopLevelConstObject(metaPath, 'conditionals')

  const charI18nPath = path.join(goRoot, 'libs', 'gi', 'formula-ui', 'src', 'char', 'charCondI18n.ts')
  const artI18nPath = path.join(goRoot, 'libs', 'gi', 'formula-ui', 'src', 'art', 'artCondI18n.ts')
  const wepI18nPath = path.join(goRoot, 'libs', 'gi', 'formula-ui', 'src', 'weapon', 'weaponCondI18n.ts')

  const byChar = extractTopLevelConstObject(charI18nPath, 'byChar')
  const charByName = extractTopLevelConstObject(charI18nPath, 'byName')
  const bySet = extractTopLevelConstObject(artI18nPath, 'bySet')
  const artByName = extractTopLevelConstObject(artI18nPath, 'byName')
  const byWeapon = extractTopLevelConstObject(wepI18nPath, 'byWeapon')
  const wepByName = extractTopLevelConstObject(wepI18nPath, 'byName')

  const charUiMap = parseCharUiSheets()
  const wepTeamMap = detectTeamBuffCondsInDataDir(path.join(goRoot, 'libs', 'gi', 'formula', 'src', 'data', 'weapon'))
  const artTeamMap = detectTeamBuffCondsInDataDir(path.join(goRoot, 'libs', 'gi', 'formula', 'src', 'data', 'artifact'))
  const charTeamDataMap = detectTeamBuffCondsInDataDir(path.join(goRoot, 'libs', 'gi', 'formula', 'src', 'data', 'char'))

  const gameNamesPath = path.join(repoRoot, 'packages', 'go-bridge', 'src', 'generated', 'game_names.json')
  const gameNames = JSON.parse(fs.readFileSync(gameNamesPath, 'utf-8'))
  const charKeys = new Set(Object.keys(gameNames.characters))
  for (const ck of Object.keys(gameNames.characters)) {
    const norm = ck.replace(/^(Traveler(?:Anemo|Geo|Electro|Dendro|Hydro|Pyro|Cryo))[MF]$/, '$1')
    charKeys.add(norm)
  }
  const weaponKeys = new Set(Object.keys(gameNames.weapons))
  const artKeys = new Set(Object.keys(gameNames.artifactSets))

  const catalog = {}

  for (const [sheet, condMap] of Object.entries(metaConds)) {
    if (!condMap || typeof condMap !== 'object') continue
    const kind = charKeys.has(sheet)
      ? 'char'
      : weaponKeys.has(sheet)
        ? 'weapon'
        : artKeys.has(sheet)
          ? 'art'
          : sheet === 'reso' || sheet === 'static'
            ? 'reso'
            : 'other'
    if (kind === 'other') continue

    const sheetOut = {}

    for (const [name, def] of Object.entries(condMap)) {
      if (!def || typeof def !== 'object') continue
      let section = 'skill'
      let teamBuff = false
      let affectsTeammateStats = false
      const refs = []

      if (kind === 'char') {
        const uiInfo = charUiMap[sheet]?.[name]
        const travelerShared = TRAVELER_NORMALIZED_RE.test(sheet) ? TRAVELER_SHARED_LABELS[name] : undefined
        section = travelerShared?.section ?? (TRAVELER_NORMALIZED_RE.test(sheet) && (name === 'lockedPassiveHp' || name === 'lockedPassiveHit') ? 'lockedPassive' : (uiInfo?.section ?? 'skill'))
        teamBuff = travelerShared?.section === 'questBonus' ? false : Boolean(uiInfo?.teamBuff)
        if (!teamBuff && charTeamDataMap.has(sheet)) {
          const info = charTeamDataMap.get(sheet)
          if (isCondReferencedInExprs(name, info.code, info.teamExprs)) {
            teamBuff = true
          } else if (info.teamExprs.length > 0 && isCondReferencedInExprs(name, info.code, info.ownStatExprs)) {
            const matchingStatExprs = info.ownStatExprs.filter((expr) => {
              const mStat = /^ownBuff\.(?:premod|final)\.(hp|hp_|atk|atk_|def|def_|eleMas|enerRech_|critRate_)\b/.exec(expr)
              if (!mStat) return false
              const baseStat = mStat[1].replace(/_$/, '')
              const statReadRe = new RegExp(`\\b(?:final|premod)\\.${baseStat}_?\\b`)
              if (info.teamExprs.some((t) => statReadRe.test(t))) return true
              // Trace const bindings that read final.<stat> / premod.<stat> and feed into teamExprs
              const statAliases = new Set()
              const declRe = /const\s+(\w+)\s*=([^;\n]+(?:\n\s+[^;\n]+)*)/g
              let dm
              while ((dm = declRe.exec(info.code)) !== null) {
                if (statReadRe.test(dm[2])) statAliases.add(dm[1])
              }
              return [...statAliases].some((sym) =>
                info.teamExprs.some((t) => new RegExp(`\\b${sym}\\b`).test(t))
              )
            })
            if (matchingStatExprs.length > 0 && isCondReferencedInExprs(name, info.code, matchingStatExprs)) {
              affectsTeammateStats = true
            }
          }
        }
        if (uiInfo?.explicitRef) refs.push(uiInfo.explicitRef)
        const mapped = byChar[sheet]?.[name]
        if (mapped) {
          if (mapped.ch) refs.push({ ns: `char_${sheet}`, key: mapped.ch, values: mapped.values })
          else if (mapped.chg) refs.push({ ns: `char_${sheet}_gen`, key: mapped.chg, values: mapped.values })
          else if (mapped.sheet) refs.push({ ns: 'sheet', key: mapped.sheet, values: mapped.values })
        }
        refs.push(...buildPatternRefs(name))
        refs.push({ ns: `char_${sheet}`, key: name })
        refs.push({ ns: `char_${sheet}`, key: `cond${name.charAt(0).toUpperCase()}${name.slice(1)}` })
        refs.push({ ns: `char_${sheet}`, key: `${name}Cond` })
        if (charByName[name]?.sheet) refs.push({ ns: 'sheet', key: charByName[name].sheet })
        refs.push({ ns: 'sheet', key: name })
      } else if (kind === 'art') {
        section = /\bset2\b|2p/i.test(name) ? 'set2' : 'set4'
        if (artTeamMap.has(sheet)) {
          const info = artTeamMap.get(sheet)
          const hasDynamicEleLoop =
            (/^(swirl|react_|nightsoul_)/i.test(name) && info.teamExprs.length > 0) ||
            isCondReferencedInExprs(name, info.code, info.teamExprs) ||
            (info.teamExprs.length > 0 && Object.keys(condMap).length === 1)
          if (hasDynamicEleLoop) {
            teamBuff = true
          }
          if (isCondReferencedInExprs(name, info.code, info.ownStatExprs)) {
            affectsTeammateStats = true
          }
        }
        const mapped = bySet[sheet]?.[name]
        if (mapped) {
          if (mapped.art) refs.push({ ns: `artifact_${sheet}`, key: mapped.art })
          else if (mapped.sheet) refs.push({ ns: 'sheet', key: mapped.sheet, values: mapped.values })
        }
        refs.push(...buildPatternRefs(name))
        refs.push({ ns: `artifact_${sheet}`, key: name })
        if (artByName[name]?.sheet) refs.push({ ns: 'sheet', key: artByName[name].sheet })
        refs.push({ ns: 'sheet', key: name })
      } else if (kind === 'weapon') {
        section = 'passive'
        if (wepTeamMap.has(sheet)) {
          const info = wepTeamMap.get(sheet)
          if (
            isCondReferencedInExprs(name, info.code, info.teamExprs) ||
            (info.teamExprs.length > 0 && Object.keys(condMap).length === 1)
          ) {
            teamBuff = true
          }
          if (isCondReferencedInExprs(name, info.code, info.ownStatExprs)) {
            affectsTeammateStats = true
          }
        }
        const mapped = byWeapon[sheet]?.[name]
        if (mapped) {
          if (mapped.wep) refs.push({ ns: `weapon_${sheet}`, key: mapped.wep })
          else if (mapped.sheet) refs.push({ ns: 'sheet', key: mapped.sheet, values: mapped.values })
        }
        refs.push(...buildPatternRefs(name))
        refs.push({ ns: `weapon_${sheet}`, key: name })
        if (name === 'passive') refs.push({ ns: `weapon_${sheet}_gen`, key: 'passiveName' })
        if (wepByName[name]?.sheet) refs.push({ ns: 'sheet', key: wepByName[name].sheet })
        refs.push({ ns: 'sheet', key: name })
      } else if (kind === 'reso') {
        section = 'resonance'
        teamBuff = true
      }

      // Resolve section titles & descriptions
      let secTitleChs = SECTION_DEFAULT_TITLES[section]?.chs ?? section
      let secTitleEn = SECTION_DEFAULT_TITLES[section]?.en ?? section
      let secDescChs = ''
      let secDescEn = ''

      if (kind === 'char') {
        const dmCharSheet = TRAVELER_NORMALIZED_RE.test(sheet) ? `${sheet}F` : sheet
        const genChs = readLocJson('chs', `char_${dmCharSheet}_gen`)
        const genEn = readLocJson('en', `char_${dmCharSheet}_gen`)
        const tnChs = cleanI18nText(getNested(genChs, `${section}.name`))
        const tnEn = cleanI18nText(getNested(genEn, `${section}.name`))
        if (tnChs) secTitleChs = `${SECTION_DEFAULT_TITLES[section]?.chs ?? section} · ${tnChs}`
        if (tnEn) secTitleEn = `${SECTION_DEFAULT_TITLES[section]?.en ?? section} · ${tnEn}`
        secDescChs = cleanI18nText(getNested(genChs, `${section}.description`))
        secDescEn = cleanI18nText(getNested(genEn, `${section}.description`))
      } else if (kind === 'weapon') {
        const genChs = readLocJson('chs', `weapon_${sheet}_gen`)
        const genEn = readLocJson('en', `weapon_${sheet}_gen`)
        const pnChs = cleanI18nText(getNested(genChs, 'passiveName'))
        const pnEn = cleanI18nText(getNested(genEn, 'passiveName'))
        if (pnChs) secTitleChs = pnChs
        if (pnEn) secTitleEn = pnEn
        secDescChs = cleanI18nText(getNested(genChs, 'passiveDescription.0'))
        secDescEn = cleanI18nText(getNested(genEn, 'passiveDescription.0'))
      } else if (kind === 'art') {
        const setMeta = gameNames.artifactSets[sheet]
        const effNum = section === 'set2' ? '2' : '4'
        secDescChs = setMeta?.setEffects?.chs?.[effNum] ?? setMeta?.setEffects?.chs?.['4'] ?? ''
        secDescEn = setMeta?.setEffects?.en?.[effNum] ?? setMeta?.setEffects?.en?.['4'] ?? ''
      }

      const travelerShared = TRAVELER_NORMALIZED_RE.test(sheet) ? TRAVELER_SHARED_LABELS[name] : undefined
      let labelChs = travelerShared?.chs || CHS_SUPPLEMENT_CHAR_COND[`${sheet}:${name}`] || resolveCandidates('chs', refs)
      let labelEn = travelerShared?.en || resolveCandidates('en', refs)

      // Smart fallbacks if a conditional had no direct overlay key
      if (!labelChs) {
        if (kind === 'weapon' && secTitleChs) labelChs = `${secTitleChs}（触发效果）`
        else if (kind === 'art') labelChs = section === 'set2' ? '2 件套效果生效' : '4 件套效果生效'
        else if (kind === 'char' && secTitleChs) labelChs = `${secTitleChs} 效果生效`
        else labelChs = humanizeCondName(name)
      }
      if (!labelEn) {
        if (kind === 'weapon' && secTitleEn) labelEn = `${secTitleEn} Active`
        else if (kind === 'art') labelEn = section === 'set2' ? '2-Piece Effect Active' : '4-Piece Effect Active'
        else if (kind === 'char' && secTitleEn) labelEn = `${secTitleEn} Active`
        else labelEn = humanizeCondName(name)
      }

      // Resolve list option labels
      let optionLabels
      if (def.type === 'list' && Array.isArray(def.list)) {
        optionLabels = {}
        for (const opt of def.list) {
          optionLabels[opt] = {
            chs: resolveOptionLabel('chs', sheet, kind, opt, name),
            en: resolveOptionLabel('en', sheet, kind, opt, name),
          }
        }
      }

      // Derive official Genshin ascension / constellation unlock requirements (matches GO charTemplates.tsx)
      let minAscension
      let minConstellation
      if (kind === 'char') {
        if (section === 'passive1') minAscension = 1
        else if (section === 'passive2') minAscension = 4
        else {
          const cMatch = /^constellation([1-6])$/.exec(section)
          if (cMatch) minConstellation = Number(cMatch[1])
        }
        const charCode = charTeamDataMap.get(sheet)?.code ?? ''
        if (minConstellation === undefined) {
          const nmC = /^c([1-6])(?:[A-Z_]|$)/.exec(name)
          if (nmC && new RegExp(`cmpGE\\(\\s*constellation\\s*,\\s*${nmC[1]}\\b`).test(charCode)) {
            minConstellation = Number(nmC[1])
          }
        }
        if (minAscension === undefined) {
          if (/^a1(?:[A-Z_]|$)/.test(name) && /cmpGE\(\s*ascension\s*,\s*1\b/.test(charCode)) {
            minAscension = 1
          } else if (/^a4(?:[A-Z_]|$)/.test(name) && /cmpGE\(\s*ascension\s*,\s*4\b/.test(charCode)) {
            minAscension = 4
          } else if (/^swirl/.test(name) && /cmpGE\(\s*ascension\s*,\s*1\b/.test(charCode)) {
            minAscension = 1
          }
        }
      }

      sheetOut[name] = {
        sheet,
        name,
        kind,
        type: def.type,
        ...(def.min !== undefined ? { min: def.min } : {}),
        ...(def.max !== undefined ? { max: def.max } : {}),
        ...(def.int_only !== undefined ? { intOnly: def.int_only } : {}),
        ...(Array.isArray(def.list) ? { list: def.list } : {}),
        ...(optionLabels ? { optionLabels } : {}),
        section,
        teamBuff,
        ...(affectsTeammateStats ? { affectsTeammateStats: true } : {}),
        ...(minAscension !== undefined ? { minAscension } : {}),
        ...(minConstellation !== undefined ? { minConstellation } : {}),
        label: { chs: labelChs, en: labelEn },
        sectionTitle: { chs: secTitleChs, en: secTitleEn },
        ...(secDescChs || secDescEn ? { desc: { chs: secDescChs, en: secDescEn } } : {}),
      }
    }

    // Append the 7 element resonance conditionals (from Pando sheet 'Traveler') onto every Traveler element sheet
    if (kind === 'char' && TRAVELER_NORMALIZED_RE.test(sheet)) {
      const dmCharSheet = `${sheet}F`
      const genChs = readLocJson('chs', `char_${dmCharSheet}_gen`)
      const genEn = readLocJson('en', `char_${dmCharSheet}_gen`)
      const lpChs = cleanI18nText(getNested(genChs, 'lockedPassive.name'))
      const lpEn = cleanI18nText(getNested(genEn, 'lockedPassive.name'))
      const secTitle = {
        chs: lpChs ? `${SECTION_DEFAULT_TITLES.lockedPassive.chs} · ${lpChs}` : SECTION_DEFAULT_TITLES.lockedPassive.chs,
        en: lpEn ? `${SECTION_DEFAULT_TITLES.lockedPassive.en} · ${lpEn}` : SECTION_DEFAULT_TITLES.lockedPassive.en,
      }
      const resDesc = {
        chs: '需开启「完成魔神任务《真月》后天赋强化」生效：每与一种元素共鸣便获得对应永久属性加成。',
        en: 'Requires "After completing Archon Quest \'True Moon\'" enabled: grants permanent bonus stats for each resonated element.',
      }
      for (const r of TRAVELER_RESONANCE_CONDS) {
        sheetOut[r.name] = {
          sheet,
          name: r.name,
          kind: 'char',
          type: 'bool',
          section: 'lockedPassive',
          teamBuff: false,
          label: { chs: r.chs, en: r.en },
          sectionTitle: secTitle,
          desc: resDesc,
        }
      }
    }

    if (Object.keys(sheetOut).length > 0) {
      catalog[sheet] = sheetOut
    }
  }

  // Ensure curated Resonance / Combat conditionals on 'static' and 'reso' have crisp official labels
  catalog.static = {
    ...(catalog.static ?? {}),
    enemyFrozen: {
      sheet: 'static',
      name: 'enemyFrozen',
      kind: 'reso',
      type: 'bool',
      section: 'resonance',
      teamBuff: true,
      label: { chs: '敌人处于冰元素附着或冻结状态', en: 'Enemy affected by Cryo or Frozen' },
      sectionTitle: { chs: '双冰共鸣 · 粉碎之冰', en: 'Shattering Ice (Cryo Resonance)' },
      desc: {
        chs: '攻击冰元素附着或冻结状态下的敌人时，暴击率提高 15%。',
        en: 'Increases CRIT Rate against enemies that are Frozen or affected by Cryo by 15%.',
      },
    },
    hasShield: {
      sheet: 'static',
      name: 'hasShield',
      kind: 'reso',
      type: 'bool',
      section: 'resonance',
      teamBuff: true,
      label: { chs: '角色处于护盾庇护下', en: 'Character protected by a shield' },
      sectionTitle: { chs: '双岩共鸣 · 坚定之岩', en: 'Enduring Rock (Geo Resonance)' },
      desc: {
        chs: '角色处于护盾庇护下时，造成的伤害提升 15%（含护盾强效与岩抗降低）。',
        en: 'While protected by a shield, increases DMG dealt by 15% (plus Geo RES shred).',
      },
    },
  }
  catalog.reso = {
    ...(catalog.reso ?? {}),
    nearbyDendro1: {
      sheet: 'reso',
      name: 'nearbyDendro1',
      kind: 'reso',
      type: 'bool',
      section: 'resonance',
      teamBuff: true,
      label: { chs: '触发燃烧 / 原激化 / 绽放反应后（+30 精通）', en: 'After Burning / Quicken / Bloom (+30 EM)' },
      sectionTitle: { chs: '双草共鸣 · 蔓生之草（一阶）', en: 'Sprawling Greenery (Stage 1)' },
      desc: {
        chs: '触发燃烧、原激化、绽放反应后，队伍中附近的所有角色元素精通提升 30 点，持续 6 秒。',
        en: 'After triggering Burning, Quicken, or Bloom, all nearby party members gain 30 Elemental Mastery for 6s.',
      },
    },
    nearbyDendro2: {
      sheet: 'reso',
      name: 'nearbyDendro2',
      kind: 'reso',
      type: 'bool',
      section: 'resonance',
      teamBuff: true,
      label: { chs: '触发超激化 / 蔓激化 / 超绽放 / 烈绽放后（+20 精通）', en: 'After Aggravate / Spread / Hyperbloom / Burgeon (+20 EM)' },
      sectionTitle: { chs: '双草共鸣 · 蔓生之草（二阶）', en: 'Sprawling Greenery (Stage 2)' },
      desc: {
        chs: '触发超激化、蔓激化、超绽放、烈绽放反应后，队伍中附近的所有角色元素精通再提升 20 点，持续 6 秒。',
        en: 'After triggering Aggravate, Spread, Hyperbloom, or Burgeon, all nearby party members gain an additional 20 Elemental Mastery for 6s.',
      },
    },
  }
  catalog.moonsign = {
    moonsignAfterSkillBurst: {
      sheet: 'moonsign',
      name: 'moonsignAfterSkillBurst',
      kind: 'reso',
      type: 'bool',
      section: 'passive',
      teamBuff: true,
      label: {
        chs: '施放战技/爆发后触发「月兆·满辉」非月兆增益（最高 +36% 月曜伤害）',
        en: 'After Skill/Burst: Moonsign Ascendant non-Moonsign Lunar DMG Bonus (up to +36%)',
      },
      sectionTitle: {
        chs: '月兆·满辉 · 非月兆队友增益',
        en: 'Moonsign: Ascendant Gleam (Non-Moonsign Bonus)',
      },
      desc: {
        chs: '队伍中存在至少 2 名月兆角色（满辉）时，非月兆角色施放元素战技或元素爆发后，基于自身属性为全队提供至多 36% 月曜反应伤害提升（火/雷/冰按攻击每100点+0.9%，水按生命每1000点+0.6%，岩按防御每100点+1.0%，风/草按精通每100点+2.25%，队内不叠加）。',
        en: 'When the party has 2+ Moonsign characters (Ascendant Gleam), after a non-Moonsign character casts Skill/Burst, grants up to +36% Lunar reaction DMG bonus based on their stats (non-stacking).',
      },
    },
  }

  const outPath = path.join(repoRoot, 'packages', 'go-bridge', 'src', 'generated', 'cond_catalog.json')
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  fs.writeFileSync(outPath, JSON.stringify(catalog), 'utf-8')

  // Export cleaned official skill/constellation/weapon/artifact descriptions for C1 inline tooltips
  const stripRichTags = (raw) => {
    const text = flattenTextValue(raw)
    if (!text) return ''
    return text
      .replace(/\{LINK#[^}]*\}/g, '')
      .replace(/\{\/LINK\}/g, '')
      .replace(/<color=[^>]*>/gi, '')
      .replace(/<\/color>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/?[a-zA-Z0-9_-]+(?:\s+[^>]*)?>/g, '')
      .replace(/\s+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
      .slice(0, 420)
  }

  const readDmJson = (locale, fileName) => {
    const p = path.join(dmLocRoot, locale, fileName)
    if (!fs.existsSync(p)) return null
    try {
      return JSON.parse(fs.readFileSync(p, 'utf-8'))
    } catch {
      return null
    }
  }

  const descriptions = {}
  const sheetKinds = new Map()
  for (const [sheet, sheetMap] of Object.entries(catalog)) {
    const firstDef = Object.values(sheetMap)[0]
    if (firstDef) sheetKinds.set(sheet, firstDef.kind)
  }

  for (const [sheet, kind] of sheetKinds.entries()) {
    if (kind === 'char') {
      const dmCharSheet = TRAVELER_NORMALIZED_RE.test(sheet) ? `${sheet}F` : sheet
      const chsDm = readDmJson('chs', `char_${dmCharSheet}_gen.json`)
      const enDm = readDmJson('en', `char_${dmCharSheet}_gen.json`)
      if (!chsDm && !enDm) continue
      const secMap = {}
      const sections = [
        ['auto', 'auto'],
        ['skill', 'skill'],
        ['burst', 'burst'],
        ['passive1', 'passive1'],
        ['passive2', 'passive2'],
        ['passive3', 'passive3'],
        ['lockedPassive', 'lockedPassive'],
        ['c1', 'constellation1'],
        ['c2', 'constellation2'],
        ['c3', 'constellation3'],
        ['c4', 'constellation4'],
        ['c5', 'constellation5'],
        ['c6', 'constellation6'],
      ]
      for (const [canonKey, dmKey] of sections) {
        const chsRaw = dmKey === 'auto' ? chsDm?.[dmKey]?.fields : chsDm?.[dmKey]?.description
        const enRaw = dmKey === 'auto' ? enDm?.[dmKey]?.fields : enDm?.[dmKey]?.description
        const chsTxt = stripRichTags(chsRaw)
        const enTxt = stripRichTags(enRaw)
        if (chsTxt || enTxt) {
          const chsTitle = chsDm?.[dmKey]?.name ? `【${chsDm[dmKey].name}】\n` : ''
          const enTitle = enDm?.[dmKey]?.name ? `[${enDm[dmKey].name}]\n` : ''
          secMap[canonKey] = {
            chs: (chsTitle + chsTxt).trim().slice(0, 440),
            en: (enTitle + enTxt).trim().slice(0, 440),
          }
        }
      }
      if (Object.keys(secMap).length > 0) descriptions[sheet] = secMap
    } else if (kind === 'weapon') {
      const chsDm = readDmJson('chs', `weapon_${sheet}_gen.json`)
      const enDm = readDmJson('en', `weapon_${sheet}_gen.json`)
      if (!chsDm && !enDm) continue
      const chsTxt = stripRichTags(chsDm?.passiveDescription?.['0'])
      const enTxt = stripRichTags(enDm?.passiveDescription?.['0'])
      if (chsTxt || enTxt) {
        const chsTitle = chsDm?.passiveName ? `【${chsDm.passiveName} (精1)】\n` : ''
        const enTitle = enDm?.passiveName ? `[${enDm.passiveName} (R1)]\n` : ''
        descriptions[sheet] = {
          passive: {
            chs: (chsTitle + chsTxt).trim().slice(0, 440),
            en: (enTitle + enTxt).trim().slice(0, 440),
          },
        }
      }
    } else if (kind === 'art') {
      const chsDm = readDmJson('chs', `artifact_${sheet}_gen.json`)
      const enDm = readDmJson('en', `artifact_${sheet}_gen.json`)
      if (!chsDm && !enDm) continue
      const chs2 = stripRichTags(chsDm?.setEffects?.['2'])
      const chs4 = stripRichTags(chsDm?.setEffects?.['4'])
      const en2 = stripRichTags(enDm?.setEffects?.['2'])
      const en4 = stripRichTags(enDm?.setEffects?.['4'])
      const secMap = {}
      if (chs2 || en2) secMap.set2 = { chs: chs2 ? `2件套：${chs2}` : '', en: en2 ? `2pc: ${en2}` : '' }
      if (chs4 || en4) secMap.set4 = { chs: chs4 ? `4件套：${chs4}` : '', en: en4 ? `4pc: ${en4}` : '' }
      const chsAll = [chs2 ? `2件套：${chs2}` : '', chs4 ? `4件套：${chs4}` : ''].filter(Boolean).join('\n')
      const enAll = [en2 ? `2pc: ${en2}` : '', en4 ? `4pc: ${en4}` : ''].filter(Boolean).join('\n')
      if (chsAll || enAll) secMap.all = { chs: chsAll.slice(0, 440), en: enAll.slice(0, 440) }
      if (Object.keys(secMap).length > 0) descriptions[sheet] = secMap
    }
  }

  const descOutPath = path.join(repoRoot, 'packages', 'go-bridge', 'src', 'generated', 'sheet_descriptions.json')
  fs.writeFileSync(descOutPath, JSON.stringify(descriptions), 'utf-8')
  console.log(`Exported sheet descriptions: ${Object.keys(descriptions).length} sheets -> ${descOutPath}`)

  let totalConds = 0
  let totalTeamBuffs = 0
  for (const sheetMap of Object.values(catalog)) {
    for (const c of Object.values(sheetMap)) {
      totalConds++
      if (c.teamBuff) totalTeamBuffs++
    }
  }
  console.log(
    `Exported conditional catalog: ${Object.keys(catalog).length} sheets, ${totalConds} conditionals (${totalTeamBuffs} teamBuffs).`
  )
  console.log(`  -> ${outPath}`)
}

main()
