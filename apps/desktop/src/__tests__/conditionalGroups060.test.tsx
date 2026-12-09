import React,{useState} from 'react'
import {cleanup,fireEvent,render,screen} from '@testing-library/react'
import {afterEach,expect,test,vi} from 'vitest'
import {getSheetLocalizedConditionals} from '@giao/go-bridge'
import {BuffPreviewVisibility} from '../components/optimizer/BuffPreviewVisibility'
import {ConditionalTypeGroups} from '../components/optimizer/ConditionalTypeGroups'
import {BuffToggleCard} from '../components/optimizer/BuffToggleCard'
afterEach(cleanup)
test('C6 master switch restores multiple selected reaction types and keeps original engine string values',()=>{
 const defs=getSheetLocalizedConditionals('Columbina').filter(d=>d.name.startsWith('c6Lunar'))
 let values:Record<string,string|number>={c6Lunarcharged:'lunarcharged',c6Lunarbloom:'lunarbloom'}
 function Fixture(){const [data,setData]=useState(values);return <ConditionalTypeGroups defs={defs} locale="chs" constellation={6} getValue={n=>data[n]} onChange={(n,v)=>setData(old=>{values={...old,[n]:v};return values})}/>}
 render(<Fixture/>);
 const toggle=screen.getByLabelText('少女6命效果总开关');expect(toggle).toBeChecked();
 expect(screen.getAllByRole('checkbox').filter(e=>(e as HTMLInputElement).checked)).toHaveLength(3);
 fireEvent.click(toggle);expect(values.c6Lunarcharged).toBe(0);expect(values.c6Lunarbloom).toBe(0);
 fireEvent.click(toggle);expect(values.c6Lunarcharged).toBe('lunarcharged');expect(values.c6Lunarbloom).toBe('lunarbloom');
})
test('Mizuki signature skill and burst effects show the selected refinement, with distinct trigger labels',()=>{
 const defs=getSheetLocalizedConditionals('SunnyMorningSleepIn')
 for(const d of defs)render(<BuffToggleCard def={d} value={1} onChange={()=>{}} locale="chs" weaponRefinement={5}/>);
 expect(screen.getByText('精通 +240 · 6 秒')).toBeInTheDocument();
 expect(screen.getByText('精通 +192 · 9 秒')).toBeInTheDocument();
 expect(screen.getByText('精通 +64 · 30 秒')).toBeInTheDocument();
})
test('Kazuha and Varka reaction types are grouped with unlock requirements and original values',()=>{
 const defs=getSheetLocalizedConditionals('KaedeharaKazuha').filter(d=>d.name.startsWith('swirl'))
 const change=()=>{}
 const {rerender}=render(<ConditionalTypeGroups defs={defs} locale="chs" constellation={0} ascension={0} getValue={()=>0} onChange={change}/>);
 expect(screen.getByLabelText('万叶 · 扩散元素增伤总开关')).toBeDisabled();
 rerender(<ConditionalTypeGroups defs={defs} locale="chs" constellation={0} ascension={6} getValue={n=>n==='swirlpyro'?'pyro':0} onChange={change}/>);
 expect(screen.getByLabelText('万叶 · 扩散元素增伤总开关')).toBeChecked();
 expect(screen.getByLabelText('触发火扩散反应')).toBeChecked();
 const varka=getSheetLocalizedConditionals('Varka').filter(d=>d.name.startsWith('c4Swirl'));
 rerender(<ConditionalTypeGroups defs={varka} locale="chs" constellation={3} getValue={()=>0} onChange={change}/>);
 expect(screen.getByLabelText('法尔伽 · 四命扩散增伤总开关')).toBeDisabled();
})

test('unchecking the last selected swirl element keeps the group open for switching and registers preview visibility',()=>{
 const defs=getSheetLocalizedConditionals('KaedeharaKazuha').filter(d=>d.name.startsWith('swirl'))
 const report=vi.fn()
 function Fixture(){
  const [data,setData]=useState<Record<string,string|number>>({swirlpyro:'pyro'})
  return <BuffPreviewVisibility.Provider value={report}>
   <ConditionalTypeGroups defs={defs} locale="chs" constellation={0} ascension={6} getValue={n=>data[n]} onChange={(n,v)=>setData(old=>({...old,[n]:v}))}/>
  </BuffPreviewVisibility.Provider>
 }
 render(<Fixture/>)
 expect(report).toHaveBeenCalledWith('KaedeharaKazuha:swirlpyro',true)
 const pyro=screen.getByLabelText('触发火扩散反应')
 expect(pyro).toBeChecked()
 fireEvent.click(pyro)
 // Group remains expanded so the user can immediately select Hydro without re-enabling the master toggle.
 expect(screen.getByLabelText('万叶 · 扩散元素增伤总开关')).toBeChecked()
 const hydro=screen.getByLabelText('触发水扩散反应')
 expect(hydro).toBeInTheDocument()
 fireEvent.click(hydro)
 expect(hydro).toBeChecked()
})

test('Sucrose swirl reaction types are grouped into one compact card and emit boolean 1/0',()=>{
 const defs=getSheetLocalizedConditionals('Sucrose').filter(d=>d.name.startsWith('swirl'))
 let values:Record<string,string|number>={}
 function Fixture(){
  const [data,setData]=useState<Record<string,string|number>>(values)
  return <ConditionalTypeGroups defs={defs} locale="chs" constellation={0} ascension={6} getValue={n=>data[n]} onChange={(n,v)=>setData(old=>{values={...old,[n]:v};return values})}/>
 }
 render(<Fixture/>)
 const master=screen.getByLabelText('砂糖 · 扩散加精通 (+50)总开关')
 expect(master).not.toBeChecked()
 fireEvent.click(master)
 // Master opens group; clicking Pyro Swirl writes 1 (bool)
 const pyro=screen.getByLabelText('触发火扩散反应')
 fireEvent.click(pyro)
 expect(pyro).toBeChecked()
 expect(values.swirlpyro).toBe(1)
 fireEvent.click(master)
 expect(values.swirlpyro).toBe(0)
 fireEvent.click(master)
 expect(values.swirlpyro).toBe(1)
})
