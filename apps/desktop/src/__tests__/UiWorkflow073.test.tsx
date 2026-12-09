import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { getCondCatalog, getGameNames, type MultiOptFrameBreakdown, type SavedMultiOptFrame } from '@giao/go-bridge'
import { TeamBuffFilter } from '../components/optimizer/TeamBuffFilter'
import { BuffToggleCard } from '../components/optimizer/BuffToggleCard'
import { ScrollReactionSelector } from '../components/optimizer/ScrollReactionSelector'
import { DurinReactionSelector } from '../components/optimizer/DurinReactionSelector'
import { InvestmentSetupSummary } from '../components/optimizer/InvestmentSetupSummary'
import { InvestmentModal } from '../components/optimizer/InvestmentModal'
import { MultiOptEditor } from '../components/optimizer/MultiOptEditor'

afterEach(cleanup)

test('enabled filter uses actual card states, preserves zero-valued options and locked cards, and never writes conditions', async () => {
  const defs = getCondCatalog(), change = vi.fn()
  const content = <><BuffToggleCard def={defs.NoblesseOblige!.set4!} value={1} onChange={change} locale="chs" /><BuffToggleCard def={defs.Skirk!.burstVoidAbsorb!} value="zero" onChange={change} locale="chs" /><BuffToggleCard def={defs.Bennett!.activeInArea!} value="activeInArea" lockedReason="需突破" onChange={change} locale="chs" /></>
  const {container,rerender}=render(<TeamBuffFilter identityKey="slot1:a" locale="chs">{content}</TeamBuffFilter>)
  await screen.findByText('已开启 2/3')
  const cards=Array.from(container.querySelectorAll('[data-buff-filter-item]'))
  expect(cards.map(c=>c.getAttribute('data-buff-active'))).toEqual(['true','true','false'])
  fireEvent.click(screen.getByText('仅已开启'))
  expect(container.querySelector('.team-buff-filter')).toHaveAttribute('data-buff-view','active')
  expect(Array.from(container.querySelectorAll('[data-buff-filter-item]'))).toEqual(cards)
  expect(change).not.toHaveBeenCalled()
  rerender(<TeamBuffFilter identityKey="slot1:b" locale="chs">{content}</TeamBuffFilter>)
  expect(container.querySelector('.team-buff-filter')).toHaveAttribute('data-buff-view','all')
  expect(change).not.toHaveBeenCalled()
})

test('empty enabled view offers recovery without removing inactive controls', async()=>{
  const def=getCondCatalog().NoblesseOblige!.set4!,change=vi.fn()
  const {container}=render(<TeamBuffFilter identityKey="empty" locale="chs"><BuffToggleCard def={def} value={0} onChange={change} locale="chs" /></TeamBuffFilter>)
  await screen.findByText('已开启 0/1');fireEvent.click(screen.getByText('仅已开启'))
  expect(screen.getByRole('status')).toHaveTextContent('切回「全部」')
  expect(container.querySelector('.team-buff-filter-content')).toHaveAttribute('hidden')
  expect(container.querySelector('[data-buff-filter-item]')).toBeInTheDocument()
  fireEvent.click(screen.getByText('全部'));expect(container.querySelector('.team-buff-filter-content')).not.toHaveAttribute('hidden')
  expect(change).not.toHaveBeenCalled()
})

test('reaction selectors expose their real selected state to display filters without changing values',()=>{
  const change=vi.fn(),{container,rerender}=render(<ScrollReactionSelector locale="chs" ownerElement="geo" getValue={name=>name==='react_pyro'?1:0} onChange={change}/>)
  expect(container.querySelector('[data-buff-filter-item]')).toHaveAttribute('data-buff-active','true')
  rerender(<DurinReactionSelector locale="chs" constellation={0} getValue={()=>0} onChange={change}/>)
  expect(container.querySelector('[data-buff-filter-item]')).toHaveAttribute('data-buff-active','false')
  expect(change).not.toHaveBeenCalled()
})

test('comparison summary distinguishes scope, exact budget, selected positions, candidates and refinement',()=>{
  const {rerender}=render(<InvestmentSetupSummary mode="budget" budget={8} scope="two" positions={['夜兰','钟离']} candidates={2} candidateNames={['枫原万叶','芙宁娜']} compareRefinements maxRefinement={5} reoptimize locale="chs" />)
  const summary=screen.getByLabelText('本次比较摘要')
  for(const text of ['恰好 8 金','换2人','夜兰 / 钟离','2 · 枫原万叶 / 芙宁娜','最高 R5'])expect(within(summary).getByText(text)).toBeInTheDocument()
  rerender(<InvestmentSetupSummary mode="replace" budget={8} scope="all" positions={[]} candidates={0} candidateNames={[]} compareRefinements={false} maxRefinement={2} reoptimize={false} locale="en" />)
  expect(screen.queryByText('Budget')).toBeNull();expect(screen.getByText('All teammate slots')).toBeInTheDocument();expect(screen.getByText('Keep current build')).toBeInTheDocument()
})

test('compact budget settings preserve choices and submit the same exact-budget policy to the engine',async()=>{
  const compare=vi.fn().mockResolvedValue({baseline:{id:'baseline',constellations:[0],weapons:[false],cost:0,value:100},rows:[],cancelled:false,total:1})
  Object.defineProperty(window,'giao',{configurable:true,value:{compareInvestments:compare,cancelInvestmentComparison:vi.fn().mockResolvedValue(undefined),onInvestmentProgress:()=>()=>{}}})
  const live={character:{key:'HuTao',level:90,ascension:6,constellation:0,talent:{auto:9,skill:9,burst:9}},weapon:{key:'FavoniusLance',level:90,ascension:6,refinement:1,location:'',lock:false},artifacts:[],targetTag:{et:'own',qt:'formula',q:'dmg',sheet:'HuTao',move:'charged',name:'charged'}}
  render(<InvestmentModal open base={{live,optimization:{...live,weapon:{...live.weapon,id:'w'},allArtifacts:[],minLevel:16}} as never} gameNames={getGameNames()} condCatalog={getCondCatalog()} locale="chs" inventory={[]} onClose={vi.fn()}/>)
  fireEvent.click(screen.getByText('金数分配'));fireEvent.change(screen.getByLabelText('金数预算'),{target:{value:'6'}})
  expect(screen.getByLabelText('金数预算')).toHaveValue(6)
  expect(screen.queryByLabelText('本次比较摘要')).toBeNull()
  fireEvent.click(screen.getByText('开始完整精算'));await waitFor(()=>expect(compare).toHaveBeenCalledOnce())
  expect(compare.mock.calls[0]![0]).toMatchObject({mode:'budget',budget:6,standardWeaponsFree:true,live,optimization:{minLevel:16}})
})

const frames:SavedMultiOptFrame[]=[{id:'one',formulaId:'HuTao:charged:dmg',label:'重击伤害',multiplier:2,reaction:'none'},{id:'two',formulaId:'HuTao:burst:dmg',label:'元素爆发伤害',multiplier:1,reaction:'vaporize'}]
const breakdown:MultiOptFrameBreakdown[]=[{id:'one',label:'重击伤害',multiplier:2,reaction:'none',singleHit:10,totalHit:20,sharePercent:40},{id:'two',label:'元素爆发伤害',multiplier:1,reaction:'vaporize',singleHit:30,totalHit:30,sharePercent:60}]
function multiProps(){return {locale:'chs' as const,charKey:'HuTao' as const,gameNames:getGameNames(),targetMode:'multi' as const,onTargetModeChange:vi.fn(),selectedFormula:null,onOpenSingleFormulaPicker:vi.fn(),reaction:'none' as const,onReactionChange:vi.fn(),critMode:'avg' as const,onCritModeChange:vi.fn(),frames,breakdown,formulas:[],onFramesChange:vi.fn(),onPickFormulaForFrame:vi.fn(),enemyLevel:100,enemyRes:10,enemyDefRed_:0,enemyDefIgn_:0,onEnemyLevelChange:vi.fn(),onEnemyResChange:vi.fn(),onEnemyDefRedChange:vi.fn(),onEnemyDefIgnChange:vi.fn()}}

test('rotation total uses exact returned damage and invalidates stale damage while preserving frame edits',()=>{
  const props=multiProps(),view=render(<MultiOptEditor {...props}/>),summary=screen.getByLabelText('循环摘要')
  expect(within(summary).getByText('50')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('第1段次数'),{target:{value:'4'}})
  const next=props.onFramesChange.mock.calls[0]![0] as SavedMultiOptFrame[]
  expect(next).toEqual([{...frames[0],multiplier:4},frames[1]])
  view.rerender(<MultiOptEditor {...props} frames={next}/>);expect(within(summary).getByText('待更新')).toBeInTheDocument()
  view.rerender(<MultiOptEditor {...props} frames={next} breakdown={[{...breakdown[0]!,multiplier:4,totalHit:40},breakdown[1]!]}/>);expect(within(summary).getByText('70')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('第2段反应'),{target:{value:'none'}})
  expect(props.onFramesChange).toHaveBeenLastCalledWith([next[0],{...next[1],reaction:'none'}])
})

test('rotation row copy and delete preserve original formula, reaction, multiplier and order',()=>{
  const props=multiProps(),view=render(<MultiOptEditor {...props}/>)
  fireEvent.click(screen.getByRole('button',{name:'复制第1段'}))
  const next=props.onFramesChange.mock.calls[0]![0] as SavedMultiOptFrame[]
  expect(next).toHaveLength(3);expect(next[0]).toEqual(frames[0]);expect(next[2]).toEqual(frames[1]);expect(next[1]).toMatchObject({...frames[0],id:expect.any(String)});expect(next[1]!.id).not.toBe(frames[0]!.id)
  view.rerender(<MultiOptEditor {...props} frames={next}/>)
  fireEvent.click(screen.getByRole('button',{name:'删除第2段'}));expect(props.onFramesChange).toHaveBeenLastCalledWith(frames)
  view.rerender(<MultiOptEditor {...props}/>)
  expect(screen.getByTitle('重击伤害')).toBeInTheDocument()
})
