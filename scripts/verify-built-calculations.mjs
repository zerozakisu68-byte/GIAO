/** Post-build release gate: execute independent contracts through shipped IPC. */
import {fork} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
import {build} from 'esbuild'
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'giao-contracts-'))
const fixture=path.join(temp,'contracts.cjs')
let child
try {
  await build({entryPoints:[path.join(root,'packages/go-bridge/src/__tests__/fixtures/calculationContracts069.ts')],outfile:fixture,bundle:true,platform:'node',format:'cjs',logLevel:'silent'})
  const {calculationContracts069,verifyCalculationContracts069}=createRequire(import.meta.url)(fixture)
  child=fork(path.join(root,'apps/desktop/dist-electron/evaluationProcess.cjs'),[],{stdio:['ignore','ignore','pipe','ipc'],windowsHide:true})
  let next=0,stderr='';const pending=new Map()
  child.stderr.on('data',d=>stderr+=d)
  const fail=error=>{for(const p of pending.values()){clearTimeout(p.timer);p.reject(error)}pending.clear()}
  child.on('error',fail);child.on('exit',code=>fail(Error(`Built evaluation exited ${code}: ${stderr}`)))
  child.on('message',m=>{const p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);m.type==='error'?p.reject(Error(m.message)):p.resolve(m.response)})
  const run=(mode,request)=>new Promise((resolve,reject)=>{const id=++next,timer=setTimeout(()=>{pending.delete(id);reject(Error(`Contract IPC timeout: ${id}`))},30000);pending.set(id,{resolve,reject,timer});child.send({id,mode,request})})
  const live={},sheet={}
  for(const {id,request} of calculationContracts069) {
    live[id]=await run('live',request)
    sheet[id]={...live[id],...await run('sheet',request)}
  }
  const a=verifyCalculationContracts069(live),b=verifyCalculationContracts069(sheet)
  console.log(`Built calculation contracts passed: ${calculationContracts069.length} cases, ${a+b} independent live/sheet checks`)
} finally {
  child?.kill()
  const cleanup=path.resolve(temp)
  if(path.dirname(cleanup)!==path.resolve(os.tmpdir()) || !path.basename(cleanup).startsWith('giao-contracts-')) throw Error('Unexpected temporary contract directory')
  fs.rmSync(cleanup,{recursive:true,force:true})
}
