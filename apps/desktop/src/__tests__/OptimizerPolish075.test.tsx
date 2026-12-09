import React from 'react'
import {afterEach,expect,test,vi} from 'vitest'
import {cleanup,fireEvent,render,screen,within} from '@testing-library/react'
import {getGameNames,type ICachedArtifact,type LiveTeamSnapshotResponse} from '@giao/go-bridge'
import {LiveStatsPanel} from '../components/optimizer/LiveStatsPanel'
import {ResultBuildArtifactCard} from '../components/optimizer/ResultBuildArtifactCard'
import fixture from '../../../../packages/go-bridge/src/__tests__/fixtures/durin-go-dark-pyro-cup.json'
afterEach(cleanup)
const snapshot:LiveTeamSnapshotResponse={stats:{hp:30000,atk:3456.7,def:999.2,eleMas:234.56,enerRech_:1.456,critRate_:1,uncappedCritRate_:1.123,critDMG_:2.345,heal_:0,pyro_dmg_:.466,hydro_dmg_:0,electro_dmg_:0,cryo_dmg_:0,anemo_dmg_:0,geo_dmg_:0,dendro_dmg_:0,physical_dmg_:0,all_dmg_:.15},targetValue:123456.78,targetAvg:123456.78,targetCrit:150000,targetNonCrit:50000,frameBreakdown:[],teammateStats:[],buffImpacts:{}}
function props():React.ComponentProps<typeof LiveStatsPanel>{return{mode:'summary',locale:'chs',gameNames:getGameNames(),charKey:'HuTao',mainElement:'pyro',charLevel:90,charAscension:6,constellation:0,talentAuto:9,talentSkill:9,talentBurst:9,onCharLevelChange:vi.fn(),onConstellationChange:vi.fn(),onTalentAutoChange:vi.fn(),onTalentSkillChange:vi.fn(),onTalentBurstChange:vi.fn(),weaponKey:'StaffOfHoma',weaponLevel:90,weaponAscension:6,refinement:1,onWeaponLevelChange:vi.fn(),onRefinementChange:vi.fn(),onOpenCharPicker:vi.fn(),onOpenWeaponPicker:vi.fn(),rosterSlots:[{slotIdx:0,charKey:'HuTao'}],onFieldSlot:0,onFieldSlotChange:vi.fn(),equippedCount:5,targetMode:'single',targetLabel:'测试重击',critMode:'avg',liveSnapshot:snapshot,liveLoading:false,running:false,onRunOptimize:vi.fn(),onCancelOptimize:vi.fn(),showSubstatPriority:false}}

test('property layout preserves uncapped CR, precision, extra damage and comparison deltas; keyboard opens the original property',()=>{
 const p={...props(),onInspectStat:vi.fn(),compareStats:{...snapshot.stats,hp:29000,uncappedCritRate_:1.1}},view=render(<LiveStatsPanel {...p}/>),cells=view.container.querySelectorAll('.live-stats-cell')
 expect(cells).toHaveLength(9)
 for(const [key,value]of [['hp','30,000'],['atk','3,456.7'],['eleMas','234.56'],['critRate_','112.3%'],['all_dmg_','15.0%']])expect(view.container.querySelector(`[data-stat="${key}"]`)).toHaveTextContent(value!)
 const hp=view.container.querySelector('[data-stat="hp"]')!
 expect(hp).toHaveTextContent('+1,000');expect(view.container.querySelector('[data-stat="critRate_"]')).toHaveTextContent('+2.3%')
 fireEvent.keyDown(hp,{key:'Enter'});fireEvent.keyDown(hp,{key:' '});fireEvent.click(hp)
 expect(p.onInspectStat.mock.calls).toEqual([['hp'],['hp'],['hp']])
 const original=snapshot.stats;view.rerender(<LiveStatsPanel {...p} liveLoading/>);expect(snapshot.stats).toBe(original)
 expect(screen.getByRole('status')).toHaveTextContent('伤害更新中…');expect(screen.getAllByText('123,457').length).toBeGreaterThan(0)
 view.rerender(<LiveStatsPanel {...p} liveSnapshot={null}/>);expect(view.container.querySelectorAll('.live-stats-cell')).toHaveLength(0);expect(screen.getByText('—')).toBeInTheDocument()
})

test('character edits and all original optimize and comparison actions retain their payloads',()=>{
 const p={...props(),mode:'edit' as const,onCompareInvestments:vi.fn(),onCompareMainStats:vi.fn(),onCompareWeapons:vi.fn(),onCompareSetSwaps:vi.fn(),onViewEquipment:vi.fn()},view=render(<LiveStatsPanel {...p}/>)
 fireEvent.change(screen.getByLabelText('角色等级突破档位'),{target:{value:'80:5'}});expect(p.onCharLevelChange).toHaveBeenLastCalledWith(80,5)
 fireEvent.change(screen.getByLabelText('角色命座'),{target:{value:'2'}});expect(p.onConstellationChange).toHaveBeenLastCalledWith(2)
 for(const [name,fn]of [['命座 / 金数',p.onCompareInvestments],['主词条·极限',p.onCompareMainStats],['武器对比',p.onCompareWeapons],['换套对比',p.onCompareSetSwaps],['查看圣遗物',p.onViewEquipment]] as const){fireEvent.click(screen.getByText(name));expect(fn).toHaveBeenCalledOnce()}
 fireEvent.click(screen.getByText('为 胡桃 优化圣遗物'));expect(p.onRunOptimize).toHaveBeenCalledOnce()
 view.rerender(<LiveStatsPanel {...p} running/>);fireEvent.click(screen.getByText('停止计算'));expect(p.onCancelOptimize).toHaveBeenCalledOnce()
 expect(view.container.querySelector('.live-damage-card')!.compareDocumentPosition(view.container.querySelector('.live-final-stats')!)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})

test('artifact presentation keeps complete main value, every substat, lock and owner plus the details callback',()=>{
 const artifact={...fixture.artifacts[0],slotKey:'goblet',mainStatKey:'pyro_dmg_',mainStatVal:46.6,lock:true,location:'HuTao'} as unknown as ICachedArtifact,onClick=vi.fn()
 const view=render(<ResultBuildArtifactCard artifact={artifact} charKey="HuTao" gameNames={getGameNames()} locale="chs" onClick={onClick}/>),button=screen.getByRole('button')
 expect(within(button).getByText('46.6%')).toBeInTheDocument();expect(screen.getByLabelText('已锁定')).toBeInTheDocument();expect(screen.getByAltText('胡桃')).toBeInTheDocument()
 expect(view.container.querySelectorAll('.result-artifact-substats > div')).toHaveLength(artifact.substats.filter(s=>s.key).length)
 fireEvent.click(button);expect(onClick).toHaveBeenCalledOnce()
})
