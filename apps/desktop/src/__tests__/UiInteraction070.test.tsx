import React, { useRef, useState } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { Copy } from 'lucide-react'
import { getCondCatalog } from '@giao/go-bridge'
import { FeedbackButton } from '../components/common/FeedbackButton'
import { AnchoredPopover } from '../components/common/AnchoredPopover'
import { BuffToggleCard } from '../components/optimizer/BuffToggleCard'
import { CaptureImportPanel, captureDisplayStage } from '../components/scanner/CaptureImportPanel'
import { ScannerPage } from '../pages/ScannerPage'
import { useAppStore } from '../stores/appStore'
import { useEscapeClose } from '../utils/useEscapeClose'
import type { GiaoApi, CaptureProgress } from '../../electron/types'

const labels={idle:'复制 GOOD',pending:'正在复制…',success:'已复制 GOOD',error:'重试复制'}
afterEach(()=>{cleanup();vi.useRealTimers();document.documentElement.style.zoom='';localStorage.removeItem('giao.captureConsent.v1')})

test('feedback blocks duplicate writes, reports rejection, retries and only confirms completed work',async()=>{
 let resolve!:(value:unknown)=>void,reject!:(error:Error)=>void
 const action=vi.fn(()=>new Promise((yes,no)=>{resolve=yes;reject=no})),error=vi.fn()
 render(<FeedbackButton action={action} onError={error} labels={labels} icon={<Copy/>}/>)
 const button=screen.getByRole('button',{name:labels.idle})
 fireEvent.click(button);fireEvent.click(button)
 expect(action).toHaveBeenCalledTimes(1);expect(button).toBeDisabled();expect(button).toHaveAttribute('aria-busy','true')
 await act(async()=>reject(new Error('clipboard locked')))
 expect(screen.getByRole('button',{name:labels.error})).not.toBeDisabled();expect(error).toHaveBeenCalledTimes(1)
 fireEvent.click(button);await act(async()=>resolve(true))
 expect(button).toHaveAttribute('data-feedback-state','success');expect(action).toHaveBeenCalledTimes(2)
})

test('feedback resets after success and ignores obsolete completion after switching slots',async()=>{
 vi.useFakeTimers()
 let resolve!:(value:unknown)=>void
 const action=vi.fn(()=>new Promise(yes=>{resolve=yes}))
 const {rerender}=render(<FeedbackButton action={action} labels={labels} icon={<Copy/>} resetKey="slot-a"/>)
 fireEvent.click(screen.getByRole('button',{name:labels.idle}))
 rerender(<FeedbackButton action={action} labels={labels} icon={<Copy/>} resetKey="slot-b"/>)
 await act(async()=>resolve(true))
 expect(screen.getByRole('button',{name:labels.idle})).not.toBeDisabled()
 fireEvent.click(screen.getByRole('button',{name:labels.idle}));await act(async()=>resolve(true))
 expect(screen.getByRole('button',{name:labels.success})).toBeInTheDocument()
 act(()=>vi.advanceTimersByTime(2400))
 expect(screen.getByRole('button',{name:labels.idle})).toBeInTheDocument()
})

test('an explicitly failed equip never receives a successful checkmark',async()=>{
 render(<FeedbackButton action={async()=>false} labels={labels} icon={<Copy/>}/>)
 fireEvent.click(screen.getByRole('button',{name:labels.idle}))
 expect(await screen.findByRole('button',{name:labels.error})).toBeInTheDocument()
 expect(screen.queryByRole('button',{name:labels.success})).toBeNull()
})

test('Buff description is a portal, preserves official content, and Escape closes only the top overlay',()=>{
 const parentClose=vi.fn(),change=vi.fn(),def=getCondCatalog().Mona!.ProphecyOfSubmersion!
 function Parent(){useEscapeClose(true,parentClose);return <div data-testid="parent"><BuffToggleCard def={def} value={1} onChange={change} locale="chs" /></div>}
 render(<Parent/>)
 const trigger=screen.getByRole('button',{name:`查看说明：${def.label.chs}`})
 fireEvent.click(trigger)
 const dialog=screen.getByRole('dialog',{name:'技能与效果说明'})
 expect(screen.getByTestId('parent')).not.toContainElement(dialog)
 expect(dialog).toHaveTextContent('冻结反应的持续时间延长15%')
 fireEvent.click(within(dialog).getByText(/冻结反应/));expect(change).not.toHaveBeenCalled()
 fireEvent.keyDown(document,{key:'Escape'})
 expect(screen.queryByRole('dialog')).toBeNull();expect(parentClose).not.toHaveBeenCalled();expect(trigger).toHaveFocus()
 fireEvent.keyDown(document,{key:'Escape'});expect(parentClose).toHaveBeenCalledTimes(1)
})

test('anchored portal keeps zoomed coordinates within viewport bounds and closes outside',()=>{
 document.documentElement.style.zoom='2'
 function Example(){const ref=useRef<HTMLButtonElement>(null),[open,setOpen]=useState(false);return <><button ref={ref} onClick={()=>setOpen(true)}>说明</button><button>外部</button><AnchoredPopover open={open} anchorRef={ref} onClose={()=>setOpen(false)} label="测试浮层" width={420}>内容</AnchoredPopover></>}
 render(<Example/>)
 vi.spyOn(screen.getByRole('button',{name:'说明'}),'getBoundingClientRect').mockReturnValue({top:700,bottom:728,left:800,right:900,width:100,height:28,x:800,y:700,toJSON:()=>({})})
 fireEvent.click(screen.getByRole('button',{name:'说明'}))
 const popup=screen.getByRole('dialog',{name:'测试浮层'})
 expect(Number.parseFloat(popup.style.left)).toBeGreaterThanOrEqual(0)
 expect(Number.parseFloat(popup.style.left)*2+Number.parseFloat(popup.style.width)*2).toBeLessThanOrEqual(innerWidth)
 fireEvent.pointerDown(screen.getByText('外部'));expect(screen.queryByRole('dialog')).toBeNull()
})

test('capture steps distinguish authorization, ready and real reading; explicit stop is neutral',async()=>{
 localStorage.setItem('giao.captureConsent.v1','yes');useAppStore.setState({locale:'chs',activeSlotId:'ui-070',pendingDiff:null})
 let progress!:(p:CaptureProgress)=>void,reject!:(error:Error)=>void
 const start=vi.fn(()=>new Promise((_yes,no)=>{reject=no}))
 window.giao={captureStatus:async()=>({available:true,running:false}),onCaptureProgress:(fn:any)=>{progress=fn;return()=>{}},startCapture:start,stopCapture:vi.fn(async()=>reject(new Error('采集已停止')))} as unknown as GiaoApi
 render(<CaptureImportPanel/>);const begin=screen.getByRole('button',{name:'开始抓包导入'})
 await waitFor(()=>expect(begin).not.toBeDisabled());fireEvent.click(begin)
 const active=()=>screen.getByRole('list',{name:'抓包导入步骤'}).querySelector('[aria-current=step]')!
 expect(active()).toHaveTextContent('准备并授权')
 act(()=>progress({type:'progress',message:'采集已就绪，请从启动器启动原神并进入游戏',characters:false,items:false}))
 expect(active()).toHaveTextContent('等待进入游戏');expect(screen.getByRole('status')).toHaveTextContent('从启动器启动原神')
 act(()=>progress({type:'progress',message:'正在获取角色与背包数据',characters:true,items:false}))
 expect(active()).toHaveTextContent('读取角色与装备')
 fireEvent.click(screen.getByRole('button',{name:'停止'}))
 await screen.findByText('采集已停止，可重新开始');expect(screen.queryByRole('alert')).toBeNull();expect(start).toHaveBeenCalledTimes(1)
})

test('unknown collector progress never claims readiness or imported results',()=>{
 const message={type:'progress' as const,message:'正在初始化网络采集…',characters:false,items:false}
 expect(captureDisplayStage(message,true,false)).toBe('initializing')
 expect(captureDisplayStage(null,true,false)).toBe('initializing')
 expect(captureDisplayStage({...message,items:true},true,false)).toBe('reading')
 expect(captureDisplayStage(message,false,true)).toBe('review')
 expect(captureDisplayStage(message,false,false)).toBe('idle')
})

test('screen calibration readiness is invalidated when another game window is selected',async()=>{
 useAppStore.setState({locale:'chs',pendingDiff:null,artifacts:[]})
 window.giao={scannerStatus:async()=>({available:true,running:false,isAdmin:true}),scannerListWindows:async()=>[{hwnd:1,title:'原神',width:1920,height:1080,dpiScale:1,isGenshin:true},{hwnd:2,title:'原神2',width:1280,height:720,dpiScale:1,isGenshin:true}],onScannerEvent:()=>()=>{},scannerPreviewCalibration:vi.fn().mockResolvedValue({width:1920,height:1080,detectedLanguage:'chs',previewBase64:'',roiBoxes:{},foregroundOk:true})} as unknown as GiaoApi
 render(<ScannerPage/>)
 await screen.findByRole('option',{name:/原神 \(1920/})
 fireEvent.click(screen.getByRole('button',{name:'校准 ROI 预览'}))
 await screen.findByText('校准成功，可以开始扫描')
 fireEvent.change(screen.getAllByRole('combobox')[0]!,{target:{value:'2'}})
 expect(screen.getByRole('list',{name:'屏幕扫描步骤'}).querySelector('[aria-current=step]')).toHaveTextContent('校准识别区域')
 expect(screen.queryByText('校准成功，可以开始扫描')).toBeNull()
})
