import type { GameNamesBundle, ICachedArtifact, UiLocale } from '@giao/go-bridge'
import { getSetName } from './gameDisplay'

export function equipmentSummary(artifacts: readonly ICachedArtifact[], names: GameNamesBundle | null, locale: UiLocale): string {
  if(!artifacts.length)return locale==='chs'?'尚未装备圣遗物':'No artifacts equipped'
  const counts=new Map<string,number>()
  for(const art of artifacts)counts.set(art.setKey,(counts.get(art.setKey)??0)+1)
  const sets=[...counts].filter(([,n])=>n>=2).sort((a,b)=>b[1]-a[1]).map(([key,n])=>`${getSetName(names,key,locale)} ${Math.min(n,4)}${locale==='chs'?'件套':'pc'}`)
  const loose=[...counts.values()].filter(n=>n===1).length
  if(loose)sets.push(locale==='chs'?`${loose}件散件`:`${loose} off‑pieces`)
  return sets.join(' + ')
}
