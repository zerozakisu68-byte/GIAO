import { createRequire } from 'node:module'
import { parentPort, workerData } from 'node:worker_threads'
import {
  optimizeArtifactsSync,
  compareInvestments,
  type InvestmentRequest,
  compareWeapons,
  compareMainStats,
  type MainStatCompareRequest,
  evaluateLiveTeamSnapshot,
  evaluateFullDamageSheet,
  type LiveTeamSnapshotRequest,
  type FullDamageSheetRequest,
  type WeaponCompareRequest,
  finalizeOptimizeBuilds,
  prepareOptimizeShardPlan,
  registerBetaPack,
  runOptimizeWorksChunk,
  type BetaPackPlugin,
  type OptimizeArtifactsRequest,
  type OptimizeRawBuild,
  type OptimizeShardPlan,
  type OptimizeWorkItem,
  type Progress,
} from '@giao/go-bridge'

if (!parentPort) {
  throw new Error('optimizerWorker must run inside a Node worker_thread')
}

let msgCancelled = false
parentPort.on('message', (msg: { type?: string }) => {
  if (msg?.type === 'cancel') {
    msgCancelled = true
  }
})

type WorkerPayload =
  | {mode:'mainStats';request:MainStatCompareRequest;betaPackPath?:string|null;cancelSab?:SharedArrayBuffer}
  | {mode:'investment';request:InvestmentRequest;betaPackPath?:string|null;cancelSab?:SharedArrayBuffer}
  | {mode:'live';request:LiveTeamSnapshotRequest;betaPackPath?:string|null;cancelSab?:SharedArrayBuffer}
  | {mode:'sheet';request:FullDamageSheetRequest;betaPackPath?:string|null;cancelSab?:SharedArrayBuffer}
  | { mode:'compareWeapons'; request:WeaponCompareRequest; betaPackPath?:string|null; cancelSab?:SharedArrayBuffer }
  | {
      mode: 'prepare'
      betaPackPath?: string | null
      cancelSab?: SharedArrayBuffer
      request: OptimizeArtifactsRequest
    }
  | {
      mode: 'shard'
      betaPackPath?: string | null
      cancelSab?: SharedArrayBuffer
      nodes: OptimizeShardPlan['pruned']['nodes']
      minimum: number[]
      candidates: OptimizeShardPlan['pruned']['candidates']
      works: OptimizeWorkItem[]
      fastPlan?: OptimizeShardPlan['fastPlan']
      shard?: { index: number; count: number }
      topN: number
      sharedTopNBound?: SharedArrayBuffer
      detectTies?: boolean
    }
  | {
      mode: 'finalize'
      betaPackPath?: string | null
      cancelSab?: SharedArrayBuffer
      request: OptimizeArtifactsRequest
      plan: OptimizeShardPlan
      builds: OptimizeRawBuild[]
      progress: Progress
      cancelled?: boolean
    }
  | (OptimizeArtifactsRequest & {
      mode?: 'full'
      betaPackPath?: string | null
      cancelSab?: SharedArrayBuffer
    })

const persistent = workerData?.mode === 'engine_service'
let betaLoaded = false
function execute(payload: WorkerPayload) {
if (!parentPort) throw new Error('optimizerWorker requires a parent port')
let awaitReference = false
try {
  const cancelView = payload?.cancelSab ? new Int32Array(payload.cancelSab) : null
  const shouldCancel = () =>
    msgCancelled || (cancelView !== null && Atomics.load(cancelView, 0) !== 0)

  if (payload?.betaPackPath && !betaLoaded) {
    const req = createRequire(__filename)
    const mod = req(payload.betaPackPath) as {
      default?: BetaPackPlugin | { default?: BetaPackPlugin }
    } & BetaPackPlugin
    const plugin =
      (mod?.default as { default?: BetaPackPlugin })?.default ??
      (mod?.default as BetaPackPlugin) ??
      mod
    if (plugin && plugin.manifest) {
      registerBetaPack(plugin)
    }
    betaLoaded = true
  }

  if (payload.mode === 'investment') {
    let lastProgress = 0
    const response = compareInvestments(payload.request, { shouldCancel, onProgress: response => {
      const now = Date.now()
      if (now - lastProgress >= 250 || response.rows.length + (response.baseline ? 1 : 0) === response.total) {
        lastProgress = now
        parentPort!.postMessage({type:'investment_progress', response})
      }
    } })
    parentPort.postMessage({type:'investment_done', response})
  } else if(payload.mode==='live'||payload.mode==='sheet'){
    const response=payload.mode==='live'?evaluateLiveTeamSnapshot(payload.request):evaluateFullDamageSheet(payload.request)
    parentPort.postMessage({type:'evaluation_done',response})
  } else if(payload.mode==='mainStats') {
    const response=compareMainStats(payload.request,{shouldCancel,onProgress:(done,total)=>parentPort!.postMessage({type:'mainStats_progress',done,total})})
    parentPort.postMessage({type:'mainStats_done',response})
  } else if(payload.mode==='compareWeapons') {
    parentPort.postMessage({type:'weapons_done',response:compareWeapons(payload.request,shouldCancel)})
  } else if (payload && 'mode' in payload && payload.mode === 'prepare') {
    if (shouldCancel()) {
      parentPort.postMessage({ type: 'cancelled' })
    } else {
      const plan = prepareOptimizeShardPlan(payload.request)
      if (shouldCancel()) {
        parentPort.postMessage({ type: 'cancelled' })
      } else if (plan.emptyResponse) {
        parentPort.postMessage({ type: 'empty', response: plan.emptyResponse })
      } else {
        parentPort.postMessage({ type: 'prepared', plan })
      }
    }
  } else if (payload && 'mode' in payload && payload.mode === 'finalize') {
    if (shouldCancel() || payload.cancelled) {
      parentPort.postMessage({ type: 'cancelled' })
    } else {
      const response = finalizeOptimizeBuilds(
        payload.request,
        payload.plan,
        payload.builds,
        payload.progress,
        false,
      )
      if (shouldCancel()) {
        parentPort.postMessage({ type: 'cancelled' })
      } else {
        parentPort.postMessage({ type: 'finalized', response })
      }
    }
  } else if (payload && 'mode' in payload && payload.mode === 'shard') {
    const chunk = runOptimizeWorksChunk(
      {
        nodes: payload.nodes,
        minimum: payload.minimum,
        candidates: payload.candidates,
        works: payload.works,
        fastPlan: payload.fastPlan,
        shard: payload.shard,
        topN: payload.topN,
      },
      {
        sharedTopNBound: payload.sharedTopNBound,
        detectTies: payload.detectTies,
        onBuilds: payload.sharedTopNBound ? builds => parentPort!.postMessage({ type: 'builds', builds }) : undefined,
        onDelta: (delta) => {
          parentPort!.postMessage({ type: 'delta', delta })
        },
        shouldCancel,
      }
    )
    awaitReference = Boolean(payload.detectTies)
    parentPort.postMessage({ type: 'shard_done', chunk })
    // Reuse an existing thread for rare tied-boundary verification, preserving
    // the original work traversal instead of inventing a new tie ordering.
    parentPort.on('message', (message: { type?: string; input?: Parameters<typeof runOptimizeWorksChunk>[0] }) => {
      if (message.type !== 'reference' || !message.input) return
      try {
        const verified = runOptimizeWorksChunk(message.input, { shouldCancel,
          onDelta: delta => parentPort!.postMessage({ type: 'reference_delta', delta }) })
        parentPort!.postMessage({ type: 'reference_done', chunk: verified })
      } catch (error) {
        parentPort!.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) })
      } finally { parentPort!.close() }
    })
  } else {
    const response = optimizeArtifactsSync(payload as OptimizeArtifactsRequest, {
      onProgress: (progress) => {
        parentPort!.postMessage({ type: 'progress', progress })
      },
      shouldCancel,
    })
    parentPort.postMessage({ type: 'done', response })
  }
} catch (error) {
  parentPort.postMessage({
    type: 'error',
    message: error instanceof Error ? error.message : String(error),
  })
} finally {
  if (!persistent && !awaitReference) parentPort!.close()
}
}

if (persistent) {
  parentPort.on('message', (message: { type?: string; payload?: WorkerPayload }) => {
    if (message.type !== 'engine_task' || !message.payload) return
    msgCancelled = false
    execute(message.payload)
  })
} else execute(workerData as WorkerPayload)
