import React, { useState } from 'react'
import { Search } from 'lucide-react'
import { artifactConditionDefs, ARTIFACT_CONDITION_NOTES, conditionalIsOn, type CondCatalogMap, type GameNamesBundle, type UiLocale } from '@giao/go-bridge'
import { getSetName } from '../../utils/gameDisplay'
import { BuffToggleCard } from './BuffToggleCard'
import { ScrollReactionSelector } from './ScrollReactionSelector'
import { useEscapeClose } from '../../utils/useEscapeClose'
interface Props {open:boolean;locale:UiLocale;gameNames:GameNamesBundle|null;catalog:CondCatalogMap|null;setKeys:readonly string[];prefix:string;ownerElement:string;values:Record<string,number|string>;onChange:(key:string,value:number|string)=>void;onClose:()=>void}
export function ArtifactConditionsModal(p:Props){
  const [search,setSearch]=useState('')
  useEscapeClose(p.open,p.onClose)
  if(!p.open)return null
  const chs=p.locale==='chs',catalog=p.catalog??{},sets=[...new Set(p.setKeys)].filter(k=>getSetName(p.gameNames,k,p.locale).toLowerCase().includes(search.toLowerCase()))
  return <div className="giao-modal-backdrop fixed inset-0 z-50 backdrop-blur-sm flex justify-center items-center p-4" onClick={p.onClose}><section role="dialog" aria-modal="true" aria-label={chs?'套装生效条件':'Artifact activation conditions'} className="giao-modal-panel max-w-3xl w-full max-h-[85vh] overflow-y-auto bg-giao-card border border-giao-hairline-strong rounded-2xl p-5 shadow-2xl space-y-4 text-giao-text" onClick={e=>e.stopPropagation()}>
    <header className="flex justify-between items-center pb-3 border-b border-giao-hairline"><h2 className="font-medium text-base">{chs?'套装生效条件':'Artifact activation conditions'}</h2><button type="button" onClick={p.onClose} className="px-2.5 h-8 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-xs text-giao-text-secondary hover:text-giao-text transition-colors cursor-pointer">{chs?'关闭':'Close'}</button></header>
    <p className="text-xs text-giao-text-muted">{chs?'未设置的实战条件默认不触发。无条件效果自动计算；魔导资格沿用角色开关。修改后需重新优化。':'Unset combat conditions are off. Unconditional effects and character magic qualification are computed automatically. Rerun optimization after changes.'}</p>
    <div className="relative"><Search className="w-3.5 h-3.5 text-giao-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"/><input aria-label={chs?'搜索套装条件':'Search set conditions'} value={search} onChange={e=>setSearch(e.target.value)} placeholder={chs?'搜索套装':'Search sets'} className="w-full pl-9 pr-3 h-8 rounded-lg bg-giao-input border border-giao-hairline-strong text-xs text-giao-text outline-none focus:border-giao-primary"/></div>
    <button type="button" className="text-xs text-giao-accent hover:text-giao-text" onClick={()=>{for(const key of Object.keys(p.values)){const [slot,sheet]=key.split(':');if(slot===p.prefix&&sheet&&sets.includes(sheet))p.onChange(key,0)}}}>{chs?'清空当前列表的套装触发条件':'Clear triggers for listed sets'}</button>
    {sets.map(set=>{const defs=artifactConditionDefs(set,catalog),count=defs.filter(d=>conditionalIsOn(p.values[`${p.prefix}:${set}:${d.name}`])).length
      return <article key={set} className="border border-giao-hairline-strong p-3 rounded-xl space-y-2"><h3 className="font-semibold text-giao-silver">{getSetName(p.gameNames,set,p.locale)} <span className="text-xs text-giao-text-muted">{count?`${count} ${chs?'项已设置':'set'}`:(chs?'条件未触发':'No active conditions')}</span></h3>
        {ARTIFACT_CONDITION_NOTES[set]&&<p className="text-xs text-giao-text-muted">{ARTIFACT_CONDITION_NOTES[set]![p.locale]}</p>}
        {set==='ScrollOfTheHeroOfCinderCity'?<ScrollReactionSelector locale={p.locale} ownerElement={p.ownerElement} getValue={name=>p.values[`${p.prefix}:${set}:${name}`]} onChange={(name,v)=>p.onChange(`${p.prefix}:${set}:${name}`,v)}/>:defs.length?<div className="grid md:grid-cols-2 gap-2">{defs.map(def=>{const key=`${p.prefix}:${set}:${def.name}`;return <BuffToggleCard key={key} def={def} locale={p.locale} value={p.values[key]} onChange={v=>p.onChange(key,v)}/>})}</div>:<p className="text-xs text-giao-text-muted">{chs?'当前模型无额外手选条件；适用伤害类型与数值由公式自动处理。':'No extra manual conditions in the current model; formula scopes apply automatically.'}</p>}
      </article>})}
  </section></div>
}
