import { expect,test } from 'vitest'
import { sum,prod,min,read,executionStr,type NumTagFree } from '@genshin-optimizer/pando/engine'
import { foldExtremeChannels } from '../engine/ExtremeChannels'
import { solveExtremeCartesian } from '../engine/ExtremeBranchSearch'
import type { OptimizeWarmStartInput } from '../index'

const q=(key:string)=>read({q:key},undefined) as NumTagFree
function evaluator(nodes:NumTagFree[]) {
  const {str,names}=executionStr(nodes,'v',({tag})=>`(s[${JSON.stringify(tag.q)}]??0)`)
  return new Function('s',`const ${str};return [${nodes.map(n=>names.get(n)).join(',')}];`) as (s:Record<string,number>)=>number[]
}
function enumerate(input:OptimizeWarmStartInput) {
  const run=evaluator(input.nodes),out:Array<{ids:string[];values:number[]}>=[]
  const visit=(depth:number,stats:Record<string,number>,ids:string[])=>{
    if(depth===input.candidates.length){out.push({ids,values:run(stats)});return}
    for(const c of input.candidates[depth]!){const next={...stats};for(const [key,v]of Object.entries(c))if(key!=='id'&&typeof v==='number')next[key]=(next[key]??0)+v;visit(depth+1,next,[...ids,c.id])}
  }
  visit(0,{},[]);return out
}

test('folding retains shared constraint reads, duplicate sum terms, signed channels and every Cartesian value',()=>{
  const input={nodes:[prod(sum(q('a'),q('b'),q('a')),sum(1,q('c'))),prod(-1,sum(q('a'),q('b')))],minimum:[-Infinity,-100],
    candidates:[[{id:'w',a:1,b:-2,c:0}],[{id:'one',a:2,b:5,c:1},{id:'two',a:4,b:2,c:3}],[{id:'three',a:-1,b:2,c:2},{id:'four',a:3,b:4,c:1}]]} as unknown as OptimizeWarmStartInput
  const before=JSON.stringify(input),folded=foldExtremeChannels(input)
  expect(enumerate(folded)).toEqual(enumerate(input))
  expect(JSON.stringify(input)).toBe(before)
})

test('a cap near its numerical boundary stays intact; folding is cancellable',()=>{
  const input={nodes:[min(sum(100,q('a')),100)],minimum:[-Infinity],candidates:[[{id:'w',a:5e-10}]]} as unknown as OptimizeWarmStartInput
  expect(foldExtremeChannels(input)).toBe(input)
  const large={...input,candidates:[Array.from({length:300},(_,i)=>({id:String(i),a:i,b:1}))],nodes:[sum(q('a'),q('b'))]} as unknown as OptimizeWarmStartInput
  expect(()=>foldExtremeChannels(large,()=>{throw new Error('cancel')})).toThrow('cancel')
})

for(const [name,columns,negative]of [
  ['uncapped certificate',[[{hp:4,atk:3},{hp:1,atk:1}]],false],
  ['capped certificate',[[{hp:20,atk:10},{hp:10,atk:0}]],false],
  ['both relaxed winners invalid, exact fallback',[[{hp:8,atk:0},{hp:1,atk:5}]],false],
  ['negative outer factor declines relaxation',[[{hp:8,atk:0},{hp:1,atk:5}]],true],
] as const)test(name,()=>{
  const target=prod(negative?-1:1,sum(q('atk'),min(sum(q('hp'),0),5)))
  const input={nodes:[target],minimum:[-Infinity],candidates:[[{id:'w'}],...columns.map((col,i)=>col.map((c,j)=>({...c,id:`${i}:${j}`})))]} as unknown as OptimizeWarmStartInput
  const expected=enumerate(input).sort((a,b)=>b.values[0]!-a.values[0]!)[0]!
  const reported:number[]=[]
  const actual=solveExtremeCartesian(input,{onBest:b=>reported.push(b.value)})
  expect(actual.builds[0]!.value).toBeCloseTo(expected.values[0]!,10)
  expect(enumerate(input).find(r=>r.ids.join('|')===actual.builds[0]!.ids.join('|'))!.values[0]).toBeCloseTo(expected.values[0]!,10)
  expect(reported.every(v=>v<=expected.values[0]!+1e-8)).toBe(true)
})

test('fixed-seed exhaustive cases preserve caps and both lower and upper constraints',()=>{
  let seed=123456
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return (seed>>>0)%11}
  for(let trial=0;trial<40;trial++){
    const target=prod(sum(q('atk'),min(sum(1,q('hp')),7)),sum(1,q('crit')))
    const nodes=[target,q('hp'),prod(-1,q('crit'))]
    const input={nodes,minimum:[-Infinity,trial%5,-(trial%4+3)],candidates:[[{id:'w'}],...Array.from({length:3},(_,i)=>Array.from({length:3},(_,j)=>({id:`${i}:${j}`,hp:random(),atk:random(),crit:random()})))]} as unknown as OptimizeWarmStartInput
    const expected=enumerate(input).filter(r=>r.values.every((v,i)=>v>=input.minimum[i]!)).sort((a,b)=>b.values[0]!-a.values[0]!)[0]
    const actual=solveExtremeCartesian(input,{})
    if(!expected)expect(actual.builds).toHaveLength(0)
    else expect(actual.builds[0]!.value).toBeCloseTo(expected.values[0]!,9)
  }
})
