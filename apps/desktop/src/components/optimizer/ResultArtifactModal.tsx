import React, { useEffect, useState } from 'react'
import { charKeyToLocCharKey, getMainStatValue, type CharacterKey, type GameNamesBundle, type ICachedArtifact, type UiLocale } from '@giao/go-bridge'
import { formatStatValue, getCharName, getSetName, getSlotName, getStatName, safeArtifactIcon, safeCharIcon } from '../../utils/gameDisplay'
import { useEscapeClose } from '../../utils/useEscapeClose'
interface Props {
  open:boolean;artifact:ICachedArtifact|null;locale:UiLocale;gameNames:GameNamesBundle|null;focusedCharKey:CharacterKey;
  excluded:boolean;excludeCharKeys:readonly CharacterKey[];excludeOthers:boolean;excludeTeammates:boolean;excludeLocked:boolean;teammateKeys:readonly CharacterKey[];
  onInclude:(include:boolean)=>void;onAllowOwner:(owner:string,allow:boolean)=>void;onClose:()=>void;onRun:()=>void;
}
export function ResultArtifactModal(p:Props){
  const [dirty,setDirty]=useState(false)
  useEffect(()=>{setDirty(false)},[p.open,p.artifact?.id])
  useEscapeClose(p.open,p.onClose)
  if(!p.open)return null
  const a=p.artifact,chs=p.locale==='chs',owner=a?.location??''
  const other=!!owner&&owner!==charKeyToLocCharKey(p.focusedCharKey)
  const ownerName=owner==='Traveler'?(chs?'旅行者':'Traveler'):getCharName(p.gameNames,owner,p.locale)
  const allowed=!p.excludeCharKeys.some(k=>charKeyToLocCharKey(k)===owner)
  const limitations:string[]=[]
  if(other&&p.excludeOthers)limitations.push(chs?'仍受“排除他人已装备”限制':'Still excluded by the equipped-by-others filter')
  if(other&&p.excludeTeammates&&p.teammateKeys.some(k=>charKeyToLocCharKey(k)===owner))limitations.push(chs?'仍受“排除同队队友已装备”限制':'Still excluded by the teammate filter')
  if(a?.lock&&p.excludeLocked&&owner!==charKeyToLocCharKey(p.focusedCharKey))limitations.push(chs?'仍受“排除其他已锁定”限制':'Still excluded by the locked-artifact filter')
  return <div className="giao-modal-backdrop fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-4" onClick={p.onClose}>
    <section role="dialog" aria-modal="true" aria-label={chs?'圣遗物详情与优化排除':'Artifact details and exclusions'} onClick={e=>e.stopPropagation()} className="giao-modal-panel w-full max-w-md max-h-[85vh] overflow-y-auto p-5 rounded-2xl border border-giao-hairline-strong bg-giao-card text-giao-text shadow-2xl space-y-4">
      <h2 className="font-semibold">{chs?'圣遗物详情与优化排除':'Artifact details and exclusions'}</h2>
      {!a?<p>{chs?'该圣遗物已移除，请重新优化。':'This artifact was removed. Run optimization again.'}</p>:<>
        <div className="flex items-center gap-4"><img src={safeArtifactIcon(a.setKey,a.slotKey)} alt={getSetName(p.gameNames,a.setKey,p.locale)} className="w-20 h-20 object-contain"/><div className="space-y-1"><div className="text-giao-silver">+{a.level} · {'★'.repeat(a.rarity)} · {a.lock?(chs?'已锁定':'Locked'):(chs?'未锁定':'Unlocked')}</div><div>{getSlotName(p.gameNames,a.slotKey,p.locale)}</div><strong>{getStatName(p.gameNames,a.mainStatKey,p.locale)} {formatStatValue(a.mainStatKey,getMainStatValue(a.mainStatKey,a.rarity,a.level),true)}</strong></div></div>
        <ul className="space-y-2 text-sm">{a.substats.filter(s=>s.key).map((s,i)=><li key={i} className="flex justify-between"><span>{getStatName(p.gameNames,s.key,p.locale)}</span><span>+{formatStatValue(s.key,s.value)}</span></li>)}</ul>
        <div className="text-sm text-giao-text-secondary">{getSetName(p.gameNames,a.setKey,p.locale)}</div>
        <div className="flex items-center gap-2 text-sm">{owner&&<img src={safeCharIcon(owner)} alt={ownerName} className="w-8 h-8 rounded-full"/>}{owner?ownerName:(chs?'背包未装备':'Unequipped')}</div>
        <div className="border-t border-giao-hairline-strong pt-3 space-y-3 text-sm">
          <label className="flex gap-2 items-center cursor-pointer"><input type="checkbox" checked={!p.excluded} onChange={e=>{setDirty(true);p.onInclude(e.target.checked)}}/>{chs?'将此圣遗物计入优化':'Include this artifact in optimization'}</label>
          {other&&<label className="flex gap-2 items-center cursor-pointer"><input type="checkbox" checked={allowed} onChange={e=>{setDirty(true);p.onAllowOwner(owner,e.target.checked)}}/>{chs?`允许使用「${ownerName}」的圣遗物`:`Allow artifacts equipped by ${ownerName}`}</label>}
          {limitations.map(t=><p key={t} className="text-xs text-giao-warning">{t}</p>)}
          <p className="text-xs text-giao-text-muted">{chs?'修改排除条件后旧结果会清空；重新勾选只解除对应排除，其他筛选条件继续生效。':'Changing exclusions clears old results. Other filters remain in effect.'}</p>
        </div>
      </>}
      <footer className="flex justify-end gap-2"><button type="button" onClick={p.onClose} className="px-3 py-2 border border-giao-hairline-strong rounded-lg cursor-pointer">{chs?'关闭':'Close'}</button><button type="button" onClick={p.onRun} className={`px-3 py-2 rounded-lg font-semibold cursor-pointer ${dirty?'amg-primary-btn':'bg-giao-card-hover text-giao-text-secondary'}`}>{chs?'重新开始优化':'Restart optimization'}</button></footer>
    </section>
  </div>
}
