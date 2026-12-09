import React, { useMemo, useState } from 'react'
import { Check, Layers, Lock, Search, X } from 'lucide-react'
import { allSubstatKeys, getMainStatValue, type ArtifactSetKey, type ArtifactSlotKey, type GameNamesBundle, type ICachedArtifact, type UiLocale } from '@giao/go-bridge'
import { createPortal } from 'react-dom'
import { ArtifactSetFilterModal } from '../pickers/ArtifactSetFilterModal'
import { formatStatValue, getCharName, getPieceName, getSetName, getSlotName, getStatName, rarityTextClass, safeArtifactIcon } from '../../utils/gameDisplay'

export function ArtifactReplacementPicker({ slot, currentId, artifacts, gameNames, locale, busy, onSelect }: {
  slot: ArtifactSlotKey; currentId?: string; artifacts: readonly ICachedArtifact[]; gameNames: GameNamesBundle | null; locale: UiLocale; busy: boolean; onSelect: (id: string) => void
}) {
  const cn = locale === 'chs'
  const [query, setQuery] = useState(''), [main, setMain] = useState(''), [level, setLevel] = useState('0'), [owner, setOwner] = useState('all')
  const [sets,setSets]=useState<ArtifactSetKey[]>([]),[setPickerOpen,setSetPickerOpen]=useState(false)
  const [subs,setSubs]=useState<(typeof allSubstatKeys[number])[]>([]),[notice,setNotice]=useState('')
  const options = useMemo(() => artifacts.filter(a => a.slotKey === slot), [artifacts, slot])
  const mains = [...new Set(options.map(a => a.mainStatKey))]
  const filtered = useMemo(() => options.filter(a => {
    const text = `${getSetName(gameNames,a.setKey,locale)} ${getPieceName(gameNames,a.setKey,a.slotKey,locale)}`.toLowerCase()
    return (!sets.length || sets.includes(a.setKey)) && subs.every(key=>a.substats.some(s=>s.key===key&&s.value>0)) && (!query.trim() || text.includes(query.trim().toLowerCase())) && (!main || a.mainStatKey === main) && a.level >= Number(level) && (owner === 'all' || (owner === 'bag' ? !a.location : !!a.location))
  }).sort((a,b) => Number(b.id === currentId) - Number(a.id === currentId) || b.level-a.level || b.rarity-a.rarity || a.id.localeCompare(b.id)), [options, query, main, level, owner, currentId, gameNames, locale, sets, subs])
  const field = 'h-8 rounded-md border border-giao-hairline-strong bg-giao-input text-giao-text text-xs px-2 min-w-0'
  // Keep the rendered list bounded for large inventories; filters still search every piece.
  const [limit, setLimit] = useState(60)
  const reset = () => setLimit(60)
  const hasFilters=!!(query||main||level!=='0'||owner!=='all'||sets.length||subs.length)
  const changeMain=(value:string)=>{
    setMain(value);reset()
    if(subs.some(key=>key===value)){setSubs(prev=>prev.filter(key=>key!==value));setNotice(cn?'已取消与主词条相同的副词条筛选。':'Removed the substat that conflicts with the main stat.')}
    else setNotice('')
  }
  return <div className="min-h-0 overflow-y-auto p-4 space-y-3">
    <fieldset disabled={busy} className="space-y-2.5 disabled:opacity-60">
      <div className="flex flex-wrap gap-2">
      <button type="button" aria-label={cn?'选择替换套装':'Choose replacement sets'} onClick={()=>setSetPickerOpen(true)} className={`${field} inline-flex items-center gap-2 cursor-pointer hover:border-giao-silver/50`}><Layers className="w-3.5 h-3.5 text-giao-silver"/>{cn?sets.length?`套装 · 已选 ${sets.length} 套`:'选择套装':sets.length?`${sets.length} sets`:'Choose sets'}</button>
      <label className="relative flex-1 min-w-40"><Search className="absolute left-2.5 top-2 w-4 h-4 text-giao-text-muted"/><input autoFocus aria-label={cn?'搜索圣遗物套装':'Search artifacts'} placeholder={cn?'搜索套装或圣遗物名称':'Search set or piece'} value={query} onChange={e=>{setQuery(e.target.value);reset()}} className={`${field} w-full pl-8`}/></label>
      <select aria-label={cn?'替换主词条筛选':'Main stat filter'} value={main} onChange={e=>changeMain(e.target.value)} className={field}><option value="">{cn?'全部主词条':'All main stats'}</option>{mains.map(key=><option key={key} value={key}>{getStatName(gameNames,key,locale)}</option>)}</select>
      <select aria-label={cn?'替换最低等级':'Minimum level'} value={level} onChange={e=>{setLevel(e.target.value);reset()}} className={field}>{[0,4,8,12,16,20].map(v=><option key={v} value={v}>{cn?`等级 ≥ ${v}`:`Level ≥ ${v}`}</option>)}</select>
      <select aria-label={cn?'替换穿戴状态':'Equipment filter'} value={owner} onChange={e=>{setOwner(e.target.value);reset()}} className={field}><option value="all">{cn?'全部穿戴状态':'All locations'}</option><option value="bag">{cn?'背包未装备':'Unequipped'}</option><option value="equipped">{cn?'已装备':'Equipped'}</option></select>
      {hasFilters&&<button type="button" onClick={()=>{setQuery('');setMain('');setLevel('0');setOwner('all');setSets([]);setSubs([]);setNotice('');reset()}} className="h-8 px-2 text-xs text-giao-accent hover:bg-giao-card-hover rounded-md cursor-pointer">{cn?'清空筛选':'Clear filters'}</button>}
      </div>
      {!!sets.length&&<div className="flex flex-wrap gap-1.5">{sets.map(key=><span key={key} className="inline-flex items-center gap-1 text-xs pl-1 pr-1.5 py-0.5 rounded-md amg-selected-chip border"><img src={safeArtifactIcon(key,slot)} alt="" className="w-4 h-4 object-contain"/>{getSetName(gameNames,key,locale)}<button type="button" aria-label={`${cn?'移除套装':'Remove set'} ${getSetName(gameNames,key,locale)}`} onClick={()=>{setSets(prev=>prev.filter(s=>s!==key));reset()}} className="p-0.5 cursor-pointer"><X className="w-3 h-3"/></button></span>)}</div>}
      <div role="group" aria-label={cn?'副词条筛选':'Substat filters'} className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-giao-text-muted mr-1">{cn?'副词条 · 全部包含':'Substats · match all'}</span>
        {allSubstatKeys.map(key=>{const selected=subs.includes(key),conflict=key===(slot==='flower'?'hp':slot==='plume'?'atk':main)
          return <button type="button" key={key} aria-pressed={selected} aria-label={`${cn?'包含副词条':'Include substat'} ${getStatName(gameNames,key,locale)}`} disabled={conflict||(!selected&&subs.length>=4)} title={conflict?(cn?'不能与主词条相同':'Cannot match the main stat'):!selected&&subs.length>=4?(cn?'最多选择4条副词条':'Choose up to 4 substats'):undefined} onClick={()=>{setSubs(prev=>selected?prev.filter(s=>s!==key):[...prev,key]);setNotice('');reset()}} className={`h-7 px-2 rounded-md border text-xs cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${selected?'amg-selected-chip':'border-giao-hairline-strong bg-giao-input text-giao-text-secondary hover:bg-giao-card-hover'}`}>{getStatName(gameNames,key,locale)}</button>
        })}
      </div>
      {notice&&<p role="status" className="text-xs text-giao-warning">{notice}</p>}
    </fieldset>
    <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-giao-text-muted"><span>{getSlotName(gameNames,slot,locale)} · {filtered.length} {cn?'件候选':'candidates'}</span><span>{cn?'点击即换装；已穿戴的会从原角色卸下。':'Click to equip; equipped pieces will be removed from their former owner.'}</span></div>
    {!filtered.length && <div role="status" className="py-12 text-center text-sm text-giao-text-muted">{cn?'没有符合筛选的圣遗物，试试放宽条件。':'No matching artifacts. Try broadening the filters.'}</div>}
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {filtered.slice(0,limit).map(a=><button type="button" key={a.id} aria-label={`${cn?'装备':'Equip'} ${getPieceName(gameNames,a.setKey,a.slotKey,locale)} · ${a.id}`} disabled={busy || a.id === currentId} onClick={()=>onSelect(a.id)} className={`text-left rounded-lg border p-3 cursor-pointer transition-colors disabled:cursor-default ${a.id === currentId?'border-giao-primary/50 bg-giao-primary/5':'border-giao-hairline-strong bg-giao-panel hover:border-giao-silver/50 hover:bg-giao-card-hover'} ${busy?'opacity-60':''}`}>
        <div className="flex gap-3 items-center"><img src={safeArtifactIcon(a.setKey,a.slotKey)} alt="" className="w-14 h-14 object-contain shrink-0"/><div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-1"><span className="text-[13px] font-medium truncate">{getSetName(gameNames,a.setKey,locale)}</span>{a.lock&&<Lock aria-label={cn?'已锁定':'Locked'} className="w-3 h-3 text-giao-text-muted shrink-0"/>}</div><div className="text-xs mt-1"><span className="giao-num text-giao-silver">+{a.level}</span><span className="text-giao-text-muted"> · </span><span className={rarityTextClass(a.rarity)}>{'★'.repeat(a.rarity)}</span></div></div></div>
        <div className="flex justify-between items-baseline gap-2 mt-2 text-xs text-giao-silver"><span className="truncate">{getStatName(gameNames,a.mainStatKey,locale)}</span><span className="giao-num shrink-0">{formatStatValue(a.mainStatKey,getMainStatValue(a.mainStatKey,a.rarity,a.level),true)}</span></div>
        <ul className="text-xs space-y-1 mt-2 text-giao-text-secondary">{a.substats.filter(s=>s.key).map((s,i)=><li key={i} className="flex justify-between gap-2"><span className="truncate">{getStatName(gameNames,s.key,locale)}</span><span className="giao-num shrink-0">+{formatStatValue(s.key,s.value)}</span></li>)}</ul>
        <div className="flex items-center justify-between gap-2 border-t border-giao-hairline pt-2 mt-2 text-xs text-giao-text-muted"><span className="truncate">{a.location?getCharName(gameNames,a.location,locale):cn?'背包未装备':'Unequipped'}</span>{a.id===currentId&&<span className="inline-flex items-center gap-1 text-giao-positive shrink-0"><Check className="w-3 h-3"/>{cn?'当前':'Current'}</span>}</div>
      </button>)}
    </div>
    {filtered.length>limit&&<button type="button" disabled={busy} onClick={()=>setLimit(n=>n+60)} className="w-full h-8 rounded-md border border-giao-hairline-strong text-xs text-giao-accent cursor-pointer hover:bg-giao-card-hover">{cn?`显示更多（${Math.min(limit,filtered.length)}/${filtered.length}）`:`Show more (${Math.min(limit,filtered.length)}/${filtered.length})`}</button>}
    {setPickerOpen&&createPortal(<div className="relative z-[60]" onClick={e=>e.stopPropagation()}><ArtifactSetFilterModal open locale={locale} gameNames={gameNames} artifacts={[...options]} mode="multi" selectedSets={sets} onChange={next=>{setSets(next);reset()}} title={cn?'选择圣遗物套装 · 可多选':'Choose artifact sets · multi-select'} onClose={()=>setSetPickerOpen(false)}/></div>,document.body)}
  </div>
}
