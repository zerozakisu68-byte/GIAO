// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {afterEach,expect,test} from 'vitest'
import {DatabaseRegistry,evaluateArtifactRV,type IArtifact} from '@giao/go-bridge'
import {parseCaptureBundle,computeFilteredCaptureDiff,computeCaptureDiff,applyCaptureMerge,withCaptureRecords} from '../captureImport'
const folders:string[]=[]
afterEach(()=>{for(const p of folders.splice(0))fs.rmSync(p,{recursive:true,force:true})})
function fixture(){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'giao-capture-'));folders.push(dir);const registry=new DatabaseRegistry(dir);return {registry,...registry.openSlot()}}
const artifact:IArtifact={setKey:'GladiatorsFinale',slotKey:'flower',rarity:5,level:0,mainStatKey:'hp',location:'HuTao',lock:false,substats:[{key:'critRate_',value:3.9},{key:'critDMG_',value:7.8},{key:'atk_',value:5.8}]}
function raw(id='9007199254740993'){
 return {accountKey:'a'.repeat(64),good:{format:'GOOD',version:3,source:'GIAO Capture',characters:[{key:'HuTao',level:90,ascension:6,constellation:2,talent:{auto:10,skill:8,burst:9}}],weapons:[{gameId:'9007199254740995',key:'StaffOfHoma',level:90,ascension:6,refinement:1,location:'HuTao',lock:false}],artifacts:[{...structuredClone(artifact),gameId:id,rollRecords:[{affixId:1,key:'critRate_',value:3.889},{affixId:2,key:'critDMG_',value:7.77},{affixId:3,key:'atk_',value:5.83}]}]}}
}
test('binds an old OCR artifact, preserves full-width ID and exact rolls, imports character and weapon, and survives reopen',()=>{
 const {registry,slotId,db,storage}=fixture();const id=db.arts.new(artifact);const bundle=parseCaptureBundle(raw())
 applyCaptureMerge(db,storage,computeCaptureDiff(db.arts.values,storage,bundle),{},bundle);registry.saveSlot(slotId,db,storage)
 const opened=registry.openSlot(slotId);expect(opened.db.arts.values).toHaveLength(1);expect(opened.db.chars.get('HuTao')?.constellation).toBe(2)
 expect(opened.db.chars.get('HuTao')?.talent.skill).toBe(8);expect(opened.db.weapons.values.find(w=>w.key==='StaffOfHoma')?.location).toBe('HuTao')
 const enriched=withCaptureRecords(opened.db.arts.values,opened.storage);expect(enriched[0]?.id).toBe(id)
 expect(enriched[0]?.substats[0]?.accurateValue).toBeCloseTo(3.889,6)
 expect(evaluateArtifactRV(enriched[0]!).substatBreakdown[0]?.rolls).toEqual([3.889])
 const again=computeCaptureDiff(opened.db.arts.values,opened.storage,bundle);applyCaptureMerge(opened.db,opened.storage,again,{},bundle)
 expect(opened.db.weapons.values.filter(w=>w.key==='StaffOfHoma')).toHaveLength(1);expect(opened.db.arts.values).toHaveLength(1)
})
test('same ID matches after reshaping, different ID with identical stats is a separate artifact',()=>{
 const {db,storage}=fixture();const bundle=parseCaptureBundle(raw());applyCaptureMerge(db,storage,computeCaptureDiff(db.arts.values,storage,bundle),{},bundle)
 const id=db.arts.values[0]!.id;db.arts.set(id,{...artifact,substats:[{key:'eleMas',value:23},{key:'critDMG_',value:7.8},{key:'atk_',value:5.8}]})
 const diff=computeCaptureDiff(db.arts.values,storage,bundle);expect(diff.items[0]?.existingId).toBe(id);expect(diff.addedCount).toBe(0)
 applyCaptureMerge(db,storage,diff,{},bundle)
 const other=parseCaptureBundle(raw('9007199254740994'));const newDiff=computeCaptureDiff(db.arts.values,storage,other)
 expect(newDiff.addedCount).toBe(1);expect(newDiff.missingCount).toBe(1)
})
test('rejects another account and malformed exact records before mutation',()=>{
 const {db,storage}=fixture();const bundle=parseCaptureBundle(raw());applyCaptureMerge(db,storage,computeCaptureDiff(db.arts.values,storage,bundle),{},bundle)
 expect(()=>computeCaptureDiff(db.arts.values,storage,{...bundle,accountKey:'b'.repeat(64)})).toThrow('账号')
 const broken=raw();broken.good.artifacts[0]!.rollRecords[0]!.value=8
 expect(()=>parseCaptureBundle(broken)).toThrow('档位');expect(db.arts.values).toHaveLength(1)
})
test('skipped added items are not bound and snapshots restore metadata with equipment',()=>{
 const {registry,slotId,db,storage}=fixture();const snap=registry.createSnapshot(slotId,'capture-test');const bundle=parseCaptureBundle(raw())
 const diff=computeCaptureDiff(db.arts.values,storage,bundle);applyCaptureMerge(db,storage,diff,{applyAdded:false},bundle)
 expect(db.arts.values).toHaveLength(0);registry.saveSlot(slotId,db,storage)
 registry.restoreSnapshot(slotId,snap.id);const restored=registry.openSlot(slotId)
 expect(restored.db.arts.values).toHaveLength(0);expect(restored.storage.getString('giao_capture_v1')).toBeUndefined()
})

test('known preview characters do not block import and their weapons and artifacts remain in the backpack',()=>{
 const input=raw();input.good.characters.push({...input.good.characters[0]!,key:'Manekin'},{...input.good.characters[0]!,key:'Manekina'})
 input.good.weapons[0]!.location='Manekin';(input.good.artifacts[0]! as unknown as {location:string}).location='Manekina'
 const original=JSON.stringify(input);const bundle=parseCaptureBundle(input)
 expect(bundle.good.characters?.map(c=>c.key)).toEqual(['HuTao'])
 expect(bundle.ignoredCharacterKeys).toEqual(['Manekin','Manekina'])
 expect(bundle.good.weapons).toHaveLength(1);expect(bundle.good.weapons![0]!.location).toBe('')
 expect(bundle.good.artifacts).toHaveLength(1);expect(bundle.good.artifacts![0]!.location).toBe('')
 expect(JSON.stringify(input)).toBe(original)
 const {db,storage}=fixture();applyCaptureMerge(db,storage,computeCaptureDiff(db.arts.values,storage,bundle),{},bundle)
 expect(db.chars.keys).not.toContain('Manekin');expect(db.chars.keys).not.toContain('Manekina')
 expect(db.arts.values).toHaveLength(1);expect(db.weapons.values.some(w=>w.key==='StaffOfHoma')).toBe(true)
})
test.each([
 ['characters','key','UnknownActualCharacter'],['weapons','key','UnknownActualWeapon'],['artifacts','setKey','UnknownActualSet'],
])('unknown %s names report the actual path and value without dropping real data',(section,key,value)=>{
 const input=raw();const list=input.good[section as keyof typeof input.good] as unknown as Record<string,unknown>[]
 list[0]![key]=value
 let message='';try{parseCaptureBundle(input)}catch(error){message=String(error)}
 expect(message).toContain(`${section}.0.${key}`);expect(message).toContain(value)
 expect(message).not.toContain('expected one of');expect(message.length).toBeLessThan(800)
})

test('accepts the original Rust snake-case weapon ID without losing precision',()=>{
 const input=raw();const weapon=input.good.weapons[0]! as unknown as Record<string,unknown>
 weapon.game_id=weapon.gameId;delete weapon.gameId
 expect(parseCaptureBundle(input).weapons).toEqual(['9007199254740995'])
})
test.each([
 [undefined,'缺失'],[0,'无效'],['0','无效'],['18446744073709551616','无效'],[9007199254740992,'无效'],
])('invalid weapon ID %s points to its actual field',(id,expected)=>{
 const input=raw();const weapon=input.good.weapons[0]! as unknown as Record<string,unknown>;weapon.gameId=id
 expect(()=>parseCaptureBundle(input)).toThrow('weapons.0.gameId')
 expect(()=>parseCaptureBundle(input)).toThrow(expected)
})
test('conflicting old and new weapon ID fields cannot bind the wrong item',()=>{
 const input=raw();(input.good.weapons[0]! as unknown as Record<string,unknown>).game_id='123'
 expect(()=>parseCaptureBundle(input)).toThrow('weapons.0 的 gameId 与 game_id 不一致')
})


test('level filtering preserves exact ID/roll alignment, skipped existing equipment and can be reversed',()=>{
 const {db,storage}=fixture();const input=raw();
 input.good.artifacts.push({...structuredClone(input.good.artifacts[0]!),gameId:'9007199254740996',level:4,location:''});
 const original=parseCaptureBundle(input);
 applyCaptureMerge(db,storage,computeCaptureDiff(db.arts.values,storage,original),{},original);
 const oldIds=db.arts.values.map(a=>a.id);
 const filtered=computeFilteredCaptureDiff(db.arts.values,storage,original,1);
 expect(filtered.bundle.artifacts.map(a=>a.gameId)).toEqual(['9007199254740996']);
 expect(filtered.bundle.good.artifacts?.map(a=>a.level)).toEqual([4]);
 expect(filtered.bundle.artifacts[0]?.rollRecords).toEqual(original.artifacts[1]?.rollRecords);
 expect(filtered.diff.missingCount).toBe(0);
 applyCaptureMerge(db,storage,filtered.diff,{deleteMissingIds:oldIds},filtered.bundle);
 expect(db.arts.values.map(a=>a.id)).toEqual(oldIds);
 const restored=computeFilteredCaptureDiff(db.arts.values,storage,original,0);
 expect(restored.diff.totalIncoming).toBe(2);expect(restored.diff.unchangedCount).toBe(2);
 const empty=computeFilteredCaptureDiff(db.arts.values,storage,original,20);
 expect(empty.diff.totalIncoming).toBe(0);expect(empty.diff.missingCount).toBe(0);
 applyCaptureMerge(db,storage,empty.diff,{},empty.bundle);
 expect(db.arts.values.map(a=>a.id)).toEqual(oldIds);
 expect(db.chars.get('HuTao')?.constellation).toBe(2);
 expect(original.artifacts).toHaveLength(2);
 expect(()=>computeFilteredCaptureDiff(db.arts.values,storage,original,-1)).toThrow('等级');
});

test('corrupt capture metadata degrades gracefully on read while still blocking unsafe merges',()=>{
 const {db,storage}=fixture();db.arts.new(artifact)
 storage.setString('giao_capture_v1','{broken json')
 const reported:unknown[]=[]
 const list=withCaptureRecords(db.arts.values,storage,err=>reported.push(err))
 expect(list).toHaveLength(1);expect(reported).toHaveLength(1)
 const bundle=parseCaptureBundle(raw())
 expect(()=>computeCaptureDiff(db.arts.values,storage,bundle)).toThrow()
})
