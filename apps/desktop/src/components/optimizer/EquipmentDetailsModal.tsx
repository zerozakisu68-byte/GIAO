import React, { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowLeftRight, X } from 'lucide-react'
import { allArtifactSlotKeys, getMainStatValue, type ArtifactSlotKey, type GameNamesBundle, type ICachedArtifact, type UiLocale } from '@giao/go-bridge'
import { equipmentSummary } from '../../utils/equipmentSummary'
import { formatStatValue, getCharName, getPieceName, getSetName, getSlotName, getStatName, rarityTextClass, safeArtifactIcon } from '../../utils/gameDisplay'
import { ArtifactReplacementPicker } from './ArtifactReplacementPicker'
import { useEscapeClose } from '../../utils/useEscapeClose'
import { localizeRuntimeError } from '../../i18n/runtimeMessages'

interface Props {open:boolean;locale:UiLocale;gameNames:GameNamesBundle|null;charKey:string;artifacts:readonly ICachedArtifact[];allArtifacts?:readonly ICachedArtifact[];onReplace?:(slot:ArtifactSlotKey,id:string)=>Promise<void>;onClose:()=>void}
export function EquipmentDetailsModal({open,locale,gameNames,charKey,artifacts,allArtifacts=[],onReplace,onClose}:Props){
  const [slot,setSlot]=useState<ArtifactSlotKey|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const generation=useRef(0)
  useEffect(()=>{generation.current++;setSlot(null);setBusy(false);setError('');return ()=>{generation.current++}},[open,charKey])
  const back=()=>{if(!busy){setSlot(null);setError('')}}
  useEscapeClose(open,()=>{if(busy)return;if(slot)back();else onClose()})
  const replace=async(id:string)=>{
    if(!slot||!onReplace||busy)return
    const seq=generation.current
    setBusy(true);setError('')
    try{await onReplace(slot,id);if(seq===generation.current)setSlot(null)}
    catch(e){if(seq===generation.current)setError(e instanceof Error?e.message:String(e))}
    finally{if(seq===generation.current)setBusy(false)}
  }
  if(!open)return null
  return <div className="giao-modal-backdrop fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-4" onClick={()=>{if(!busy)onClose()}}>
    <section role="dialog" aria-modal="true" aria-label={locale==='chs'?'当前圣遗物详情':'Current artifacts'} onClick={e=>e.stopPropagation()} className="giao-modal-panel w-full max-w-5xl max-h-[85vh] flex flex-col overflow-hidden rounded-2xl border border-giao-hairline-strong bg-giao-card text-giao-text shadow-2xl">
      <header className="shrink-0 flex items-center justify-between p-4 border-b border-giao-hairline-strong/50">
        <div>{slot&&<button type="button" disabled={busy} onClick={back} className="inline-flex items-center gap-1 text-xs text-giao-accent mb-2 cursor-pointer disabled:opacity-50"><ArrowLeft className="w-3 h-3"/>{locale==='chs'?'返回当前圣遗物':'Back to artifacts'}</button>}<h2 className="font-semibold">{getCharName(gameNames,charKey,locale)} · {locale==='chs'?(slot?'替换圣遗物':'当前圣遗物'):(slot?'Replace artifact':'Current artifacts')} ({artifacts.length}/5)</h2>
          <p className="text-xs text-giao-text-muted mt-1">{equipmentSummary(artifacts,gameNames,locale)}</p>
          <p className="text-xs text-giao-text-muted mt-1">{locale==='chs'?'点击部位更换圣遗物；换装会同步角色库和所有队伍。':'Click a slot to replace its artifact; equipment updates the character library and all teams.'}</p></div>
        <button type="button" disabled={busy} onClick={onClose} aria-label={locale==='chs'?'关闭圣遗物详情':'Close artifacts'} className="p-2 rounded-lg hover:bg-giao-card-hover cursor-pointer"><X className="w-4 h-4"/></button>
      </header>
      {busy&&<p role="status" className="px-4 pt-3 text-xs text-giao-accent">{locale==='chs'?'正在换装…':'Equipping…'}</p>}
      {error&&<p role="alert" className="px-4 pt-3 text-xs text-giao-negative">{localizeRuntimeError(error,locale)}</p>}
      {slot?<ArtifactReplacementPicker key={slot} slot={slot} currentId={artifacts.find(a=>a.slotKey===slot)?.id} artifacts={allArtifacts} gameNames={gameNames} locale={locale} busy={busy} onSelect={id=>void replace(id)}/>:<div className="min-h-0 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 p-4">
        {allArtifactSlotKeys.map(slot=>{const art=artifacts.find(a=>a.slotKey===slot);return <button type="button" key={slot} disabled={!onReplace} onClick={()=>setSlot(slot)} aria-label={`${locale==='chs'?'更换':'Replace'}${getSlotName(gameNames,slot,locale)}`} className="text-left rounded-xl border border-giao-hairline p-3 min-w-0 enabled:cursor-pointer enabled:hover:border-giao-silver/50 enabled:hover:bg-giao-card-hover transition-colors">
          <h3 className="text-xs text-giao-text-muted mb-2">{getSlotName(gameNames,slot,locale)}</h3>
          {!art?<p className="text-sm text-giao-text-muted">{locale==='chs'?'未装备':'Empty'}</p>:<>
            <img src={safeArtifactIcon(art.setKey,slot)} alt={getPieceName(gameNames,art.setKey,slot,locale)} className="w-16 h-16 object-contain mx-auto"/>
            <div className="text-sm font-medium mt-2 break-words">{getSetName(gameNames,art.setKey,locale)}</div>
            <div className="text-xs"><span className={rarityTextClass(art.rarity)}>{'★'.repeat(art.rarity)}</span><span className="text-giao-text-muted"> · </span><span className="giao-num tabular-nums text-giao-silver">+{art.level}</span></div>
            <div data-artifact-main-stat className="text-xs mt-3 font-medium flex items-baseline justify-between gap-2"><span className="truncate" title={getStatName(gameNames,art.mainStatKey,locale)}>{getStatName(gameNames,art.mainStatKey,locale)}</span><span className="giao-num tabular-nums shrink-0">{formatStatValue(art.mainStatKey,getMainStatValue(art.mainStatKey,art.rarity,art.level),true)}</span></div>
            <ul className="text-xs space-y-1.5 mt-3">{art.substats.filter(s=>s.key).map((sub,i)=><li key={i} className="flex justify-between gap-1"><span>{getStatName(gameNames,sub.key,locale)}</span><span className="giao-num shrink-0">+{formatStatValue(sub.key,sub.value)}</span></li>)}</ul>
          </>}
        {onReplace&&<span className="inline-flex items-center gap-1 text-xs text-giao-accent mt-3"><ArrowLeftRight className="w-3 h-3"/>{locale==='chs'?'更换':'Replace'}</span>}
        </button>})}
      </div>}
    </section>
  </div>
}
