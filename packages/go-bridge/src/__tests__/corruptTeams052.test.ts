import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { DatabaseRegistry, type SavedTeamPreset } from '../index'
const roots:string[]=[]
afterEach(()=>{for(const p of roots.splice(0))fs.rmSync(p,{recursive:true,force:true})})
test('damaged or wrongly shaped team files cannot be silently overwritten, and snapshot recovery preserves damaged bytes',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'giao-corrupt-teams-'));roots.push(root)
  const registry=new DatabaseRegistry(root)
  const preset={name:'existing team'} as SavedTeamPreset
  registry.saveTeam(preset,'default')
  const snapshot=registry.createSnapshot('default','valid')
  const file=registry.teamsFilePath('default')
  for(const broken of ['{broken','{}','[null]']){
    fs.writeFileSync(file,broken)
    expect(()=>registry.listTeams('default')).toThrow('原文件已保留')
    expect(()=>registry.saveTeam({...preset,name:'new team'},'default')).toThrow()
    expect(fs.readFileSync(file,'utf8')).toBe(broken)
  }
  registry.restoreSnapshot('default',snapshot.id)
  expect(registry.listTeams('default')[0]!.name).toBe('existing team')
  const preserved=fs.readdirSync(path.dirname(file)).find(n=>n.startsWith(path.basename(file)+'.corrupt-'))!
  expect(fs.readFileSync(path.join(path.dirname(file),preserved),'utf8')).toBe('[null]')
})
