import type { OptimizeWarmStartInput } from './OptimizerAdapter'
import type { AnyTagFree } from '@genshin-optimizer/pando/engine'

type Node = AnyTagFree

/** Merge channels under the same addition. Channels used elsewhere are retained
 * for those other objective/constraint reads. This changes
 * the coordinate system, never the Cartesian candidate space or artifact IDs. */
export function foldExtremeChannels(input: OptimizeWarmStartInput, check: () => void = () => {}): OptimizeWarmStartInput {
  let changed = false, ticks = 0
  const pureKey = (n: Node): string | undefined => n.op === 'read' && Object.keys(n.tag).length === 1 && typeof n.tag.q === 'string'
    && n.x.length === 0 && n.br.length === 0 && n.ex === undefined ? n.tag.q : undefined
  const maxima = new Map<string, number>()
  const upper = (n: Node): number | undefined => {
    if(n.op==='const')return typeof n.ex==='number'&&Number.isFinite(n.ex)?n.ex:undefined
    const key=pureKey(n)
    if(key){
      if(!maxima.has(key)) {
        let total=0,magnitude=0
        for(const column of input.candidates){
          if(!column.length)return undefined
          let maximum=-Infinity
          for(const candidate of column){const value=Number(candidate[key]??0);if(!Number.isFinite(value))return undefined;maximum=Math.max(maximum,value)}
          total+=maximum;magnitude+=Math.abs(maximum)
        }
        // Round outward: an uncertain cap boundary remains a min node.
        maxima.set(key,total+Number.EPSILON*(magnitude+1)*(input.candidates.length+1)*8)
      }
      return maxima.get(key)
    }
    if(n.op!=='sum')return undefined
    let total=0,magnitude=0
    for(const child of n.x){const value=upper(child);if(value===undefined)return undefined;total+=value;magnitude+=Math.abs(value)}
    return total+Number.EPSILON*(magnitude+1)*(n.x.length+1)*8
  }
  const flattened = new Map<Node,Node>()
  const flatten = (n: Node): Node => {
    if(++ticks%256===0)check()
    const old=flattened.get(n);if(old)return old
    let x:Node[]=n.x.map(flatten),br:Node[]=n.br.map(flatten)
    if(n.op==='sum')x=x.flatMap<Node>(child=>child.op==='sum'?child.x:[child])
    let result={...n,x,br} as Node
    if(result.op==='min'&&result.x.length===2){
      const [a,b]=result.x
      for(const [value,cap]of [[a!,b!],[b!,a!]]){
        if(cap.op!=='const'||typeof cap.ex!=='number'||!Number.isFinite(cap.ex))continue
        const maximum=upper(value)
        if(maximum!==undefined&&maximum<=cap.ex){result=value;changed=true;break}
      }
    }
    flattened.set(n,result);return result
  }
  const roots=input.nodes.map(flatten)
  const groups:Array<{key:string;members:string[]}>=[]
  const usedKeys=new Set(input.candidates.flatMap(column=>column.flatMap(c=>Object.keys(c))))
  const originalKeys=new Set(usedKeys)
  const rewritten=new Map<Node,Node>()
  const rewrite=(n:Node):Node=>{
    const old=rewritten.get(n);if(old)return old
    let x=n.x.map(rewrite)
    if(n.op==='sum'){
      const members=x.map(pureKey).filter((key):key is string=>key!==undefined&&originalKeys.has(key))
      if(members.length>=2){
        let key=`giaoMerged${groups.length}`
        while(usedKeys.has(key))key+='_'
        usedKeys.add(key);groups.push({key,members});changed=true
        const keys=new Set(members);let inserted=false
        x=x.flatMap(child=>{
          const member=pureKey(child)
          if(!member||!keys.has(member))return [child]
          if(inserted)return []
          inserted=true;return [{op:'read',tag:{q:key},x:[],br:[]} as Node]
        })
      }
    }
    const result={...n,x,br:n.br.map(rewrite)} as Node
    rewritten.set(n,result);return result
  }
  const nodes=roots.map(rewrite) as OptimizeWarmStartInput['nodes']
  if(!changed)return input
  const retained=new Set<string>(),visited=new Set<Node>()
  const collect=(n:Node):void=>{
    if(visited.has(n))return;visited.add(n)
    if(n.op==='read'&&typeof n.tag.q==='string')retained.add(n.tag.q)
    for(const child of [...n.x,...n.br])collect(child)
  }
  nodes.forEach(collect)
  const candidates=input.candidates.map(column=>column.map(candidate=>{
    if(++ticks%256===0)check()
    const next={...candidate}
    for(const {key,members}of groups){
      next[key]=members.reduce((value,member)=>value+Number(candidate[member]??0),0)
      for(const member of members)if(!retained.has(member))delete next[member]
    }
    return next
  }))
  return {nodes,minimum:[...input.minimum],candidates}
}
