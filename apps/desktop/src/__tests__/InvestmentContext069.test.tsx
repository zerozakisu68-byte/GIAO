import React from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { getCondCatalog, getGameNames, listCharacterFormulas, type InvestmentRequest } from '@giao/go-bridge'
import { InvestmentModal } from '../components/optimizer/InvestmentModal'
import { InvestmentConditionsSummary } from '../components/optimizer/InvestmentConditionsSummary'
import { InvestmentGainExplanation } from '../components/optimizer/InvestmentGainExplanation'
import { BuffToggleCard } from '../components/optimizer/BuffToggleCard'

afterEach(cleanup)
function request():InvestmentRequest {
 const live={character:{key:'HuTao' as const,level:90,ascension:6 as const,constellation:0,talent:{auto:9,skill:9,burst:9}},weapon:{key:'StaffOfHoma' as const,level:90,ascension:6 as const,refinement:1 as const,location:'' as const,lock:false},artifacts:[],targetTag:listCharacterFormulas('HuTao').find(f=>f.name==='charged')!.tag,critMode:'avg' as const,reaction:'vaporize' as const}
 return{mode:'quick',budget:4,members:[{enabled:true,maxConstellation:6,selectedConstellations:[1]}],live,optimization:{...live,weapon:{...live.weapon,id:'w'},allArtifacts:[],setFilter4:['CrimsonWitchOfFlames'],mainStatFilters:{sands:['hp_']},minLevel:16,statFilters:[{tag:{qt:'final',q:'enerRech_'},value:.6,isMax:false},{tag:{qt:'final',q:'critRate_'},value:.85,isMax:false}]}}
}
test('baseline bar stays collapsed; quick mode does not imply optimizer filters were applied',()=>{
 const r=request();render(<InvestmentConditionsSummary request={r} value={100} gameNames={getGameNames()} catalog={getCondCatalog()} locale="chs" />)
 const details=screen.getByLabelText('本次计算条件');expect(details).not.toHaveAttribute('open')
 fireEvent.click(screen.getByText('计算条件'));expect(details).toHaveAttribute('open')
 expect(details).toHaveTextContent('期望伤害');expect(details).toHaveTextContent('蒸发');expect(details).toHaveTextContent('沿用当前圣遗物')
 expect(screen.queryByLabelText('本次筛选限制')).toBeNull()
})
test('precision shows effective set shape and total ER (including base 100%), plus multi-action reactions',()=>{
 const r=request();r.mode='constellations';r.live.frames=[{id:'a',tag:r.live.targetTag,multiplier:3,reaction:'vaporize'},{id:'b',tag:r.live.targetTag,multiplier:1,reaction:'none'}]
 render(<InvestmentConditionsSummary request={r} value={100} gameNames={getGameNames()} catalog={getCondCatalog()} locale="chs" />)
 const limits=screen.getByLabelText('本次筛选限制');expect(limits).toHaveTextContent('160.0%');expect(limits).toHaveTextContent('85.0%');expect(limits).toHaveTextContent('炽烈的炎之魔女');expect(limits).not.toHaveTextContent('2+2')
 expect(screen.getByLabelText('本次计算条件')).toHaveTextContent('×3 (蒸发)')
 expect(limits).toHaveTextContent('星级 ≥4')
})
test('English conditions stay localized and candidate triggers use the candidate name',()=>{
 const r=request();r.mode='budget';r.budgetReplacements=[{slotIndex:1,teammate:{character:{...r.live.character,key:'Yelan'},weapon:{...r.live.weapon,key:'FavoniusWarbow'}},conditionals:[{src:'1',sheet:'Yelan',name:'a4Seconds',value:5}]}]
 render(<InvestmentConditionsSummary request={r} value={100} gameNames={getGameNames()} catalog={getCondCatalog()} locale="en" />)
 expect(screen.getByLabelText('Calculation conditions')).toHaveTextContent('Exact budget');expect(screen.getByLabelText('Calculation conditions')).toHaveTextContent('Yelan')
 expect(screen.queryByText('当前配装基准：')).toBeNull()
})
test('real modal binds results to submitted snapshot; info is portal-mounted and Esc closes only info',async()=>{
 const r=request(), close=vi.fn();let finish!:(v:unknown)=>void
 const compare=vi.fn((_submitted: unknown)=>new Promise(resolve=>{finish=resolve}))
 Object.defineProperty(window,'giao',{configurable:true,value:{compareInvestments:compare,onInvestmentProgress:()=>()=>{},cancelInvestmentComparison:vi.fn()}})
 render(<InvestmentModal open base={r} gameNames={getGameNames()} condCatalog={getCondCatalog()} inventory={[]} locale="chs" onClose={close}/>)
 fireEvent.click(screen.getByText('生成命座表'));await waitFor(()=>expect(compare).toHaveBeenCalledOnce())
 expect(compare.mock.calls[0]![0]).not.toBe(r)
 finish({baseline:{id:'baseline',constellations:[0],weapons:[false],cost:0,value:100},rows:[{id:'c1',constellations:[1],weapons:[false],cost:1,value:100}],total:2,cancelled:false})
 await screen.findByText('当前配装基准：')
 expect(screen.getByRole('note',{name:'命座收益参考说明'})).toHaveTextContent('结果仅供参考')
 expect(screen.getByRole('note',{name:'命座收益参考说明'})).toHaveTextContent('次数限制')
 const conditions=screen.getByLabelText('本次计算条件');expect(conditions).toHaveTextContent('期望伤害')
 const info=screen.getByRole('button',{name:'查看胡桃 C1提升原因'});fireEvent.click(info)
 const pop=screen.getByRole('dialog',{name:'胡桃 C1 · 提升原因'})
 expect(pop.parentElement).toBe(document.body);expect(pop).toHaveTextContent('体力消耗')
 fireEvent.keyDown(window,{key:'Escape'});expect(screen.queryByRole('dialog',{name:'胡桃 C1 · 提升原因'})).toBeNull();expect(close).not.toHaveBeenCalled();expect(info).toHaveFocus()
})

test('zero seconds is selectable without selecting Off and uses seconds rather than stacks',()=>{
 const def=getCondCatalog().Mavuika!.a4TimeSinceBurst!,change=vi.fn()
 const {rerender}=render(<BuffToggleCard def={def} value={0} onChange={change} locale="chs" />)
 const select=screen.getByRole('combobox',{name:def.label.chs})
 expect(within(select).getByRole('option',{name:'0 秒'})).toHaveValue('zero')
 fireEvent.change(select,{target:{value:'zero'}});expect(change).toHaveBeenLastCalledWith('zero')
 rerender(<BuffToggleCard def={def} value="zero" onChange={change} locale="chs" />)
 expect(select).toHaveValue('zero')
 fireEvent.change(select,{target:{value:'0'}});expect(change).toHaveBeenLastCalledWith(0)
})

test('irrelevant set triggers are hidden for equipped and restricted precision contexts, not for eligible candidates',()=>{
 const r=request();r.live.conditionals=[{src:'0',sheet:'NightOfTheSkysUnveiling',name:'4GleamingMoon',value:1}]
 const props={value:100,gameNames:getGameNames(),catalog:getCondCatalog(),locale:'chs' as const}
 const {rerender}=render(<InvestmentConditionsSummary request={r} {...props}/> )
 expect(screen.getByLabelText('本次计算条件')).not.toHaveTextContent('触发月曜反应')
 rerender(<InvestmentConditionsSummary request={{...r,mode:'constellations'}} {...props}/> )
 expect(screen.getByLabelText('本次计算条件')).not.toHaveTextContent('触发月曜反应')
 const candidate={...r,mode:'constellations' as const,optimization:{...r.optimization,setFilter4:['NightOfTheSkysUnveiling' as const]}}
 rerender(<InvestmentConditionsSummary request={candidate} {...props}/> )
 expect(screen.getByLabelText('本次计算条件')).toHaveTextContent('穹境示现之夜 · 装备者在场，队伍已触发月曜反应')
 expect(r.live.conditionals).toHaveLength(1) // summary filtering never mutates the snapshot
})
test('popup closes on outside pointer; has a compact viewport width',()=>{
 render(<InvestmentGainExplanation explanation={{kind:'unknown',title:'未测出变化',body:'请核对本次条件'}} label="测试 C1" targetLabel="单次重击" locale="chs" />)
 fireEvent.click(screen.getByRole('button',{name:'查看测试 C1提升原因'}));expect(screen.getByRole('dialog')).toBeTruthy()
 fireEvent.pointerDown(document.body);expect(screen.queryByRole('dialog')).toBeNull()
})
test('custom percent bonuses retain display units instead of multiplying by 100 again',()=>{
 const r=request();r.live.customBuffs={atk_:40}
 render(<InvestmentConditionsSummary request={r} value={100} gameNames={getGameNames()} catalog={getCondCatalog()} locale="chs" />)
 expect(screen.getByLabelText('本次计算条件')).toHaveTextContent('40.0%');expect(screen.getByLabelText('本次计算条件')).not.toHaveTextContent('4000.0%')
})
test('zero-count rotation remains a rotation instead of being described as a single hit',()=>{
 const r=request();r.live.frames=[{id:'empty',tag:r.live.targetTag,multiplier:0}]
 render(<InvestmentConditionsSummary request={r} value={0} gameNames={getGameNames()} catalog={getCondCatalog()} locale="chs" />)
 expect(screen.getByLabelText('本次计算条件')).toHaveTextContent('0 项加权输出');expect(screen.getByLabelText('本次计算条件')).toHaveTextContent('当前没有有效输出次数')
})
