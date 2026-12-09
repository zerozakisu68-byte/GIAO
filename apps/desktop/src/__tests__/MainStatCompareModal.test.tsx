import React from 'react'
import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react'
import {afterEach,expect,test,vi} from 'vitest'
import type {MainStatCompareRequest,MainStatCompareResponse,MainStatCompareRow} from '@giao/go-bridge'
import {getGameNames} from '@giao/go-bridge'
import fixture from '../../../../packages/go-bridge/src/__tests__/fixtures/durin-go-dark-pyro-cup.json'
import {MainStatCompareModal} from '../components/optimizer/MainStatCompareModal'

afterEach(cleanup)
function setup() {
  const row={id:'current',mains:{sands:'atk_',goblet:'pyro_dmg_',circlet:'critDMG_'},value:1000,deltaPct:0,mainOnlyDeltaPct:0,
    artifacts:fixture.artifacts,stats:{critRate_:0.8,critDMG_:2,enerRech_:1.2},current:true,meetsER:true,finalCritAdjustment:{critRate_:0,critDMG_:0},beforeCritRate:0.8,beforeCritDMG:2,critMatched:true,critRateDelta:0} as unknown as MainStatCompareRow
  const response={originalValue:1000,targetCritRate:0.8,balancedBaseline:row,rows:[{...row,id:'best',mains:{...row.mains,sands:'eleMas'},value:1210,deltaPct:21,mainOnlyDeltaPct:21,current:false}],total:40,evaluations:1000,skipped:0} as MainStatCompareResponse
  const compare=vi.fn().mockResolvedValue(response),cancel=vi.fn().mockResolvedValue(undefined),unsubscribe=vi.fn()
  Object.defineProperty(window,'giao',{configurable:true,value:{compareMainStats:compare,cancelMainStatComparison:cancel,onMainStatProgress:vi.fn().mockReturnValue(unsubscribe)}})
  const base={...fixture,targetTag:{sheet:'Durin',name:'burst_decayDmg'},minimumER:120} as unknown as MainStatCompareRequest
  const props={open:true,base,locale:'chs' as const,gameNames:getGameNames(),onClose:vi.fn()}
  const view=render(<MainStatCompareModal {...props}/>)
  return {...view,compare,cancel,props,response,unsubscribe}
}
test('submits the selected complete build and shows the original CR target, unchanged baseline and adjusted substats',async()=>{
  const {compare,props}=setup()
  fireEvent.click(screen.getByText('开始主词条对比'))
  await screen.findByText('1,210')
  expect(compare).toHaveBeenCalledWith(props.base)
  expect(screen.getByText('当前配装：')).toBeTruthy()
  expect(screen.getByText('当前配装', { selector: '.compare-source-badge', exact: false })).toBeTruthy()
  expect(screen.getByText(/原暴击率（含溢出）：/)).toBeTruthy()
  expect(screen.getByText('80.00%')).toBeTruthy()
  expect(screen.getByText('+21.0%')).toBeTruthy()
  expect(screen.getByText('+0.0%')).toBeTruthy()
  expect(screen.queryByText('相比当前组合配平')).toBeNull()
  fireEvent.click(screen.getByText('展开'))
  expect(screen.getAllByText('原副词条')).toHaveLength(5)
  expect(screen.getAllByText('替换后')).toHaveLength(5)
})
test('clicks inside remain open, backdrop closes and cancels without a late result',async()=>{
  const {compare,cancel,props}=setup()
  let resolve!:(r:MainStatCompareResponse)=>void
  compare.mockImplementation(()=>new Promise(r=>{resolve=r}))
  fireEvent.click(screen.getByRole('dialog'))
  expect(props.onClose).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('开始主词条对比'))
  fireEvent.click(screen.getByTestId('main-stat-backdrop'))
  expect(cancel).toHaveBeenCalledOnce()
  expect(props.onClose).toHaveBeenCalledOnce()
  resolve({originalValue:999999} as MainStatCompareResponse)
  await waitFor(()=>expect(screen.queryByText('999,999')).toBeNull())
})
test('switching context cancels an active comparison and rejects stale completion',async()=>{
  const {compare,cancel,props,rerender}=setup()
  compare.mockImplementation(()=>new Promise(()=>{}))
  fireEvent.click(screen.getByText('开始主词条对比'))
  rerender(<MainStatCompareModal {...props} base={{...props.base,minimumER:150}}/>)
  await waitFor(()=>expect(cancel).toHaveBeenCalledOnce())
  expect(screen.getByText('开始主词条对比')).toBeEnabled()
})

test('gains are green, losses red, neutral values and all CR differences white',async()=>{
  const {compare,response}=setup()
  compare.mockResolvedValue({...response,rows:[response.rows[0],{...response.rows[0]!,id:'loss',value:900,deltaPct:-10},{...response.balancedBaseline,id:'neutral'}]})
  fireEvent.click(screen.getByText('开始主词条对比'))
  await screen.findByText('1,210')
  const rows=screen.getAllByRole('row').slice(1)
  for(const [i,color]of ['text-giao-positive','text-giao-negative','text-giao-text'].entries()){
    const cells=within(rows[i]!).getAllByRole('cell')
    expect(cells[4]).toHaveClass(color)
    expect(cells[5]).toHaveClass(color)
    expect(cells[6]).toHaveClass('text-giao-text')
  }
  expect(screen.queryByText('无法完全配平')).toBeNull()
})


test('English extreme tab explains max-roll search and expanded rebalance rules occupy a separate row',()=>{
 const {props,rerender}=setup()
 expect(screen.getByText('配平与等效换算说明').closest('details')).toHaveClass('open:basis-full','open:order-last')
 Object.assign(window.giao,{onExtremePanelProgress:vi.fn().mockReturnValue(()=>{})})
 rerender(<MainStatCompareModal {...props} locale="en" extremeBase={{live:props.base,optimization:{...props.base,weapon:{...props.base.weapon,id:"w"},allArtifacts:props.base.artifacts},setScope:"equipped"}}/>)
 fireEvent.click(screen.getByRole('button',{name:'Extreme panel'}))
 expect(screen.getByText('Search for the highest target damage with legal max-roll artifacts under your current optimization conditions.')).toBeInTheDocument()
 expect(screen.queryByText('Compare sands, goblet and circlet together, keeping the current team, weapon, buffs and sets.')).not.toBeInTheDocument()
})

test('opened from a result, the modal names that result as its baseline instead of the current build', async () => {
  const { compare, props, rerender } = setup()
  rerender(<MainStatCompareModal {...props} source={{ kind: 'result', rank: 2 }} />)
  expect(screen.getByText(/基准：方案 #2/)).toBeTruthy()
  fireEvent.click(screen.getByText('开始主词条对比'))
  await screen.findByText('1,210')
  expect(compare).toHaveBeenCalledWith(props.base)
  expect(screen.getByText('方案 #2：')).toBeTruthy()
  expect(screen.queryByText('当前配装：')).toBeNull()
})
