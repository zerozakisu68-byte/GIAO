import React from 'react'
import { DURIN_REACTION_OPTIONS, conditionalIsOn, type UiLocale } from '@giao/go-bridge'
interface Props{locale:UiLocale;constellation:number;getValue:(name:string)=>number|string|undefined;onChange:(name:string,value:number|string)=>void}
export function DurinReactionSelector({locale,constellation,getValue,onChange}:Props){
  const chs=locale==='chs',selected=DURIN_REACTION_OPTIONS.filter(r=>conditionalIsOn(getValue(r.name)))
  const c2=constellation>=2&&conditionalIsOn(getValue('c2AfterBurst'))&&selected.length>0
  const names:Record<string,string>={pyro:'火',hydro:'水',cryo:'冰',dendro:'草',electro:'雷',anemo:'风',geo:'岩'}
  return <div data-buff-filter-item data-buff-active={selected.length > 0} className="border border-giao-hairline rounded-lg bg-giao-panel p-3 space-y-2 text-xs text-giao-text-secondary">
    <strong>{chs?'杜林 · 触发反应与二命增伤':'Durin · Reactions and C2 bonuses'}</strong>
    <p className="text-xs text-giao-text-muted">{chs?'选择有效时间内实际触发的反应，可多选。白化减抗按爆发形态生效；二命需爆发后效果仍有效。':'Select reactions actually triggered within their active window. White-form RES effects follow Burst form; C2 requires its post-Burst window.'}</p>
    <div className="flex flex-wrap gap-3">{DURIN_REACTION_OPTIONS.map(r=><label key={r.name} className="inline-flex items-center gap-1.5 text-xs"><input type="checkbox" checked={conditionalIsOn(getValue(r.name))} onChange={e=>{onChange(r.name,e.target.checked?r.value:0);if(e.target.checked&&constellation>=2)onChange('c2AfterBurst',1);if(!e.target.checked&&selected.length===1)onChange('c2AfterBurst',0)}}/>{r[locale]}</label>)}</div>
    <label className="inline-flex items-center gap-1.5 text-xs"><input type="checkbox" disabled={constellation<2} checked={constellation>=2&&conditionalIsOn(getValue('c2AfterBurst'))} onChange={e=>onChange('c2AfterBurst',e.target.checked?1:0)}/>{chs?'二命：爆发后 20 秒增伤仍有效':'C2: post-Burst 20-second bonus still active'}{constellation<2&&(chs?'（需 C2）':' (requires C2)')}</label>
    <p className="text-xs text-giao-positive">{c2?(chs?`二命生效元素：${['pyro',...selected.map(r=>r.element)].map(e=>names[e]).join('、')}（各 +50%）`:`C2 active: ${['pyro',...selected.map(r=>r.element)].join(', ')} (+50% each)`):(chs?'二命增伤：未触发':'C2 bonus: inactive')}</p>
  </div>
}
