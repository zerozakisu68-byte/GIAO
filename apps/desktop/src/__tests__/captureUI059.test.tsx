import React from 'react'
import {afterEach,beforeEach,expect,test,vi} from 'vitest'
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {CaptureImportPanel} from '../components/scanner/CaptureImportPanel'
import {useAppStore} from '../stores/appStore'
import type {GiaoApi} from '../../electron/types'
const start=vi.fn()
beforeEach(()=>{
 localStorage.removeItem('giao.captureConsent.v1');start.mockReset()
 useAppStore.setState({locale:'chs',activeSlotId:'test-slot',pendingDiff:null,pendingExtraGood:null})
 window.giao={captureStatus:vi.fn().mockResolvedValue({available:true,running:false}),startCapture:start,stopCapture:vi.fn().mockResolvedValue(undefined),onCaptureProgress:vi.fn().mockReturnValue(()=>{})} as unknown as GiaoApi
})
afterEach(()=>cleanup())
test('requires first-use consent, then sends completed capture into the existing review store',async()=>{
 start.mockResolvedValue({sourceName:'抓包导入 · 测试账号',good:{characters:[],weapons:[]},diff:{captureSessionId:'test-session',totalIncoming:2,items:[]}})
 render(<CaptureImportPanel/>);const begin=screen.getByRole('button',{name:'开始抓包导入'})
 await waitFor(()=>expect(begin).not.toBeDisabled());fireEvent.click(begin)
 expect(screen.getByRole('dialog')).toBeInTheDocument();expect(start).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'已了解，启用抓包导入'}));fireEvent.click(begin)
 await screen.findByRole('button',{name:'核对合并'});expect(useAppStore.getState().pendingDiff).toBeNull();fireEvent.click(screen.getByRole('button',{name:'核对合并'}))
 await waitFor(()=>expect(useAppStore.getState().pendingDiff?.captureSessionId).toBe('test-session'))
 expect(useAppStore.getState().pendingDiffSource).toContain('测试账号')
})
test('capture errors remain visible and do not create a pending merge',async()=>{
 localStorage.setItem('giao.captureConsent.v1','yes');start.mockRejectedValue(new Error('协议包需要更新'))
 render(<CaptureImportPanel/>);const begin=screen.getByRole('button',{name:'开始抓包导入'})
 await waitFor(()=>expect(begin).not.toBeDisabled());fireEvent.click(begin)
 expect(await screen.findByRole('alert')).toHaveTextContent('协议包需要更新');expect(useAppStore.getState().pendingDiff).toBeNull()
})


test('capture offers reversible filtering before handing the selected preview to merge',async()=>{
 localStorage.setItem('giao.captureConsent.v1','yes');
 start.mockResolvedValue({sourceName:'完整采集',good:{characters:[],weapons:[]},diff:{captureSessionId:'full',totalIncoming:2,items:[]}});
 window.giao.filterCapture=vi.fn().mockResolvedValue({sourceName:'筛选后',good:{characters:[{key:'HuTao'}],weapons:[]},diff:{captureSessionId:'filtered',totalIncoming:1,items:[]}});
 render(<CaptureImportPanel/>);const begin=screen.getByRole('button',{name:'开始抓包导入'});
 await waitFor(()=>expect(begin).not.toBeDisabled());fireEvent.click(begin);
 const select=await screen.findByLabelText('最低圣遗物等级');
 expect(useAppStore.getState().pendingDiff).toBeNull();
 fireEvent.change(select,{target:{value:'1'}});
 await screen.findByText('采集 2 件 · 保留 1 件 · 跳过 1 件');
 expect(window.giao.filterCapture).toHaveBeenCalledWith('full',1);
 fireEvent.click(screen.getByRole('button',{name:'核对合并'}));
 expect(useAppStore.getState().pendingDiff?.captureSessionId).toBe('filtered');
 expect(useAppStore.getState().pendingExtraGood?.characters?.[0]?.key).toBe('HuTao');
});

test('clears stale capture preview card after merge completes and omits local-test heading tag',async()=>{
 localStorage.setItem('giao.captureConsent.v1','yes');
 start.mockResolvedValue({sourceName:'抓包导入 · 账号 aaaaaaaaaa',good:{characters:[],weapons:[]},diff:{captureSessionId:'sess-1',totalIncoming:2,items:[]}});
 render(<CaptureImportPanel/>);
 expect(screen.getByRole('heading',{name:'抓包导入'})).toBeInTheDocument();
 expect(screen.queryByText(/本地测试/)).not.toBeInTheDocument();
 const begin=screen.getByRole('button',{name:'开始抓包导入'});
 await waitFor(()=>expect(begin).not.toBeDisabled());fireEvent.click(begin);
 await screen.findByRole('button',{name:'核对合并'});
 useAppStore.setState(s=>({captureMergeSeq:s.captureMergeSeq+1}));
 await waitFor(()=>expect(screen.queryByRole('button',{name:'核对合并'})).not.toBeInTheDocument());
});
