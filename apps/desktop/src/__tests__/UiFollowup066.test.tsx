import React from 'react'
import {afterEach,beforeEach,expect,test,vi} from 'vitest'
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {getGameNames} from '@giao/go-bridge'
import {AppShell} from '../layouts/AppShell'
import {ScannerPage} from '../pages/ScannerPage'
import {ArtifactsPage} from '../pages/ArtifactsPage'
import {DatabasesPage} from '../pages/DatabasesPage'
import {useAppStore} from '../stores/appStore'
import {cleanIpcError} from '../utils/cleanIpcError'
const initial=useAppStore.getState()
beforeEach(()=>{localStorage.clear();useAppStore.setState({...initial,locale:'chs',gameNames:getGameNames(),artifacts:[],slots:[],snapshots:[],pendingDiff:null})})
afterEach(()=>{cleanup();useAppStore.setState(initial,true);vi.unstubAllGlobals();vi.restoreAllMocks();localStorage.clear()})

test('compact rail keeps inventory totals in the tooltip and caps only actionable badges',()=>{
 useAppStore.setState({artifacts:Array.from({length:1420},()=>({} as any)),pendingDiff:{items:[],addedCount:420,upgradedCount:0,stateChangedCount:0} as any})
 const {container}=render(<AppShell><span>Content</span></AppShell>)
 const artifacts=container.querySelector('[data-nav-item="artifacts"]')!,scanner=container.querySelector('[data-nav-item="scanner"]')!
 expect(artifacts.querySelector(':scope > span.giao-num')).toBeNull()
 expect(artifacts.querySelector('.giao-rail-tip')).toHaveTextContent('1420')
 expect(scanner.querySelector(':scope > span.giao-num')).toHaveTextContent('9+')
 expect(scanner.querySelector('.giao-rail-tip')).toHaveTextContent('420')
})

test('narrow artifact filters open as an overlay without losing selected filters on dismissal',()=>{
 vi.stubGlobal('ResizeObserver',class{constructor(private cb:any){}observe(){this.cb([{contentRect:{width:1000}}])}unobserve(){}disconnect(){}})
 render(<ArtifactsPage/>)
 expect(screen.queryByLabelText('关闭筛选遮罩')).not.toBeInTheDocument()
 fireEvent.click(screen.getByText('展开筛选'))
 const search=screen.getByPlaceholderText(/搜索套装或装备角色/)
 fireEvent.change(search,{target:{value:'魔女'}})
 expect(screen.getByLabelText('关闭筛选遮罩')).toBeInTheDocument()
 fireEvent.click(screen.getByLabelText('关闭筛选遮罩'))
 expect(screen.queryByPlaceholderText(/搜索套装或装备角色/)).not.toBeInTheDocument()
 fireEvent.click(screen.getByText('展开筛选'))
 expect(screen.getByPlaceholderText(/搜索套装或装备角色/)).toHaveValue('魔女')
})

test('scanner unavailable state is localized, disables scanning and cleans IPC errors; refresh restores it',async()=>{
 const scannerStart=vi.fn(),scannerStatus=vi.fn().mockResolvedValue({available:false,running:false,isAdmin:false,mode:null,pythonPath:null})
 const list=vi.fn().mockRejectedValue(new Error("Error invoking remote method 'scanner:listWindows': Error: 缺少扫描器"))
 window.giao={scannerStatus,scannerListWindows:list,scannerStart,onScannerEvent:()=>()=>{}} as any
 render(<ScannerPage/>)
 expect(await screen.findByText('扫描器不可用')).toBeInTheDocument()
 expect(screen.getByRole('button',{name:'开始扫描'})).toBeDisabled()
 expect(screen.getByText(/窗口枚举失败：缺少扫描器/)).not.toHaveTextContent('Error invoking')
 fireEvent.click(screen.getByRole('button',{name:'开始扫描'}));expect(scannerStart).not.toHaveBeenCalled()
 scannerStatus.mockResolvedValue({available:true,running:false,isAdmin:false,mode:null,pythonPath:'scanner'})
 list.mockResolvedValue([{hwnd:1,title:'原神',isGenshin:true,width:1920,height:1080}])
 fireEvent.click(screen.getByText('刷新窗口'))
 await waitFor(()=>expect(screen.getByRole('button',{name:'开始扫描'})).toBeEnabled())
 expect(screen.getByText('扫描器已就绪')).toBeInTheDocument()
 act(()=>useAppStore.setState({locale:'en'}))
 expect(screen.getByText('Python RapidOCR Ready')).toBeInTheDocument()
})

test('database dates follow UI language independently of the OS default',()=>{
 const date='2026-12-02T09:34:12Z',format=vi.spyOn(Date.prototype,'toLocaleString')
 useAppStore.setState({activeSlotId:'slot',slots:[{id:'slot',name:'test',updatedAt:date,createdAt:date,sizeBytes:1,artifactCount:0,characterCount:0,weaponCount:0}],snapshots:[{id:'snap',slotId:'slot',createdAt:date,reason:'test',sizeBytes:1,artifactCount:0}] as any})
 render(<DatabasesPage/>);expect(format).toHaveBeenCalledWith('zh-CN')
 format.mockClear();act(()=>useAppStore.setState({locale:'en'}));expect(format).toHaveBeenCalledWith('en-US')
})

test('IPC error cleanup retains actionable details',()=>{
 expect(cleanIpcError(new Error("Error invoking remote method 'scanner:listWindows': Error: access denied\nCheck installation"))).toBe('access denied\nCheck installation')
 expect(cleanIpcError('协议版本不兼容')).toBe('协议版本不兼容')
})
