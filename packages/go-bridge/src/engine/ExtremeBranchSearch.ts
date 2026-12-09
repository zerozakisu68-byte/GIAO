import { prune, executionStr, type AnyTagFree, type NumTagFree } from '@genshin-optimizer/pando/engine'
import { buildCount } from '@genshin-optimizer/game-opt/solver'
import { runOptimizeWorksChunk, type OptimizeWarmStartInput } from './OptimizerAdapter'
import { foldExtremeChannels } from './ExtremeChannels'
import { coalesceExtremeCandidates } from './ExtremeCoalesce'

type Node=AnyTagFree
type Range={low:number;high:number}

/** Prove monotonicity around one conversion cap before relaxing it upwards. */
function capRelaxations(input:OptimizeWarmStartInput) {
  let selected:{node:Node;value:NumTagFree;cap:NumTagFree;limit:number}|undefined
  const seen=new Set<Node>()
  const visit=(node:Node):void=>{
    if(selected||seen.has(node))return;seen.add(node)
    if(node.op==='sum'&&node.x.some(n=>n.op==='read'&&Object.keys(n.tag).length===1))for(const child of node.x){
      if(child.op!=='min'||child.x.length!==2)continue
      for(const [value,cap]of [[child.x[0]!,child.x[1]!],[child.x[1]!,child.x[0]!]])if(cap.op==='const'&&typeof cap.ex==='number'&&Number.isFinite(cap.ex)&&value.op==='sum'){
        selected={node:child,value,cap,limit:cap.ex};return
      }
    }
    for(const child of [...node.x,...node.br])visit(child)
  }
  visit(input.nodes[0]!)
  if(!selected)return undefined
  const {node:capNode,value,cap,limit}=selected
  const ranges=new Map<Node,Range|undefined>(),readRanges=new Map<string,Range>()
  const interval=(node:Node):Range|undefined=>{
    if(ranges.has(node))return ranges.get(node)
    let result:Range|undefined
    if(node.op==='const'&&typeof node.ex==='number'&&Number.isFinite(node.ex))result={low:node.ex,high:node.ex}
    else if(node.op==='read'&&Object.keys(node.tag).length===1&&typeof node.tag.q==='string'){
      const key=node.tag.q
      if(!readRanges.has(key)){
        let low=0,high=0,magnitude=0
        for(const column of input.candidates){
          if(!column.length)return undefined
          let a=Infinity,b=-Infinity
          for(const candidate of column){const v=Number(candidate[key]??0);if(!Number.isFinite(v))return undefined;a=Math.min(a,v);b=Math.max(b,v)}
          low+=a;high+=b;magnitude+=Math.max(Math.abs(a),Math.abs(b))
        }
        const margin=Number.EPSILON*(magnitude+1)*(input.candidates.length+1)*16
        readRanges.set(key,{low:low-margin,high:high+margin})
      }
      result=readRanges.get(key)
    }else{
      const children=node.x.map(interval)
      if(children.every((r):r is Range=>r!==undefined)){
        if(node.op==='sum')result={low:children.reduce((n,r)=>n+r.low,0),high:children.reduce((n,r)=>n+r.high,0)}
        else if(node.op==='prod')result=children.reduce((a,b)=>{const v=[a.low*b.low,a.low*b.high,a.high*b.low,a.high*b.high];return {low:Math.min(...v),high:Math.max(...v)}},{low:1,high:1})
        else if(node.op==='min')result={low:Math.min(...children.map(r=>r.low)),high:Math.min(...children.map(r=>r.high))}
        else if(node.op==='max')result={low:Math.max(...children.map(r=>r.low)),high:Math.max(...children.map(r=>r.high))}
        else if(node.op==='sumfrac'&&children[0]!.low+children[1]!.low>0){
          const [a,b]=children as [Range,Range]
          const ratios=[a.low/(a.low+b.low),a.low/(a.low+b.high),a.high/(a.high+b.low),a.high/(a.high+b.high)]
          result={low:Math.min(...ratios),high:Math.max(...ratios)}
        }
      }
    }
    if(result&&node.op!=='const'&&node.op!=='read'){
      const magnitude=node.x.reduce((n,child)=>{const r=ranges.get(child);return n+(r?Math.max(Math.abs(r.low),Math.abs(r.high)):0)},0)
      const margin=Number.EPSILON*(magnitude+Math.max(Math.abs(result.low),Math.abs(result.high))+1)*(node.x.length+1)*16
      result={low:result.low-margin,high:result.high+margin}
    }
    ranges.set(node,result);return result
  }
  const has=new Map<Node,boolean>()
  const contains=(node:Node):boolean=>{
    if(has.has(node))return has.get(node)!
    const result=node===capNode||[...node.x,...node.br].some(contains);has.set(node,result);return result
  }
  const increasing=(node:Node):boolean=>{
    if(node===capNode||!contains(node))return true
    if(node.br.some(contains))return false
    if(node.op==='sum'||node.op==='min'||node.op==='max')return node.x.every(increasing)
    if(node.op==='prod')return node.x.every(n=>{const r=interval(n);return r!==undefined&&r.low>=0&&increasing(n)})
    return false
  }
  if(!increasing(input.nodes[0]!))return undefined
  const replace=(node:Node,replacement:Node):Node=>node===capNode?replacement:{...node,x:node.x.map(n=>replace(n,replacement)),br:node.br.map(n=>replace(n,replacement))} as Node
  const {str,names}=executionStr([value],'v',({tag})=>`(stats[${JSON.stringify(tag.q)}]??0)`)
  const evaluate=new Function('stats',`const ${str};return ${names.get(value)};`) as (stats:Record<string,number>)=>number
  const original=input.candidates.map(column=>new Map(column.map(c=>[c.id,c])))
  const inRegion=(ids:string[],capped:boolean)=>{
    const stats:Record<string,number>={}
    ids.forEach((id,i)=>{for(const [key,v]of Object.entries(original[i]!.get(id)!))if(key!=='id'&&typeof v==='number')stats[key]=(stats[key]??0)+v})
    const v=evaluate(stats)
    return Number.isFinite(v)&&(capped?v>=limit:v<=limit)
  }
  return [false,true].map(capped=>({
    input:{...input,nodes:[replace(input.nodes[0]!,capped?cap:value) as NumTagFree,...input.nodes.slice(1)]},
    valid:(ids:string[])=>inRegion(ids,capped),
  }))
}

export function solveExtremeCartesian(input:OptimizeWarmStartInput,callbacks:Parameters<typeof runOptimizeWorksChunk>[1]) {
  const check=()=>{if(callbacks?.shouldCancel?.())throw new Error('极限面板模拟已取消')}
  const solve=(problem:OptimizeWarmStartInput)=>{
    check()
    const folded=foldExtremeChannels(problem,check)
    const pruned=prune(folded.nodes,folded.candidates,'q',[...folded.minimum],1)
    const combined=coalesceExtremeCandidates({nodes:pruned.nodes,minimum:pruned.minimum,candidates:pruned.candidates},check)
    const ids=combined.candidates.map(column=>column.map(c=>c.id)),count=buildCount(combined.candidates)
    const result=runOptimizeWorksChunk({nodes:pruned.nodes,minimum:pruned.minimum,candidates:combined.candidates,works:count?[{ids,count}]:[],topN:1},{
      shouldCancel:callbacks?.shouldCancel,onDelta:callbacks?.onDelta,
      // Relaxation winners are provisional upper bounds, never displayed as damage.
    })
    return {...result,builds:result.builds.map(b=>({...b,ids:combined.expand(b.ids)}))}
  }
  for(const relaxation of capRelaxations(input)??[]){
    const result=solve(relaxation.input)
    if(result.cancelled)return {...result,builds:[]}
    // A legal winner attaining a globally solved upper bound certifies the
    // original optimum. Otherwise continue and ultimately use the original graph.
    if(result.builds[0]&&Number.isFinite(result.builds[0].value)&&relaxation.valid(result.builds[0].ids)){
      callbacks?.onBest?.(result.builds[0]);return result
    }
  }
  const result=solve(input)
  if(result.builds.some(b=>!Number.isFinite(b.value)))throw new Error('当前目标的求解公式返回无效数值，请检查触发条件或更换目标。')
  if(result.builds[0])callbacks?.onBest?.(result.builds[0])
  return result
}
