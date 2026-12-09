import React, {useContext, useEffect, useRef, useState} from 'react'
import {BuffPreviewVisibility} from './BuffPreviewVisibility'
import {formatImpactSummary} from './BuffToggleCard'
import type {BuffImpactPreview, LocalizedConditionalDef, UiLocale} from '@giao/go-bridge'

export function conditionalTypeGroup(def:LocalizedConditionalDef):string|undefined {
  if(def.sheet==='Columbina' && /^c[26]Lunar(?:charged|bloom|crystallize)$/.test(def.name))return def.name.slice(0,2)
  if((def.sheet==='KaedeharaKazuha'||def.sheet==='Sucrose')&&/^swirl(cryo|electro|hydro|pyro)$/.test(def.name))return 'swirl'
  if(def.sheet==='Varka'&&/^c4Swirl(cryo|electro|hydro|pyro)$/.test(def.name))return 'c4Swirl'
  return undefined
}
interface Props {
  allDefs?:LocalizedConditionalDef[];getImpact?:(name:string)=>BuffImpactPreview|undefined
  defs:LocalizedConditionalDef[];locale:UiLocale;constellation:number;ascension?:number
  getValue:(name:string)=>number|string|undefined
  onChange:(name:string,value:number|string)=>void
}
function TypeGroup({defs,locale,constellation,ascension=6,getValue,onChange,getImpact}:{defs:LocalizedConditionalDef[]} & Omit<Props,'defs'>){
  const active=(d:LocalizedConditionalDef)=>Boolean(getValue(d.name)&&!['0','none'].includes(String(getValue(d.name))))
  const hasActive=defs.some(active)
  const groupId=`${defs[0]!.sheet}:${defs.map(d=>d.name).join(',')}`
  const values=defs.map(d=>String(getValue(d.name)??0)).join('|')
  const [enabled,setEnabled]=useState(hasActive)
  const remembered=useRef<string[]>([])
  const keepOpenOnEmpty=useRef(false)
  const prevGroupId=useRef(groupId)
  const visibility=useContext(BuffPreviewVisibility)
  const sectionRef=useRef<HTMLElement>(null)

  useEffect(()=>{
    if(prevGroupId.current!==groupId){
      prevGroupId.current=groupId
      remembered.current=[]
      keepOpenOnEmpty.current=false
      setEnabled(hasActive)
      return
    }
    if(hasActive){
      keepOpenOnEmpty.current=false
      setEnabled(true)
    }else if(keepOpenOnEmpty.current){
      keepOpenOnEmpty.current=false
    }else{
      setEnabled(false)
    }
  },[groupId,values,hasActive])

  useEffect(()=>{
    if(!visibility)return
    const ids=defs.map(d=>`${d.sheet}:${d.name}`)
    if(typeof IntersectionObserver==='undefined'){
      for(const id of ids)visibility(id,true)
      return()=>{for(const id of ids)visibility(id,false)}
    }
    let visible=false
    const observer=new IntersectionObserver(entries=>{
      const next=entries.some(e=>e.isIntersecting)
      if(next!==visible){
        visible=next
        for(const id of ids)visibility(id,next)
      }
    },{rootMargin:'60px'})
    if(sectionRef.current)observer.observe(sectionRef.current)
    return()=>{
      observer.disconnect()
      if(visible)for(const id of ids)visibility(id,false)
    }
  },[visibility,groupId])

  const tier=defs[0]!.minConstellation??0,requiredAscension=defs[0]!.minAscension??0
  const locked=constellation<tier||ascension<requiredAscension,chs=locale==='chs'
  const isColumbina=defs[0]!.sheet==='Columbina'
  const title=isColumbina?(chs?`少女 · ${tier}命效果`:`Columbina · C${tier}`):defs[0]!.sheet==='KaedeharaKazuha'?(chs?'万叶 · 扩散元素增伤':'Kazuha · Swirled element bonus'):defs[0]!.sheet==='Sucrose'?(chs?'砂糖 · 扩散加精通 (+50)':'Sucrose · Swirl EM (+50)'):(chs?'法尔伽 · 四命扩散增伤':'Varka · C4 Swirl bonus')
  const activeValue=(d:LocalizedConditionalDef)=>d.type==='bool'?1:(d.list?.[0]??1)
  const subtitle=isColumbina
    ?(chs?'选择仍在生效的反应类型（可多选）':'Select active reaction types (multiple allowed)')
    :(chs?'选择扩散触发的元素类型（可多选）':'Select swirled elements (multiple allowed)')
  return <section ref={sectionRef} data-buff-filter-item data-buff-active={!locked && hasActive} className="rounded-xl border border-giao-hairline-strong bg-giao-silver/4 p-3 space-y-2">
    <label className="flex justify-between gap-3 font-medium text-sm cursor-pointer"><span>{title}</span><input aria-label={isColumbina?(chs?`少女${tier}命效果总开关`:`Columbina C${tier} enabled`):`${title}${chs?'总开关':' enabled'}`} type="checkbox" disabled={locked} checked={!locked&&enabled} onChange={e=>{
      const on=e.target.checked
      keepOpenOnEmpty.current=false
      setEnabled(on)
      if(!on){remembered.current=defs.filter(active).map(d=>d.name);defs.forEach(d=>onChange(d.name,0))}
      else remembered.current.forEach(name=>{const d=defs.find(d=>d.name===name);if(d)onChange(name,activeValue(d))})
    }}/></label>
    {locked?<p className="text-xs text-giao-text-muted">{constellation<tier?(chs?`需 ${tier} 命`:`Requires C${tier}`):(chs?`需突破 ${requiredAscension}`:`Requires ascension ${requiredAscension}`)}</p>:enabled&&<>
      <p className="text-xs text-giao-text-muted">{subtitle}</p>
      <div className="buff-type-options flex flex-wrap gap-2">{defs.map(d=><label key={d.name} className="text-sm border border-giao-hairline-strong rounded-lg p-2 cursor-pointer"><input type="checkbox" checked={active(d)} onChange={e=>{
        if(!e.target.checked)keepOpenOnEmpty.current=true
        onChange(d.name,e.target.checked?activeValue(d):0)
      }}/> {isColumbina?(d.optionLabels?.[d.list![0]!]?.[locale]??d.label[locale]):d.label[locale]}</label>)}</div>
      {defs.filter(active).map(d=>{const tags=formatImpactSummary(getImpact?.(d.name),locale).statTags;return tags.length?<p key={d.name} className="text-xs text-giao-positive">{tags.join(' · ')}</p>:null})}
    </>}
  </section>
}
export function ConditionalTypeGroups(props:Props){
  const groups=new Map<string,LocalizedConditionalDef[]>()
  for(const d of props.defs){const key=conditionalTypeGroup(d);if(key)groups.set(key,[...(groups.get(key)??[]),d])}
  return <>{[...groups].map(([key,defs])=><TypeGroup key={key} {...props} defs={props.allDefs?.filter(d=>conditionalTypeGroup(d)===key)??defs}/>)}</>
}
