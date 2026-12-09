/** Witch Homework qualifies for Hexerei; Revelation enhancements are a separate mechanic. */
export const MAGIC_QUALIFICATION_CONDITIONS: Readonly<Record<string,string>> = {
  Albedo:'lockHomework', Durin:'lockHomework', Fischl:'lockHomework', Klee:'lockHomework',
  Lohen:'lockHomework', Mona:'lockHomework', Nicole:'lockHomework', Prune:'lockHomework',
  Razor:'lockHomework', Sucrose:'lockHomework', Varka:'lockHomework', Venti:'lockHomework',
}
export const REVELATION_QUALIFICATION_CONDITIONS: Readonly<Record<string,string>> = {
  Beidou:'lockRevelation', Diona:'lockRevelation', Cyno:'lockRevelation', Qiqi:'lockRevelation',
  Wriothesley:'lockRevelation', YaeMiko:'lockRevelation', YumemizukiMizuki:'lockRevelation',
}
/** Only these bundled formulas incorrectly contribute Revelation to Hexerei. Beidou does not. */
export const REVELATION_HEXEREI_TALLY_CHARACTERS: ReadonlySet<string> = new Set([
  'Diona','Cyno','Qiqi','Wriothesley','YaeMiko','YumemizukiMizuki',
])
export function conditionalIsOn(value:number|string|undefined):boolean {
  if(value===undefined)return false
  if(typeof value==='number')return value>0
  const s=value.trim();return s!==''&&s!=='none'&&s!=='off'&&(Number.isNaN(Number(s))||Number(s)>0)
}
export function getMagicTeamStatus(members:readonly {charKey:string;qualificationValue?:number|string}[]) {
  const qualified=[...new Set(members.filter(m=>MAGIC_QUALIFICATION_CONDITIONS[m.charKey]&&conditionalIsOn(m.qualificationValue)).map(m=>m.charKey))]
  return {count:qualified.length,active:qualified.length>=2,qualified}
}
export function normalizeTravelerKey(key:string):string {
  return key.replace(/^(Traveler(?:Anemo|Geo|Electro|Dendro|Hydro|Pyro|Cryo))[MF]$/,'$1')
}
export function isSelectableCharacterKey(key:string):boolean {
  return key!=='Somnia'&&!['Traveler','TravelerM','TravelerF'].includes(key)&&normalizeTravelerKey(key)===key
}

export const DURIN_REACTION_OPTIONS = [
  {name:'c2Hydro',value:'hydro',chs:'蒸发',en:'Vaporize',element:'hydro'},
  {name:'c2Cryo',value:'cryo',chs:'融化',en:'Melt',element:'cryo'},
  {name:'a1WhiteDendro',value:'dendro',chs:'燃烧',en:'Burning',element:'dendro'},
  {name:'a1WhiteElectro',value:'electro',chs:'超载',en:'Overloaded',element:'electro'},
  {name:'a1WhiteAnemo',value:'anemo',chs:'火元素扩散',en:'Pyro Swirl',element:'anemo'},
  {name:'a1WhiteGeo',value:'geo',chs:'火元素结晶',en:'Pyro Crystallize',element:'geo'},
] as const
export function isDurinReactionConditional(name:string){return name==='c2AfterBurst'||DURIN_REACTION_OPTIONS.some(r=>r.name===name)}
