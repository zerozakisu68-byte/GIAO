import React, { useEffect, useRef, useState } from 'react';
import { Radio, Square, Play, CheckCircle2, Circle, LoaderCircle } from 'lucide-react';
import { ImportSteps } from '../common/ImportSteps';
import { PrecisionSelect } from '../common/PrecisionSelect';
import { SpotlightSurface } from '../common/SpotlightSurface';
import { useAppStore } from '../../stores/appStore';
import { useEscapeClose } from '../../utils/useEscapeClose';
import { cleanIpcError } from '../../utils/cleanIpcError';
import { localizeCaptureProgress, localizeRuntimeError } from '../../i18n/runtimeMessages';
import type { CaptureProgress, ParsedGoodWithDiff } from '../../../electron/types';

/** Compatibility with the installed collector's existing progress messages.
 * Unknown messages keep initialization active rather than claiming readiness. */
export function captureDisplayStage(progress: CaptureProgress | null, running: boolean, captured: boolean) {
    if (captured) return 'review';
    if (!running) return 'idle';
    const message=progress?.message??'';
    if (progress?.characters || progress?.items || message.includes('正在获取角色与背包数据')) return 'reading';
    if (message.includes('采集已就绪')) return 'waiting';
    return 'initializing';
}
export function CaptureImportPanel() {
    const locale = useAppStore(s => s.locale), chs = locale === 'chs';
    const [available, setAvailable] = useState(false), [running, setRunning] = useState(false);
    const [consent, setConsent] = useState(() => localStorage.getItem('giao.captureConsent.v1') === 'yes');
    const [showConsent, setShowConsent] = useState(false);
    useEscapeClose(showConsent, () => setShowConsent(false));
    const [progress, setProgress] = useState<CaptureProgress | null>(null);
    const [error, setError] = useState('');
    const [stopped,setStopped]=useState(false),[stopping,setStopping]=useState(false);
    const runningRef=useRef(false),stopRequested=useRef(false);
    const mounted = useRef(true);
    const activeSlot = useAppStore(s=>s.activeSlotId);
    const captureMergeSeq = useAppStore(s=>s.captureMergeSeq);
    const [captured,setCaptured]=useState<ParsedGoodWithDiff|null>(null);
    const [total,setTotal]=useState(0),[minLevel,setMinLevel]=useState(0),[filtering,setFiltering]=useState(false);
    const revision=useRef(0);
    useEffect(()=>{revision.current++;setCaptured(null);setTotal(0);setMinLevel(0);setFiltering(false)},[activeSlot,captureMergeSeq]);
    async function filter(level:number){
        if(!captured?.diff.captureSessionId)return;
        const seq=++revision.current;setFiltering(true);setError('');
        try{const next=await window.giao.filterCapture(captured.diff.captureSessionId,level);
            if(mounted.current&&seq===revision.current){setCaptured(next);setMinLevel(level)}}
        catch(e){if(mounted.current&&seq===revision.current)setError(e instanceof Error?e.message:String(e))}
        finally{if(mounted.current&&seq===revision.current)setFiltering(false)}
    }

    useEffect(() => {
        mounted.current = true;
        void window.giao.captureStatus?.().then(s => { if (mounted.current)
            setAvailable(s.available); }).catch(e => { if (mounted.current)
            setError(String(e)); });
        const off = window.giao.onCaptureProgress?.(p => { if (mounted.current)
            setProgress(p); });
        return () => { mounted.current = false; off?.(); void window.giao.stopCapture?.(); };
    }, []);
    async function start() {
        if (runningRef.current) return;
        if (!consent) {
            setShowConsent(true);
            return;
        }
        const slot = useAppStore.getState().activeSlotId;
        runningRef.current=true;stopRequested.current=false;setStopped(false);setStopping(false);
        setRunning(true);
        setError('');
        setProgress(null);setCaptured(null);setMinLevel(0);revision.current++;
        try {
            const parsed = await window.giao.startCapture();
            if (!mounted.current || useAppStore.getState().activeSlotId !== slot)
                return;
            setCaptured(parsed);setTotal(parsed.diff.totalIncoming);
        }
        catch (e) {
            if (mounted.current && stopRequested.current) setStopped(true);
            else if (mounted.current)
                setError(cleanIpcError(e));
        }
        finally {
            runningRef.current=false;
            if (mounted.current) { setRunning(false);setStopping(false); }
        }
    }
    async function stop() {
        if (stopping) return;
        stopRequested.current=true;setStopping(true);
        try { await window.giao.stopCapture(); }
        catch(e) { stopRequested.current=false;setError(cleanIpcError(e));setStopping(false); }
    }
    const stage=captureDisplayStage(progress,running,!!captured);
    const activeStep=stage==='review'?3:stage==='reading'?2:stage==='waiting'?1:0;
    const title=stopped?(chs?'采集已停止，可重新开始':'Capture stopped. You can try again'):
        stage==='review'?(chs?'采集完成，请核对后合并':'Capture complete. Review before merging'):
        stage==='reading'?(chs?'正在读取角色与装备资料':'Reading characters and equipment'):
        stage==='waiting'?(chs?'采集已就绪，现在进入游戏':'Capture is ready. Enter the game now'):
        stage==='initializing'?(progress?.message ? localizeCaptureProgress(progress.message, locale) : (chs?'请为采集程序授予管理员权限':'Grant administrator permission to the capture process')):
        (chs?'从启动器开始一次完整采集':'Start a fresh capture from the launcher');
    const instruction=stage==='waiting'?(chs?'从启动器启动原神并进入世界，GIAO会自动读取登录数据。':'Launch Genshin from the launcher and enter the world. GIAO will read the login data automatically.'):
        stage==='reading'?(chs?'正在解析角色、武器与圣遗物，请保持游戏开启。':'Keep the game open while characters, weapons and artifacts are parsed.'):
        stage==='review'?(chs?'可先筛选圣遗物等级，再核对合并入库。':'Filter artifact levels first, then review and merge.'):
        stage==='initializing'?(chs?'在系统授权弹窗选择「是」，等待就绪后再启动游戏。':'Approve the system prompt and wait until capture is ready before launching the game.'):
        (chs?'完全退出原神，回到启动器，再点击「开始抓包导入」。':'Close Genshin completely, return to its launcher, then start capture.');
    return <section className="amg-surface rounded-xl border border-giao-hairline p-6 space-y-5 text-giao-text">
    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-giao-hairline">
      <h2 className="flex items-center gap-2 text-sm font-medium text-giao-text"><Radio className="w-4 h-4 text-giao-primary"/>{chs ? '抓包导入' : 'Packet import'}</h2>
      <span className="text-xs text-giao-text-muted">
        {chs ? '支持同步角色、命座、天赋、武器、圣遗物与穿戴关系' : 'Syncs characters, constellations, talents, weapons, artifacts & loadouts'}
      </span>
    </div>
    <ImportSteps labels={chs?['准备并授权','等待进入游戏','读取角色与装备','核对合并']:['Prepare and authorize','Enter the game','Read characters and equipment','Review and merge']} active={activeStep} label={chs?'抓包导入步骤':'Capture import steps'}/>
    <SpotlightSurface tone="teal" className="giao-import-current" role="status">
      <div className="giao-import-current-icon" aria-hidden="true">{running&&stage==='initializing'?<LoaderCircle className="w-5 h-5 animate-spin motion-reduce:animate-none"/>:stage==='review'?<CheckCircle2 className="w-5 h-5"/>:stage==='waiting'?<Play className="w-5 h-5"/>:<Radio className="w-5 h-5"/>}</div>
      <div className="min-w-0"><h3>{title}</h3><p>{instruction}</p></div>
    </SpotlightSurface>
    {!available && <p className="rounded-lg border border-giao-warning/35 bg-giao-warning/10 px-3 py-2 text-giao-warning text-xs">{chs ? '未检测到抓包采集程序（resources/capture/giao-capture.exe），请重新安装或应用更新包。' : 'Capture executable not found (resources/capture/giao-capture.exe). Reinstall or apply the update patch.'}</p>}
    {(running||captured)&&<div className="giao-capture-data-state">{[!!progress?.characters||!!captured,!!progress?.items||!!captured].map((done,i)=><span key={i} data-complete={done}>{done?<CheckCircle2 className="w-3.5 h-3.5"/>:<Circle className="w-3.5 h-3.5"/>}{i===0?(chs?'角色资料':'Characters'):(chs?'武器与圣遗物':'Weapons and artifacts')} · {done?(chs?'已读取':'Read'):(chs?'等待读取':'Waiting')}</span>)}</div>}
    {error && <div role="alert" className="rounded-lg border border-giao-negative/35 bg-giao-negative/10 p-3 text-giao-negative text-xs break-words whitespace-pre-wrap space-y-1"><div>{localizeRuntimeError(error, locale)}</div><p className="text-giao-text-secondary">{chs?'重试：退出原神到启动器，重新开始采集，等待就绪后再启动游戏。':'Retry: exit the game, start capture, wait until ready, then relaunch the game.'}</p></div>}
    {captured && <div className="rounded-lg border border-giao-primary/40 bg-giao-primary/[0.06] p-4 space-y-2.5 text-xs" aria-label={chs ? '导入筛选' : 'Import filter'}>
      <label className="inline-flex items-center gap-2 text-giao-text-secondary"><span>{chs?'最低圣遗物等级：':'Minimum artifact level: '}</span><PrecisionSelect variant="well" accent={minLevel > 0} aria-label={chs ? '最低圣遗物等级' : 'Minimum artifact level'} disabled={filtering||running} value={minLevel} onChange={e=>void filter(Number(e.target.value))} className="h-8 giao-num">{[0,1,4,8,12,16,20].map(n=><option key={n} value={n}>{n===0?(chs?'全部保留':'Keep all'):n===1?(chs?'排除 0 级':'Exclude +0'):`+${n}`}</option>)}</PrecisionSelect></label>
      <p className="giao-num text-giao-text font-medium">{chs?`采集 ${total} 件 · 保留 ${captured.diff.totalIncoming} 件 · 跳过 ${total-captured.diff.totalIncoming} 件`:`Captured ${total} · Kept ${captured.diff.totalIncoming} · Skipped ${total-captured.diff.totalIncoming}`}</p>
      <p className="text-xs text-giao-text-muted">{chs?'跳过仅影响本次导入，保留存档已有装备；角色和武器照常导入。':'Skipped artifacts are not imported; existing equipment is preserved. Characters and weapons are still imported.'}</p>
      <button type="button" disabled={filtering||running} className="amg-primary-btn h-8 px-3.5 rounded-lg text-xs cursor-pointer disabled:opacity-40" onClick={()=>useAppStore.getState().setPendingDiff(captured.diff,captured.sourceName,{characters:captured.good.characters,weapons:captured.good.weapons})}>{filtering?(chs?'更新预览中…':'Updating…'):(chs?'核对合并':'Review merge')}</button>
    </div>}
    <div className="giao-capture-footer"><p>{chs?'仅采集程序使用管理员权限 · 等待上限3分钟':'Only capture needs administrator access · Up to 3 minutes'}</p><div className="flex gap-2.5">
      {!running&&<button type="button" disabled={!available} onClick={() => void start()} className="amg-primary-btn h-9 px-4 rounded-lg text-xs cursor-pointer disabled:opacity-40 flex items-center gap-2"><Play className="w-3.5 h-3.5 fill-current"/>{captured?(chs?'重新采集':'Capture again'):(chs?'开始抓包导入':'Start capture')}</button>}
      {running && <button type="button" disabled={stopping} onClick={() => void stop()} className="h-9 px-3.5 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary hover:text-giao-text text-xs font-medium giao-press cursor-pointer flex items-center gap-1.5 disabled:opacity-40"><Square className="w-3.5 h-3.5"/>{stopping?(chs?'正在停止…':'Stopping…'):(chs?'停止':'Stop')}</button>}
    </div></div>
    <details className="text-xs text-giao-text-muted leading-relaxed"><summary className="cursor-pointer w-fit">{chs?'重新采集与授权说明':'Recapture and permission help'}</summary><div className="mt-2 space-y-1.5"><p>{chs?'重启 GIAO 后，如果游戏还停在登录门，请退出游戏，再从启动器重新启动后采集。':'After restarting GIAO, do not enter through an old login gate. Exit Genshin and launch it again before capture.'}</p><p>{chs?'若未见授权弹窗，请检查任务栏闪烁的盾牌图标、杀毒软件拦截记录，或右键「以管理员身份运行」GIAO。':'If no permission prompt appears, check the taskbar shield icon and antivirus history, or run GIAO as administrator.'}</p></div></details>
    {showConsent && <div role="dialog" aria-modal="true" aria-label={chs ? '抓包导入说明' : 'Capture information'} onClick={() => setShowConsent(false)} className="giao-modal-backdrop fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-4">
      <div onClick={e => e.stopPropagation()} className="giao-modal-panel max-w-lg w-full rounded-xl bg-giao-card border border-giao-hairline-strong p-5 shadow-2xl space-y-4">
        <h3 className="text-sm font-medium text-giao-text">{chs ? '首次使用抓包导入' : 'Before using packet capture'}</h3>
        <p className="text-xs text-giao-text-secondary leading-relaxed">{chs ? '此功能读取原神登录时的网络数据，需要为独立采集程序授予管理员权限。游戏协议更新可能导致采集失败。是否使用第三方抓包工具，请根据游戏服务条款自行决定。采集结果在你确认合并后写入当前存档，合并前自动创建快照。' : 'This feature reads Genshin network data during login and requires administrator permission for the capture program. Protocol updates may interrupt capture. Decide whether to use third-party capture tools according to the game terms. Review data before merging. A snapshot is created before changes.'}</p>
        <div className="flex gap-2 justify-end pt-1">
          <button type="button" onClick={() => setShowConsent(false)} className="h-8 px-3 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary hover:text-giao-text text-xs font-medium giao-press cursor-pointer">{chs ? '取消' : 'Cancel'}</button>
          <button type="button" onClick={() => { localStorage.setItem('giao.captureConsent.v1', 'yes'); setConsent(true); setShowConsent(false); }} className="amg-primary-btn h-8 px-3.5 rounded-lg text-xs cursor-pointer">{chs ? '已了解，启用抓包导入' : 'Enable packet import'}</button>
        </div>
      </div>
    </div>}
  </section>;
}
