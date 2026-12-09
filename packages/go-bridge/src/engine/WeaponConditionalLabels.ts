import type {LocalizedConditionalDef} from './CondCatalog'

const COMMON:Record<string,string>={
  afterBurst:'施放元素爆发后',afterSkill:'施放元素战技后',afterSkillBurst:'施放元素战技或爆发后',
  afterDmg:'受到伤害后',afterHeal:'受到治疗后',afterSprint:'冲刺后',afterPlunging:'下落攻击命中后',
  hpChanges:'生命值提升或降低的有效层数',skillHit:'元素战技命中后',chargedHit:'重击命中后',
  react:'触发武器要求的元素反应后',stellar:'触发星烁反应后的效果有效',lockStellarRadianceSc:'星辉／星超导条件有效',
  WithShield:'当前处于护盾庇护下',noShield:'当前未处于护盾庇护下',noEnergy:'元素能量为 0',
  afterLunarBloom:'触发月绽放后的效果有效',afterLc:'触发月感电后的效果有效',afterOtherSkill:'队伍中其他角色施放战技后',
  afterShield:'护盾生成后',afterSkillStacks:'战技命中的有效层数',
  WatatsumiWavewalker:'全队元素能量上限总和',bondStacks:'生命之契提升的有效层数',
  BaneOfFireAndThunder:'敌人处于火或雷元素附着下',BaneOfFlameAndWater:'敌人处于火或水元素附着下',
  BaneOfStormAndTide:'敌人处于水或雷元素附着下',BaneOfWaterAndIce:'敌人处于水或冰元素附着下',
  affectedPyro:'自身被施加火元素附着后',affectedOther:'自身被施加水／冰／雷／草元素附着后',
  marksConsumed:'施放战技或爆发时消耗的标记数量',symbolsConsumed:'施放战技或爆发时消耗的符记数量',
  selfHpChange:'装备者生命值变化的有效层数（战技增伤）',teamHpChange:'其他队员生命值变化的有效层数（生命上限）',
  hitPassive:'战技后普攻命中的增伤层数',timePassive:'施放战技后经过时间的增伤层数',
  burstStacks:'元素爆发命中的暴击率层数',skillStacks:'元素战技命中的暴击率层数',
  DodoventureCharged:'普通攻击命中后（重击增伤）',DodoventureNormal:'重击命中后（攻击力提升）',
  solarShineNormal:'普攻命中后（战技／爆发增伤）',solarShineSkillBurst:'战技或爆发命中后（普攻增伤）',
  EvernightDuetNormal:'战技命中后（普通攻击增伤）',EvernightDuetSkill:'普攻命中后（战技增伤）',
  Focus:'攻击造成伤害后的暴击率层数（暴击后清空）',
  GoldenMajesty:'命中后的有效层数',RecklessCinnabar:'生命值低于 50%（额外攻击力转化）',
  SkyPiercingMight:'生命值高于 90%（暴击率提升）',
  BoundlessBlessing:'在场战斗的元素增伤层数（每 4 秒一层）',
  InfusionArrow:'普攻或重击命中的攻击力／攻速层数',InfusionStinger:'造成元素伤害后的增伤层数',
  InfusionScroll:'触发元素反应后的元素增伤层数',
  Unbending:'生命值低于武器阈值（重击增伤）',
  Wavesplitter:'在场累积的有效层数（受到伤害会减少）',
  TimelessDream:'施放元素爆发后（额外充能）',
  MistsplittersEmblem:'雾切之巴印有效层数（元素普攻／爆发／能量未满）',
  RuleByThunder:'飞雷之巴印有效层数（普攻／战技／能量未满）',
  KaguraDance:'施放元素战技后的神乐舞层数',
  HonedFlow:'施放战技时消耗的波穗层数（队友战技提供）',
  MillennialMovement:'消耗 2 枚抗争之印后的全队效果有效',
  ThePartingRefrain:'消耗 4 枚追思之符后的全队效果有效',
  RebelsBannerHymn:'消耗 4 枚低语之符后的全队效果有效',
  Unreturning:'重击命中弱点后',Determination:'施放元素爆发后的攻速／移速效果有效',
  Slingshot:'普攻／重击的命中用时（0.3 秒内增伤，超时减伤）',
  WolfishTracker:'命中生命值低于 30% 的敌人后（全队攻击提升）',
  Heritage:'从装备者切换到当前受益角色后（讨龙攻击提升）',
  GuerillaTactics:'击败敌人后（攻击力／移速提升）',
  WindblumeWish:'施放元素战技后（攻击力提升）',
  SpotlessHeart:'战技附加伤害效果可用',
  FullDraw:'元素能量已满（普攻／重击加成提高）',
  Rapids:'触发蒸发／感电／冻结或水扩散后',
  Overloaded:'触发武器要求的雷相关反应后',
  ItinerantHero:'未受到伤害或受伤后的失效时间已结束',
  EverChanging:'普攻命中后的冲刺减耗／冲刺后的攻击提升',
  energyStacks:'元素能量降低的有效层数',
  natlanOrNonEle:'符合纳塔角色或不同元素条件的队员数量',
  blessingStacks:'生命之契／生命变化／治疗提供的祝福层数',
  seals:'拾取结晶晶片后的契印层数（战技命中后清除）',
  odeStacks:'普攻命中的「荣花之歌」层数',odeMaxed:'已达到 2 层，且全队元素增伤仍有效',
  melusines:'已帮助的美露莘比例',
}
const EXACT:Record<string,Record<string,string>>={
  BeyondTheChrysalis:{devotion:'施放战技或爆发后，当前为「忠忱之风」（暴击伤害）',defiance:'施放战技或爆发后，当前为「叛弃之风」（星扩散增伤）'},
  ForgedByTheGoldenMelody:{movement:'当前演奏的「谐律乐章」类型（每 10 秒轮换）',contra:'触发星烁反应后，仍生效的「谐律乐章·复调」类型'},
  GoldenFrostboundOath:{skillOrLc:'战技或月结晶命中后，「报恩」效果仍有效（6 秒）',moondrift:'「报恩」期间附近存在月笼（其他队员增伤）'},
  HymnOfTheMaelstrom:{stacks:'进行治疗后，「告真的蜜酿」有效层数（10 秒）',frozenSwirl:'附近队员触发冻结或星扩散后，额外强化仍有效（5 秒）'},
  FangOfTheMountainKing:{stacks:'战技命中／队友燃烧或烈绽放提供的「悬木祝赐」层数'},
  FruitOfFulfillment:{stacks:'触发元素反应获得的「盈缺」层数（精通提升、攻击降低）'},
  GestOfTheMightyWolf:{stacks:'普攻命中／施放战技／开始重击获得的「四风诗系」层数'},
  LumidouceElegy:{stacks:'触发燃烧或对燃烧敌人造成草伤后的增伤层数'},
  MoonweaversDawn:{energy:'装备者元素能量上限档位（≤40／≤60／其他）'},
  PrimordialJadeWingedSpear:{stack:'命中敌人后的「鹰之枪」有效层数'},
  PrototypeRancour:{stack:'普攻或重击命中后的攻击／防御层数'},
  PrototypeStarglitter:{stack:'施放战技后的普攻／重击增伤层数'},
  SkyriderGreatsword:{stack:'普攻或重击命中后的攻击力层数'},
  StaffOfTheScarletSands:{stacks:'战技命中后的精通转攻击层数'},
  Whiteblind:{stack:'普攻或重击命中后的攻击／防御层数'},
  QuantumCatalyst:{stacks:'测试武器：精通层数（原始数据未提供实战触发条件）'},
  SurfsUp:{stacks:'「炽夏」剩余层数（战技获得，普攻命中减少，蒸发增加）'},
  SunnyMorningSleepIn:{swirl:'触发扩散／星扩散后，精通提升（6 秒）',afterSkill:'元素战技命中后，精通提升（9 秒）',afterBurst:'元素爆发命中后，精通提升（30 秒）'},
  SkywardBlade:{SkyPiercingMight:'施放元素爆发后（攻速／移速及普攻重击附加伤害）'},
  PolarStar:{GoldenMajesty:'普攻／重击／战技／爆发命中获得的不同类型层数'},
  BlackTassel:{PressTheAdvantage:'目标为史莱姆'},Predator:{PressTheAdvantage:'造成冰元素伤害后的普攻／重击增伤层数'},
  CalamityQueller:{isActive:'装备者当前在场（后台时攻击提升翻倍）',stack:'施放战技后累积的攻击力提升层数'},
  Deathmatch:{stack:'附近敌人数量对应的攻击力／防御力档位'},
  FinaleOfTheDeep:{bond:'清除生命之契的生命值数额（额外攻击力）'},
  FlowingPurity:{bond:'清除生命之契的生命值数额（额外元素增伤）'},
  Azurelight:{noEnergy:'元素能量为 0（额外攻击力／暴击伤害）'},
  BeaconOfTheReedSea:{afterSkill:'元素战技命中后（攻击力提升）',afterDmg:'受到伤害后（另一份攻击力提升）'},
  FracturedHalo:{afterShield:'护盾生成后的全队月感电增伤',afterSkillBurst:'施放战技或爆发后的攻击力提升'},
  NightweaversLookingGlass:{afterHydroOrDendro:'造成水／草伤害后的精通效果有效',afterLunarBloom:'触发月绽放后的额外精通效果有效'},
  StarsealedEdict:{skill:'元素战技相关效果有效',stacks:'被动效果有效层数'},
  TheBell:{RebelliousGuardian:'武器被动护盾存在（伤害提升）'},
  AThousandBlazingSuns:{passive:'施放战技或爆发后，「焚光」效果有效',nightsoul:'装备者处于夜魂加持（焚光效果提高）'},
}
export function clarifyWeaponConditional(def:LocalizedConditionalDef):LocalizedConditionalDef {
  if(def.kind!=='weapon')return def
  let text=EXACT[def.sheet]?.[def.name]??COMMON[def.name]
  if(!text&&def.sheet.startsWith('Blackcliff'))text='击败敌人后的攻击力层数'
  if(!text&&def.sheet.startsWith('Royal'))text='攻击命中后的暴击率层数（暴击后清空）'
  // Keep an authored, specific label. For unmapped passives expose the actual
  // condition text rather than repeating an uninformative passive name.
  if(!text&&(/触发效果|效果生效/.test(def.label.chs)||def.label.chs===def.sectionTitle.chs)){
    const clauses=def.desc?.chs?.split(/[。；\n]/).map(s=>s.trim()).filter(Boolean)??[]
    const condition=clauses.find(s=>/施放|命中|触发|受到|治疗|恢复|拾取|清除|装备者处于|生命值[高低]|队伍中|敌人处于|击败/.test(s))
    text=(condition??clauses[0])?.split(/[，：]/)[0]
  }
  if(!text)return def
  return {...def,label:{chs:text,en:def.label.en},optionLabels:def.type==='list'&&def.list?.length===1?{...def.optionLabels,[def.list[0]!]:{chs:text,en:def.optionLabels?.[def.list[0]!]?.en??def.label.en}}:def.optionLabels}
}
