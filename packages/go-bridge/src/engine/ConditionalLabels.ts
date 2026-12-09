import {clarifyWeaponConditional} from './WeaponConditionalLabels'
import type { LocalizedConditionalDef } from './CondCatalog'
import { MAGIC_QUALIFICATION_CONDITIONS, REVELATION_QUALIFICATION_CONDITIONS } from './CharacterMechanics'
const DURIN:Record<string,[string,string]>={
  lockHomework:['完成魔女课业（参与双魔导统计）',"Witch qualification (counts toward Hexerei)"],
  a1WhiteAnemo:['白化形态：火扩散条件有效','White form: Pyro Swirl condition'],
  a1WhiteGeo:['白化形态：火结晶条件有效','White form: Pyro Crystallize condition'],
  a1WhiteElectro:['白化形态：超载条件有效','White form: Overloaded condition'],
  a1WhiteDendro:['白化形态：燃烧条件有效','White form: Burning condition'],
  c2Hydro:['二命：蒸发触发后的水元素条件','C2: Hydro condition after Vaporize'],
  c2Cryo:['二命：融化触发后的冰元素条件','C2: Cryo condition after Melt'],
  c2AfterBurst:['二命：爆发后反应增伤仍有效','C2: Post-Burst reaction bonus active'],
  a4Stack:['二天赋：爆发强化效果有效','A4: Burst enhancement active'],
  c1Stacks:['一命：爆发后的附加伤害仍有效','C1: Post-Burst additive damage still active'],
  c6LightBurstHit:['六命：白化爆发命中后的效果','C6: Effect after White-form Burst hit'],
}
const COMMON:Record<string,string>={
  afterBurst:'施放元素爆发后',afterSkillBurst:'施放战技或爆发后',inField:'处于效果范围内',offField:'处于后台',
  skill:'元素战技状态有效',burst:'元素爆发状态有效',inBurst:'处于元素爆发状态',
  lockAfterBurst:'施放元素爆发后',lockAfterSkill:'施放元素战技后',skillHit:'元素战技已命中',
  c1AfterSkillOrBurst:'一命：施放战技或爆发后',c6AfterBurst:'六命：施放爆发后',
  a0StellarRadianceSc:'星辉：星超导状态有效',a0StellarRadiance:'星辉状态有效',skillPrecision:'战技精准效果有效',
  c2Hit:'二命：命中条件有效',c4Marked:'四命：目标已被标记',
  a1NsFreezeMelt:'一天赋：夜魂期间冻结或融化已触发',c1BladeConsume:'一命：星刃已消耗',c2ShieldEleMas:'二命：护盾精通效果有效',c6NsConsumed:'六命：夜魂消耗效果有效',
  a1Judication:'一天赋：裁定效果有效',c1Together:'一命：协同效果有效',c2NormHitStacks:'二命：普攻命中层数',c2TeamHit:'二命：队伍命中次数',
  lockRevelation:'启示强化状态已开启',lockStellarRadianceSc:'星辉：星超导状态有效',lockStellarRadiance:'星辉状态有效',
  a4SkillBurstHit:'二天赋：战技或爆发已命中',c1AfterSkillBurst:'一命：施放战技或爆发后',c2Stacks:'二命：有效层数',
  a4AfterShatter:'二天赋：碎冰已触发',c4C6Stacks:'四／六命：有效层数',stalk:'潜猎状态有效',
  a4HpState:'二天赋：生命状态条件',c2Overheal:'二命：溢出治疗已触发',
  afterSkill:'施放元素战技后',a1Precise:'一天赋：精准效果有效',burstNs:'爆发夜魂效果有效',c6Extreme:'六命：极限效果有效',
  a1AfterSkillBurst:'一天赋：施放战技或爆发后',burstSong:'爆发效果有效',c4BurstActive:'四命：爆发效果仍在',
  a4Heal:'二天赋：治疗已触发',c6FlaskFull:'六命：容器已蓄满',a1NightsoulBurst:'一天赋：夜魂迸发已触发',c4Opponents:'四命：附近敌人数',
  burstInArea:'位于爆发领域内',c1OppHp:'一命：敌人生命条件成立',c4AfterBurst:'四命：施放爆发后',
  a4Stacks:'二天赋：有效层数',c1AfterSkill:'一命：施放战技后',c2FirstHit:'二命：首次命中效果有效',
  a1AfterSkill:'一天赋：施放战技后',burstPaleHymn:'爆发颂歌效果有效',skillAfterHit:'战技命中后',
  a1Lumi:'一天赋：露米效果有效',c1LumiStacks:'一命：露米有效层数',c1TeamStacks:'一命：队伍有效层数',c2Moondrift:'二命：月兆效果有效',c4Moondrift:'四命：月兆效果有效',
  a0HighSpirits:'斗志状态有效',a4MasterCryo:'二天赋：冰元素强化有效',c2Blade:'二命：刃击效果有效',c6BurstMaster:'六命：爆发强化有效',
  a1DrainHp:'一天赋：生命消耗条件成立',a4AffectedByPyro:'二天赋：敌人处于火附着',c4Hit:'四命：攻击已命中',
  a1NsBurst:'一天赋：夜魂迸发已触发',a4TimeSinceBurst:'二天赋：爆发后经过时间',burstSpirit:'爆发消耗的战意',c1GainSpirit:'一命：战意获取效果有效',c2FlameForm:'二命：驰轮车形态效果',c2RingForm:'二命：焚曜之环形态效果',
  a1GuidanceActive:'一天赋：引导效果有效',a4NicoleGuidance:'二天赋：引导效果有效',c4Pathfinder:'四命：引路效果有效',skillGraceActive:'战技恩典效果有效',
  a1TeamSplendor:'一天赋：队伍光辉效果有效',c2NearOpponent:'二命：附近存在敌人',
  c1AfterSkillHit:'一命：战技命中后',c2BurstHitStack:'二命：爆发命中层数',c2Supersense:'二命：超感效果有效',c6Stacks:'六命：有效层数',
  a4Rally:'二天赋：集结效果有效',c2Stack:'二命：有效层数',c6RallyReaction:'六命：集结反应已触发',lockRallyReaction:'集结反应效果有效',
  c1Decoding:'一命：解码效果有效',a4Sandshade:'二天赋：砂影效果有效',c4Strike:'四命：攻击触发效果有效',
  a1BedRest:'一天赋：静养效果有效',a1Conva:'一天赋：康复效果有效',a4TeamBond:'二天赋：队伍生命之契条件成立',c2AfterHit:'二命：命中后效果有效',
  a4DeathStacks:'二天赋：有效层数',burstSerpentOver:'爆发蛇影强化有效',burstVoidAbsorb:'爆发吸收虚境效果有效',c2AfterBurst:'二命：爆发后效果有效',
  c4:'四命效果已触发',a4NsBurst:'二天赋：夜魂迸发已触发',c4Swirlcryo:'四命：冰扩散已触发',c4Swirlelectro:'四命：雷扩散已触发',c4Swirlhydro:'四命：水扩散已触发',c4Swirlpyro:'四命：火扩散已触发',
  a1Stacks:'一天赋：有效层数',a4HasStacks:'二天赋：竹星尚有仙力层数（下落坠地附伤）',c2AfterSkill:'二命：施放战技后',c6SkyladderUses:'六命：步天梯使用次数',
  a1BurstStack:'一天赋：爆发有效层数',a4SkillStack:'二天赋：战技有效层数',c4BelowHP:'四命：低生命条件成立',
  a4Phec:'二天赋：火水雷冰条件成立',c1Awaiting:'一命：待发效果有效',skillDream:'战技梦浮效果有效',
  a1Moonfall:'一天赋：月落效果有效',c1FirstStride:'一命：首次踏步效果有效',c2ShiftMode:'二命：转换状态有效',c4Splendor:'四命：光辉效果有效',c6Point:'六命：点数条件成立',
}
const GANYU:Record<string,string>={A1:'霜华矢发射后，后续重击暴击提升',A4:'处于降众天华领域内',C1:'霜华矢或霜华绽发已命中',C4:'降众天华领域内的受伤加成档位'}
const ARTIFACT_LABELS:Record<string,Record<string,[string,string]>>={
  ObsidianCodex:{'2NightsoulBlessing':['当前处于夜魂加持，且在场上','Currently on-field in Nightsoul Blessing'],'4NightsoulConsume':['已在场消耗夜魂，6秒暴击效果仍有效','Consumed Nightsoul on-field; 6s CR bonus still active']},
  NightOfTheSkysUnveiling:{'4GleamingMoon':['装备者在场，队伍已触发月曜反应，4秒效果仍有效','Wearer on-field; party triggered a Lunar reaction; 4s effect still active']},
  GoldenTroupe:{set4:['后台额外增伤有效（后台／上场未满2秒）','Extra off-field bonus active (off-field / within 2s on-field)']},
  AubadeOfMorningstarAndMoon:{set4:['后台增伤有效（后台／上场未满3秒）','Off-field bonus active (off-field / within 3s on-field)']},
  MarechausseeHunter:{set4:['生命变化有效层数（0–3层）','Active HP-change stacks (0–3)']},
  CelestialGift:{set4:['战技触发后20秒效果仍有效（魔导档位自动计算）','Skill-triggered 20s effect active (magic tier calculated automatically)']},
  ADayCarvedFromRisingWinds:{set4:['命中后6秒效果仍有效（课业暴击自动判断）','Hit-triggered 6s effect active (qualified CR calculated automatically)']},
}
export function clarifyConditionalDef(def:LocalizedConditionalDef):LocalizedConditionalDef {
  if(def.kind==='weapon')return clarifyWeaponConditional(def)
  if(def.sheet==='Skirk'&&def.name==='burstVoidAbsorb'){
    const list=(def.list??[]).map(v=>v==='0'?'zero':v)
    return {...def,label:{chs:'凋尽：爆发吸收的虚境裂隙枚数',en:'Desolation: Void Rifts absorbed by Burst'},list,optionLabels:Object.fromEntries(list.map(v=>[v,{chs:`${v==='zero'?'0':v} 枚`,en:`${v==='zero'?'0':v} rifts`}]))}
  }
  if(def.sheet==='Mona'&&def.name==='ProphecyOfSubmersion')return {...def,label:{chs:'命中星异敌人后，8秒反应增益仍有效',en:'Reaction bonuses active (8s after hitting an Omen target)'}}
  if(def.sheet==='Faruzan'){
    const labels:Record<string,[string,string]>={
      burstBenefit:['祈风之赐有效（爆发风伤增益）','Prayerful Wind active (Burst Anemo bonus)'],
      burstHit:['诡风之祸有效（敌人风抗降低）','Perfidious Wind active (enemy Anemo RES reduced)'],
      a4Active:['七窟遗智附加伤害有效','Lost Wisdom of the Seven Caverns bonus active'],
      c6Crit:['六命：祈风之赐的风伤暴伤有效','C6: Prayerful Wind Anemo CRIT DMG active'],
    }
    const label=labels[def.name];if(label)return {...def,label:{chs:label[0],en:label[1]}}
  }
  if(def.sheet==='Mavuika'&&def.name==='a4TimeSinceBurst'){
    // Numeric 0 remains the off sentinel used by saved settings and UI controls.
    // The first native list option is a valid elapsed time, not an off state.
    const list=(def.list??[]).map(v=>v==='0'?'zero':v)
    return {...def,list,optionLabels:Object.fromEntries(list.map(v=>[v,{chs:`${v==='zero'?'0':v} 秒`,en:`${v==='zero'?'0':v} s`}]))}
  }
  let chs:string|undefined,en:string|undefined,section=def.section,desc=def.desc
  if(def.sheet==='RaidenShogun'&&def.name==='InBurst'){
    chs='处于「梦想一心」状态（普攻/重击/下落视为爆发伤害）'
    en='In Musou Isshin (NA/CA/Plunge count as Burst DMG)'
    desc={
      chs:'开启后：梦想一心期间的普攻、重击、下落攻击按元素爆发伤害结算（含二命无视防御），不吃闲云等「下落攻击」基础区加成；战技协同攻击仍为战技伤害，不受二命无视防御。请改用模拟目标里的「梦想一心·…」条目，勿选普通普攻/下落条目。',
      en:'While on: Musou Isshin NA/CA/Plunge are Elemental Burst DMG (including C2 DEF ignore) and do not receive plunge-base buffs such as Xianyun A4. Skill coordinated attacks remain Skill DMG and do not gain C2. Use the Musou Isshin listings as targets, not the normal NA/Plunge rows.',
    }
  }
  else if(ARTIFACT_LABELS[def.sheet]?.[def.name]){[chs,en]=ARTIFACT_LABELS[def.sheet]![def.name]!}
  else if(def.sheet==='Durin'&&DURIN[def.name]){
    [chs,en]=DURIN[def.name]!
    if(def.name==='lockHomework'){section='passive3';desc={chs:'开启后计入个人魔导资格；队伍至少两名角色开启对应资格时，自动满足双魔导。实际技能触发条件另行设置。',en:'Enables personal magic qualification. Two qualified members activate Hexerei; combat triggers are separate.'}}
    else if(def.name.startsWith('a1White'))section='passive1'
    else if(def.name==='c2Cryo'||def.name==='c2Hydro')section='constellation2'
  }else if(def.label.chs.endsWith('效果生效')){
    chs=def.sheet==='Ganyu'?GANYU[def.name]:COMMON[def.name]
    if(MAGIC_QUALIFICATION_CONDITIONS[def.sheet]===def.name)chs=def.name==='lockHomework'?'完成魔女课业（参与双魔导统计）':'启示强化已开启（参与双魔导统计）'
  }
  if(MAGIC_QUALIFICATION_CONDITIONS[def.sheet]===def.name){
    section='passive3'
    desc={chs:'此开关沿用该角色公式的魔导资格标记。至少两名不同角色开启各自对应资格后，自动满足双魔导；技能触发、反应与层数仍需另行设置。',en:'Uses this character formula’s magic qualification flag. Two different qualified members activate Hexerei; combat triggers and stacks remain manual.'}
  }
  if(REVELATION_QUALIFICATION_CONDITIONS[def.sheet]===def.name){
    chs='启示强化状态已开启';en='Revelation enhancement active';section='passive3'
    desc={chs:'启用该角色的启示强化效果。此资格不参与魔导统计，不触发双魔导；反应与技能条件仍按下方设置。',en:'Enables this character’s Revelation enhancement. It does not count toward Hexerei; reaction and skill conditions remain separate.'}
  }
  if(!chs)return {...def,section,desc}
  return {...def,section,desc,label:{chs,en:en??def.label.en.replace(/ Active$/,'')}}
}
