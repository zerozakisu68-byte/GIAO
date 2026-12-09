import type { CondCatalogMap } from './CondCatalog'
/** Conditions describe combat state. Missing values always mean off; unconditional formula entries remain untouched. */
export const ARTIFACT_CONDITION_DEFAULT = 0
export function artifactConditionDefs(setKey:string,catalog:CondCatalogMap) {
  return Object.values(catalog[setKey]??{}).filter(d=>d.kind==='art'&&!d.name.startsWith('override'))
}
export const ARTIFACT_CONDITION_NOTES:Readonly<Record<string,{chs:string;en:string}>> = {
  NightOfTheSkysUnveiling:{chs:'已在场触发，4 秒效果仍有效；暴击档位按队伍月兆计算。',en:'Triggered on-field; the 4-second effect is still active. Tier follows team Moonsign.'},
  ObsidianCodex:{chs:'二件与四件分别设置；切到后台后仍可保留此前触发的四件暴击。',en:'Set 2pc and 4pc separately. Previously triggered 4pc CR can persist off-field.'},
  GoldenTroupe:{chs:'额外后台增伤在上场 2 秒后移除；基础战技增伤始终保留。',en:'Extra off-field bonus expires 2 seconds after taking the field. Base Skill bonus remains.'},
  AubadeOfMorningstarAndMoon:{chs:'后台效果上场 3 秒后移除；额外档位按队伍月兆计算。',en:'Off-field effect expires after 3 seconds on-field. Tier follows team Moonsign.'},
  MarechausseeHunter:{chs:'生命变化有效层数由玩家选择，不按角色或队友默认满层。',en:'Select active HP-change stacks; character identity never grants automatic stacks.'},
  EpochalAdvent:{chs:'Beta：当前模型只对冰伤及对应冰系星烁伤害生效；触发状态手选。',en:'Beta: applies only to Cryo and matching Cryo Stellar damage. Select activation manually.'},
  EmpyreanSojourn:{chs:'Beta：当前模型仅包含战技与爆发增伤，完整触发说明待核对。',en:'Beta: current model contains Skill/Burst bonuses; full trigger wording pending verification.'},
}
export const SCROLL_REACTIONS = [
  {id:'vaporize',chs:'蒸发',en:'Vaporize',elements:['pyro','hydro']},
  {id:'melt',chs:'融化',en:'Melt',elements:['pyro','cryo']},
  {id:'overloaded',chs:'超载',en:'Overloaded',elements:['pyro','electro']},
  {id:'electrocharged',chs:'感电／月感电',en:'Electro-Charged / Lunar-Charged',elements:['hydro','electro']},
  {id:'superconduct',chs:'超导／星超导',en:'Superconduct / Stellar-Conduct',elements:['cryo','electro']},
  {id:'frozen',chs:'冻结',en:'Frozen',elements:['hydro','cryo']},
  {id:'burning',chs:'燃烧',en:'Burning',elements:['pyro','dendro']},
  {id:'bloom',chs:'绽放／月绽放',en:'Bloom / Lunar-Bloom',elements:['hydro','dendro']},
  {id:'hyperbloom',chs:'超绽放',en:'Hyperbloom',elements:['electro','dendro']},
  {id:'burgeon',chs:'烈绽放',en:'Burgeon',elements:['pyro','dendro']},
  {id:'quicken',chs:'原激化／超激化／蔓激化',en:'Quicken / Aggravate / Spread',elements:['electro','dendro']},
  ...['pyro','hydro','electro','cryo'].flatMap((ele,i)=>[
    {id:`swirl_${ele}`,chs:`${['火','水','雷','冰'][i]}扩散`,en:`${ele} Swirl`,elements:['anemo',ele]},
    {id:`crystallize_${ele}`,chs:`${['火','水','雷','冰'][i]}结晶`,en:`${ele} Crystallize`,elements:['geo',ele]},
  ]),
  {id:'lunarcrystallize',chs:'月结晶',en:'Lunar-Crystallize',elements:['geo','hydro']},
  {id:'stellarswirl',chs:'星扩散',en:'Stellar-Swirl',elements:['anemo','cryo']},
] as const
export function scrollConditionsForReactions(reactions:readonly {id:string;nightsoul:boolean}[],ownerElement:string) {
  const map:Record<string,number>={}
  for(const choice of reactions){
    const reaction=SCROLL_REACTIONS.find(r=>r.id===choice.id)
    if(!reaction||!reaction.elements.some(e=>e===ownerElement))continue
    for(const ele of reaction.elements){if(ele===ownerElement)continue;map[`react_${ele}`]=1;if(choice.nightsoul)map[`nightsoul_${ele}`]=1}
  }
  return map
}
