// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {test,expect} from 'vitest'
import {loadBetaPackFromDirectory} from '../betaLoader'

test('missing and broken Beta pack loading never modifies user files',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'giao-beta-loader-'))
  try {
    const beta=path.join(root,'beta');fs.mkdirSync(beta)
    const data=path.join(root,'user-beta.json');const original='{"characters":["Vesna"],"location":"Vesna"}'
    fs.writeFileSync(data,original)
    const absent=loadBetaPackFromDirectory(beta)
    expect(absent.plugin).toBeNull();expect(absent.warning).toMatch(/保留/)
    fs.writeFileSync(path.join(beta,'manifest.json'),'{}')
    fs.writeFileSync(path.join(beta,'pack.cjs'),'throw new Error("broken test pack")')
    const broken=loadBetaPackFromDirectory(beta)
    expect(broken.plugin).toBeNull();expect(broken.warning).toMatch(/保留/)
    expect(fs.readFileSync(data,'utf8')).toBe(original)
    const valid=loadBetaPackFromDirectory(path.resolve(__dirname,'../../../../beta'))
    expect(valid.warning).toBeUndefined();expect(valid.plugin?.manifest).toBeTruthy()
  } finally {fs.rmSync(root,{recursive:true,force:true})}
})
