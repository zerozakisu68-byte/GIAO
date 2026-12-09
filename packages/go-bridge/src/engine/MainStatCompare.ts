import { allSubstatKeys, artSlotMainKeys, type MainStatKey, type SubstatKey } from '@genshin-optimizer/gi/consts'
import { allStats } from '@genshin-optimizer/gi/stats'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import { createArtifactComparisonEvaluator, createArtifactStatEvaluator, evaluateCharacterBuild, type LiveTeamSnapshotRequest, type EvaluatedStats } from './OptimizerAdapter'

export interface MainStatCompareRequest extends Omit<LiveTeamSnapshotRequest,'probes'> { minimumER?: number }
export interface MainStatCompareRow {
  id: string
  mains: Record<'sands'|'goblet'|'circlet',MainStatKey>
  value: number
  deltaPct: number
  mainOnlyDeltaPct: number
  artifacts: ICachedArtifact[]
  stats: EvaluatedStats
  current: boolean
  meetsER: boolean
  finalCritAdjustment: {critRate_:number;critDMG_:number}
  beforeCritRate: number
  beforeCritDMG: number
  critMatched: boolean
  /** Uncapped panel CR difference, in percentage points. */
  critRateDelta: number
}
export interface MainStatCompareResponse {
  originalValue: number
  targetCritRate: number
  /** Compatibility field: unchanged original build, not an optimized baseline. */
  balancedBaseline: MainStatCompareRow
  rows: MainStatCompareRow[]
  total: number
  evaluations: number
  skipped: number
}

const varying = ['sands','goblet','circlet'] as const
const crit = new Set<SubstatKey>(['critRate_','critDMG_'])
const valueOf=(s:ICachedArtifact['substats'][number])=>s.accurateValue||s.value
const sub=(key:SubstatKey,value:number):ICachedArtifact['substats'][number]=>({key,value,accurateValue:value,rolls:[],efficiency:0})
function tiers(a:ICachedArtifact,key:SubstatKey) {
  const raw=(allStats.art.sub as Record<string,Record<string,readonly number[]>>)[String(a.rarity)]?.[key]??[]
  return raw.map(v=>v*(key.endsWith('_')?100:1))
}
export function averageSubstatRoll(a:ICachedArtifact,key:SubstatKey):number {
  if(a.rarity===5)return {hp:254,hp_:5,atk:16.5,atk_:5,def:19.7,def_:6.2,eleMas:19.8,enerRech_:5.5,critRate_:3.3,critDMG_:6.6}[key]
  if(key==='critDMG_')return 2*averageSubstatRoll(a,'critRate_')
  const ts=tiers(a,key)
  return ts.reduce((a,b)=>a+b,0)/ts.length
}
export function equivalentSubstatRolls(a:ICachedArtifact,key:SubstatKey,value:number) {
  const mean=averageSubstatRoll(a,key)
  return mean>0?value/mean:0
}

/** Directed conversion; CR/CD balancing is a separate theoretical panel adjustment. */
export function replaceMainStatAndResolveConflict(original:ICachedArtifact,main:MainStatKey):ICachedArtifact {
  const artifact={...original,mainStatKey:main,substats:original.substats.filter(s=>s.key&&s.key!==main).map(s=>({...s}))}
  const conflict=original.substats.find(s=>s.key===main)
  if(!conflict)return artifact
  const ordinary=(key:string)=>allSubstatKeys.includes(key as SubstatKey)&&!crit.has(key as SubstatKey)
  const direct=original.slotKey!=='circlet'&&ordinary(original.mainStatKey)&&ordinary(main)
  const destination:SubstatKey=direct?original.mainStatKey as SubstatKey:main==='critDMG_'?'critRate_':'critDMG_'
  const amount=equivalentSubstatRolls(original,conflict.key as SubstatKey,valueOf(conflict))*averageSubstatRoll(original,destination)
  const existing=artifact.substats.find(s=>s.key===destination)
  if(existing){existing.value=valueOf(existing)+amount;existing.accurateValue=existing.value;existing.rolls=[]}
  else artifact.substats.push(sub(destination,amount))
  return artifact
}

/** Exact total-panel conversion, independent of individual artifact roll limits. */
export function matchOriginalCritRate(req:MainStatCompareRequest,artifacts:readonly ICachedArtifact[],target:number,
  shouldCancel:()=>boolean=()=>false
) {
  if(shouldCancel())throw new Error('主词条对比已取消')
  const before=evaluateCharacterBuild({...req,artifacts})
  const beforeCritRate=before.stats.uncappedCritRate_??before.stats.critRate_
  const finalCritAdjustment={critRate_:target-beforeCritRate,critDMG_:2*(beforeCritRate-target)}
  if(shouldCancel())throw new Error('主词条对比已取消')
  const actual=evaluateCharacterBuild({...req,artifacts,finalCritAdjustment})
  const critRate=actual.stats.uncappedCritRate_??actual.stats.critRate_
  if(Math.abs(critRate-target)>1e-8||Math.abs(actual.stats.critDMG_-(before.stats.critDMG_+finalCritAdjustment.critDMG_))>1e-8)
    throw new Error('总面板双暴调整与目标不一致，请检查当前角色的属性转换。')
  return {artifacts:structuredClone(artifacts) as ICachedArtifact[],critRate,finalCritAdjustment,
    beforeCritRate,beforeCritDMG:before.stats.critDMG_,evaluation:actual,evaluations:2}
}

export function compareMainStats(req:MainStatCompareRequest,callbacks:{shouldCancel?:()=>boolean;onProgress?:(done:number,total:number)=>void;reference?:boolean}={}):MainStatCompareResponse {
  const input=req.artifacts
  if(input.length!==5||new Set(input.map(a=>a.slotKey)).size!==5)throw new Error('请先为当前角色配置完整的五件圣遗物。')
  for(const a of input)if(a.substats.length>4||new Set(a.substats.map(s=>s.key)).size!==a.substats.length||a.substats.some(s=>s.key===a.mainStatKey))throw new Error('当前圣遗物存在主副词条冲突或重复副词条，请先修正。')
  const check=()=>{if(callbacks.shouldCancel?.())throw new Error('主词条对比已取消')}
  check()
  const original=evaluateCharacterBuild(req),originalValue=original.targetValue
  let fast:ReturnType<typeof createArtifactComparisonEvaluator>|undefined
  try{
    const compiled=createArtifactComparisonEvaluator(req),value=compiled.score(input).targetValue
    if(Math.abs(value-originalValue)<=Math.max(1e-5,Math.abs(originalValue)*1e-7))fast=compiled
  }catch{ /* Fall back to the full evaluator for unsupported branches. */ }
  const dependencies=fast?.dependencies??createArtifactStatEvaluator(req).dependencies
  const targetCritRate=original.stats.uncappedCritRate_??original.stats.critRate_
  const current=Object.fromEntries(varying.map(slot=>[slot,input.find(a=>a.slotKey===slot)!.mainStatKey])) as MainStatCompareRow['mains']
  const id=(m:MainStatCompareRow['mains'])=>varying.map(s=>m[s]).join('/')
  const canonicalCirclet=crit.has(current.circlet as SubstatKey)?current.circlet:'critRate_'
  const hasCritDependency=dependencies.has('critRate_')||dependencies.has('critDMG_')
  const choices=varying.map(slot=>artSlotMainKeys[slot].filter(key=>
    (dependencies.has(key)||key===current[slot]||(slot==='circlet'&&key===canonicalCirclet&&hasCritDependency))&&
    !(slot==='circlet'&&crit.has(key as SubstatKey)&&key!==canonicalCirclet)))
  const total=choices.reduce((n,keys)=>n*keys.length,1)
  let evaluations=0,done=0,skipped=0
  const solved:{mains:MainStatCompareRow['mains'];value:number;artifacts:ICachedArtifact[];finalCritAdjustment:{critRate_:number;critDMG_:number};beforeCritRate:number;beforeCritDMG:number}[]=[]
  for(const sands of choices[0]!)for(const goblet of choices[1]!)for(const circlet of choices[2]!) {
    check()
    const mains={sands,goblet,circlet}
    if(id(mains)===id(current))solved.push({mains,value:originalValue,artifacts:structuredClone(input) as ICachedArtifact[],finalCritAdjustment:{critRate_:0,critDMG_:0},beforeCritRate:targetCritRate,beforeCritDMG:original.stats.critDMG_})
    else {
      const replaced=input.map(a=>replaceMainStatAndResolveConflict(a,varying.includes(a.slotKey as typeof varying[number])?mains[a.slotKey as typeof varying[number]]:a.mainStatKey))
      let quick:typeof solved[number]|undefined
      if(!callbacks.reference&&fast)try{
        const before=fast.score(replaced)
        const finalCritAdjustment={critRate_:targetCritRate-before.critRate,critDMG_:2*(before.critRate-targetCritRate)}
        const actual=fast.score(replaced,finalCritAdjustment)
        if(Math.abs(actual.critRate-targetCritRate)<=1e-8&&Math.abs(actual.critDMG-(before.critDMG+finalCritAdjustment.critDMG_))<=1e-8)
          quick={mains,value:actual.targetValue,artifacts:replaced,finalCritAdjustment,beforeCritRate:before.critRate,beforeCritDMG:before.critDMG}
      }catch{ /* This combination uses the original full-graph adjustment. */ }
      if(!quick){
        const balanced=matchOriginalCritRate(req,replaced,targetCritRate,callbacks.shouldCancel)
        evaluations+=balanced.evaluations
        solved.push({mains,value:balanced.evaluation.targetValue,artifacts:balanced.artifacts,finalCritAdjustment:balanced.finalCritAdjustment,beforeCritRate:balanced.beforeCritRate,beforeCritDMG:balanced.beforeCritDMG})
      }else solved.push(quick)
    }
    callbacks.onProgress?.(++done,total)
  }
  const baseline=solved.find(r=>id(r.mains)===id(current))!
  const row=(r:typeof baseline):MainStatCompareRow=>{
    check()
    const actual=evaluateCharacterBuild({...req,artifacts:r.artifacts,finalCritAdjustment:r.finalCritAdjustment})
    if(Math.abs(actual.targetValue-r.value)>Math.max(1e-5,Math.abs(r.value)*1e-7))throw new Error('当前角色的配平结果与实时引擎不一致，已停止展示。')
    const cr=actual.stats.uncappedCritRate_??actual.stats.critRate_,deltaPct=originalValue>0?(actual.targetValue/originalValue-1)*100:0
    return {id:id(r.mains),mains:r.mains,value:actual.targetValue,artifacts:r.artifacts,stats:actual.stats,current:id(r.mains)===id(current),finalCritAdjustment:r.finalCritAdjustment,beforeCritRate:r.beforeCritRate,beforeCritDMG:r.beforeCritDMG,
      deltaPct,mainOnlyDeltaPct:deltaPct,meetsER:actual.stats.enerRech_*100>=(req.minimumER??0),critMatched:Math.abs(cr-targetCritRate)<1e-7,critRateDelta:Math.abs(cr-targetCritRate)<1e-10?0:(cr-targetCritRate)*100}
  }
  solved.sort((a,b)=>b.value-a.value||id(a.mains).localeCompare(id(b.mains)))
  return {originalValue,targetCritRate,balancedBaseline:row(baseline),rows:solved.slice(0,10).map(row),total,evaluations,skipped}
}
