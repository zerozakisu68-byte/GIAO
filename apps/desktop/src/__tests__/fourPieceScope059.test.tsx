import React from 'react'
import {cleanup,fireEvent,render,screen,within} from '@testing-library/react'
import {afterEach,expect,test,vi} from 'vitest'
import {ArtifactSetPickerModal} from '../components/pickers/ArtifactSetPickerModal'
afterEach(()=>cleanup())
test('four-piece-only preferences allow selecting explicit two-piece sets to add 2+2',()=>{
 const props:React.ComponentProps<typeof ArtifactSetPickerModal>={open:true,locale:'chs',gameNames:null,condCatalog:null,focusedSlot:0,artifacts:[],setFilter4:['CrimsonWitchOfFlames'],setFilter2:[],allow4pc:true,allow2pc:true,allowRainbow3:true,allowRainbow5:true,condValues:{},buffImpacts:{},onSetFilter2Change:vi.fn(),onSetFilter4Change:vi.fn(),onAllow2pcChange:vi.fn(),onAllow4pcChange:vi.fn(),onAllowRainbow3Change:vi.fn(),onAllowRainbow5Change:vi.fn(),onCondChange:vi.fn(),onClose:vi.fn()}
 render(<ArtifactSetPickerModal {...props}/>)
 expect(screen.getByText(/仅搜索所选四件套/)).toBeInTheDocument()
 const twoButtons=screen.getAllByRole('button',{name:'2 件套'})
 expect(twoButtons.length).toBeGreaterThan(0)
 for(const button of twoButtons)expect(button).not.toBeDisabled()
 fireEvent.click(twoButtons[0]!);expect(props.onSetFilter2Change).toHaveBeenCalledOnce();expect(props.onAllow2pcChange).toHaveBeenCalledWith(true)
 const fourPanel=screen.getByText('4 件套组合').parentElement!.parentElement!
 fireEvent.click(within(fourPanel).getByRole('button',{name:'清空'}))
 expect(props.onSetFilter4Change).toHaveBeenCalledWith([])
})
