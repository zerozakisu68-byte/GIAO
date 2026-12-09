import React from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { getGameNames, type ICachedArtifact } from '@giao/go-bridge'
import { EquipmentDetailsModal } from '../components/optimizer/EquipmentDetailsModal'
import fixture from '../../../../packages/go-bridge/src/__tests__/fixtures/durin-go-dark-pyro-cup.json'
afterEach(cleanup)
const current={...fixture.artifacts[0],id:'current',slotKey:'flower',location:'Noelle'} as unknown as ICachedArtifact
const other={...current,id:'other',setKey:'GildedDreams',location:'RaidenShogun'} as ICachedArtifact
const props={open:true,locale:'chs' as const,gameNames:getGameNames(),charKey:'Noelle',artifacts:[current],allArtifacts:[current,other,{...current,id:'plume',slotKey:'plume'} as ICachedArtifact],onClose:vi.fn()}

test('clicking equipped or empty slots opens only same-slot pieces and selecting a piece commits its identity',async()=>{
 const replace=vi.fn().mockResolvedValue(undefined)
 render(<EquipmentDetailsModal {...props} onReplace={replace}/>)
 fireEvent.click(screen.getByRole('button',{name:'更换生之花'}))
 expect(screen.queryByRole('button',{name:/装备 .*plume/})).not.toBeInTheDocument()
 expect(screen.getByRole('button',{name:/装备 .*current/})).toBeDisabled()
 fireEvent.change(screen.getByLabelText('替换穿戴状态'),{target:{value:'bag'}})
 expect(screen.getByText('没有符合筛选的圣遗物，试试放宽条件。')).toBeInTheDocument()
 fireEvent.change(screen.getByLabelText('替换穿戴状态'),{target:{value:'all'}})
 fireEvent.change(screen.getByLabelText('搜索圣遗物套装'),{target:{value:'饰金'}})
 expect(screen.queryByRole('button',{name:/装备 .*current/})).not.toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:/装备 .*other/}))
 await waitFor(()=>expect(replace).toHaveBeenCalledWith('flower','other'))
 await screen.findByRole('button',{name:'更换死之羽'})
 fireEvent.click(screen.getByRole('button',{name:'更换死之羽'}))
 expect(screen.getByRole('button',{name:/装备 .*plume/})).toBeEnabled()
})

test('failed writes retain the picker for retry; busy writes block duplicate actions and Escape only backs out one level',async()=>{
 let finish!:(value:unknown)=>void
 const replace=vi.fn().mockRejectedValueOnce(new Error('存档已变化')).mockImplementation(()=>new Promise(resolve=>{finish=resolve}))
 const close=vi.fn()
 render(<EquipmentDetailsModal {...props} onReplace={replace} onClose={close}/>)
 fireEvent.click(screen.getByRole('button',{name:'更换生之花'}))
 fireEvent.click(screen.getByRole('button',{name:/装备 .*other/}))
 expect(await screen.findByRole('alert')).toHaveTextContent('存档已变化')
 fireEvent.click(screen.getByRole('button',{name:/装备 .*other/}))
 expect(screen.getByRole('button',{name:/装备 .*other/})).toBeDisabled()
 fireEvent.keyDown(window,{key:'Escape'})
 expect(close).not.toHaveBeenCalled()
 finish(undefined)
 await screen.findByRole('button',{name:'更换生之花'})
 fireEvent.click(screen.getByRole('button',{name:'更换生之花'}))
 fireEvent.keyDown(window,{key:'Escape'})
 expect(close).not.toHaveBeenCalled()
 expect(screen.getByRole('button',{name:'更换生之花'})).toBeInTheDocument()
 fireEvent.keyDown(window,{key:'Escape'})
 expect(close).toHaveBeenCalledOnce()
 expect(replace).toHaveBeenCalledTimes(2)
})

test('main stat and level filters search the entire inventory and render bounded batches',()=>{
 const goblets=Array.from({length:80},(_,i)=>({...other,id:`cup_${i}`,slotKey:'goblet',mainStatKey:i===79?'pyro_dmg_':'atk_',level:i===79?20:0})) as ICachedArtifact[]
 render(<EquipmentDetailsModal {...props} allArtifacts={goblets} onReplace={vi.fn()}/>)
 fireEvent.click(screen.getByRole('button',{name:'更换空之杯'}))
 expect(screen.getAllByRole('button',{name:/装备 /})).toHaveLength(60)
 fireEvent.change(screen.getByLabelText('替换主词条筛选'),{target:{value:'pyro_dmg_'}})
 fireEvent.change(screen.getByLabelText('替换最低等级'),{target:{value:'20'}})
 expect(screen.getAllByRole('button',{name:/装备 /})).toHaveLength(1)
 expect(screen.getByText('46.6%')).toBeInTheDocument()
})


test('icon set picker supports OR sets combined with AND substats, tags and complete clear',()=>{
 const sub=(key:string)=>({key,value:6})
 const make=(id:string,setKey:string,keys:string[])=>({...other,id,setKey,slotKey:'sands',mainStatKey:'atk_',substats:keys.map(sub)}) as ICachedArtifact
 const candidates=[make('a','GildedDreams',['critRate_','critDMG_','eleMas']),make('b','EmblemOfSeveredFate',['critRate_','critDMG_']),make('c','GoldenTroupe',['critRate_']),make('d','GildedDreams',['critDMG_'])]
 render(<EquipmentDetailsModal {...props} allArtifacts={candidates} onReplace={vi.fn()}/>)
 fireEvent.click(screen.getByRole('button',{name:'更换时之沙'}))
 fireEvent.click(screen.getByRole('button',{name:'选择替换套装'}))
 fireEvent.click(screen.getByRole('button',{name:/饰金之梦.*库内/}))
 fireEvent.click(screen.getByRole('button',{name:/绝缘之旗印.*库内/}))
 fireEvent.click(screen.getByRole('button',{name:'完成 (2 套)'}))
 expect(screen.getAllByRole('button',{name:/装备 /})).toHaveLength(3)
 fireEvent.click(screen.getByRole('button',{name:'包含副词条 暴击率'}))
 fireEvent.click(screen.getByRole('button',{name:'包含副词条 暴击伤害'}))
 expect(screen.getAllByRole('button',{name:/装备 /})).toHaveLength(2)
 fireEvent.click(screen.getByRole('button',{name:'包含副词条 元素精通'}))
 expect(screen.getAllByRole('button',{name:/装备 /})).toHaveLength(1)
 fireEvent.click(screen.getByRole('button',{name:'移除套装 饰金之梦'}))
 expect(screen.getByText('没有符合筛选的圣遗物，试试放宽条件。')).toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'清空筛选'}))
 expect(screen.getAllByRole('button',{name:/装备 /})).toHaveLength(4)
 expect(screen.getByRole('button',{name:'包含副词条 暴击率'})).toHaveAttribute('aria-pressed','false')
})

test('main/substat conflicts are explained and a set overlay dismissal preserves the equipment viewer',()=>{
 const candidate={...other,slotKey:'goblet',mainStatKey:'atk_',substats:[{key:'atk_',value:5},{key:'critRate_',value:6}]} as ICachedArtifact
 const close=vi.fn()
 render(<EquipmentDetailsModal {...props} allArtifacts={[candidate]} onReplace={vi.fn()} onClose={close}/>)
 fireEvent.click(screen.getByRole('button',{name:'更换空之杯'}))
 fireEvent.click(screen.getByRole('button',{name:'包含副词条 攻击力%'}))
 fireEvent.change(screen.getByLabelText('替换主词条筛选'),{target:{value:'atk_'}})
 expect(screen.getByRole('button',{name:'包含副词条 攻击力%'})).toBeDisabled()
 expect(screen.getByRole('button',{name:'包含副词条 攻击力%'})).toHaveAttribute('aria-pressed','false')
 expect(screen.getByText('已取消与主词条相同的副词条筛选。')).toBeInTheDocument()
 fireEvent.click(screen.getByRole('button',{name:'选择替换套装'}))
 fireEvent.keyDown(window,{key:'Escape'})
 expect(screen.getByRole('button',{name:'选择替换套装'})).toBeInTheDocument()
 expect(close).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'选择替换套装'}))
 const overlay=screen.getByText('选择圣遗物套装 · 可多选').closest('.giao-modal-backdrop')!
 fireEvent.click(overlay)
 expect(screen.getByRole('button',{name:'选择替换套装'})).toBeInTheDocument()
 expect(close).not.toHaveBeenCalled()
})


test('main stat labels and values stay separate in a five-column card and English batches retain counts',()=>{
 const cup={...other,slotKey:'goblet',mainStatKey:'physical_dmg_',id:'physical'} as ICachedArtifact
 const {unmount}=render(<EquipmentDetailsModal {...props} locale="en" artifacts={[cup]} onReplace={vi.fn()}/>)
 const value=screen.getByText('58.3%')
 expect(value).toHaveClass('giao-num','tabular-nums','shrink-0')
 expect(value.previousElementSibling).toHaveClass('truncate')
 expect(value.parentElement).toHaveClass('flex','items-baseline','justify-between')
 unmount()
 const arts=Array.from({length:80},(_,i)=>({...other,id:`batch_${i}`}))
 render(<EquipmentDetailsModal {...props} locale="en" allArtifacts={arts} onReplace={vi.fn()}/>)
 fireEvent.click(screen.getByRole('button',{name:'ReplaceFlower of Life'}))
 expect(screen.getByRole('button',{name:'Show more (60/80)'})).toBeInTheDocument()
})
