// @vitest-environment node
import {parseCaptureBundle} from '../captureImport'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {expect,test} from 'vitest'
const root=path.resolve(__dirname,'../../../..')
const exe=path.join(root,'capture/dist/giao-capture.exe')
test('standalone capture executable loads its external protocol without elevation or capture',()=>{
 const result=execFileSync(exe,['--check','--protocol',path.join(root,'capture/dist/protocol')],{encoding:'utf8',windowsHide:true,timeout:10000})
 expect(JSON.parse(result)).toEqual({protocolReady:true,version:'0.6.1'})
})
test('standalone capture rejects incompatible protocol schema',()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'giao-protocol-'))
 try{
  fs.writeFileSync(path.join(tmp,'manifest.json'),JSON.stringify({schemaVersion:999,decoderRevision:'test',ports:[22101]}))
  expect(()=>execFileSync(exe,['--check','--protocol',tmp],{windowsHide:true,timeout:10000,stdio:'pipe'})).toThrow()
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
})

test('actual Rust serialized equipment enters the real desktop capture parser',()=>{
 const result=execFileSync(exe,['--check','--fixture','--protocol',path.join(root,'capture/dist/protocol')],{encoding:'utf8',windowsHide:true,timeout:10000})
 const native=JSON.parse(result)
 expect(native.good.weapons[0].gameId).toBe('9007199254740995')
 expect(native.good.weapons[0]).not.toHaveProperty('game_id')
 expect(native.good.artifacts[0].gameId).toBe('9007199254740993')
 const bundle=parseCaptureBundle(native)
 expect(bundle.weapons).toEqual(['9007199254740995'])
 expect(bundle.artifacts[0]?.gameId).toBe('9007199254740993')
 expect(bundle.artifacts[0]?.rollRecords[0]).toEqual({affixId:1,key:'critRate_',value:3.889})
 expect(bundle.good.characters?.[0]?.talent).toEqual({auto:9,skill:9,burst:9})
})
