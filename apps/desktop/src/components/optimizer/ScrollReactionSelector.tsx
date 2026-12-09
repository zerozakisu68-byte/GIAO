import React from 'react'
import { conditionalIsOn, type UiLocale } from '@giao/go-bridge'
interface Props {locale:UiLocale;ownerElement:string;getValue:(name:string)=>number|string|undefined;onChange:(name:string,value:number|string)=>void}
const enElement=(e:string)=>e.charAt(0).toUpperCase()+e.slice(1)
const ELEMENTS=[['pyro','火'],['hydro','水'],['electro','雷'],['cryo','冰'],['anemo','风'],['geo','岩'],['dendro','草']] as const
export function ScrollReactionSelector({locale,ownerElement,getValue,onChange}:Props){
  const chs=locale==='chs',active=ELEMENTS.filter(([e])=>e!==ownerElement&&conditionalIsOn(getValue(`react_${e}`)))
  const clearLegacy=()=>{ /* The raw element flags are authoritative after editing. */
    for(const id of ['vaporize','melt','overloaded','electrocharged','superconduct','frozen','burning','bloom','quicken','hyperbloom','burgeon','lunarcrystallize','stellarswirl',...['pyro','hydro','electro','cryo'].flatMap(e=>[`swirl_${e}`,`crystallize_${e}`])]){onChange(`scrollChoice_${id}`,0);onChange(`scrollNS_${id}`,0)}
  }
  const anyNS=active.some(([e])=>conditionalIsOn(getValue(`nightsoul_${e}`)))
  const effects=active.length?ELEMENTS.filter(([e])=>e===ownerElement||active.some(([a])=>a===e)):[]
  return <div data-buff-filter-item data-buff-active={active.length > 0} className="border border-giao-hairline rounded-lg bg-giao-panel p-3 space-y-3 text-xs text-giao-text-secondary">
    <strong>{chs?'绘卷 · 反应元素':'Scroll · Reaction elements'}</strong>
    <p className="text-xs text-giao-text-muted">{chs?'勾选装备者已触发反应涉及的其他元素。装备者自身元素自动计入。':'Select the other elements involved in reactions triggered by the wearer. The wearer’s own element is included automatically.'}</p>
    <div className="flex flex-wrap gap-3">{ELEMENTS.filter(([e])=>e!==ownerElement).map(([ele,label])=><div key={ele} className="space-y-1"><label className="flex gap-1 items-center"><input type="checkbox" checked={conditionalIsOn(getValue(`react_${ele}`))} onChange={e=>{clearLegacy();onChange(`react_${ele}`,e.target.checked?1:0);if(!e.target.checked)onChange(`nightsoul_${ele}`,0)}}/>{chs?label:enElement(ele)}</label>{conditionalIsOn(getValue(`react_${ele}`))&&<label className="flex gap-1 items-center text-xs"><input type="checkbox" checked={conditionalIsOn(getValue(`nightsoul_${ele}`))} onChange={e=>{clearLegacy();onChange(`nightsoul_${ele}`,e.target.checked?1:0)}}/>{chs?`${label}：触发时夜魂`:`${enElement(ele)}: Nightsoul at trigger`}</label>}</div>)}</div>
    <p className="text-xs text-giao-text-muted">{chs?'生效元素：':'Active elements: '}{effects.length?effects.map(([e,label])=>`${chs?label:enElement(e)} ${(e===ownerElement?anyNS:conditionalIsOn(getValue(`nightsoul_${e}`)))?'40':'12'}%`).join(' · '):(chs?'未触发':'None')}</p>
    <button type="button" className="text-xs text-giao-accent" onClick={()=>{clearLegacy();for(const [e]of ELEMENTS){onChange(`react_${e}`,0);onChange(`nightsoul_${e}`,0)}}}>{chs?'清空绘卷触发条件':'Clear Scroll triggers'}</button>
  </div>
}
