import {expect,test} from 'vitest'
import {getCondCatalog,getCondDescription,getFormulaNames,getLocalizedFormulaName} from '../index'

test('damage formulas do not inherit stamina or healing names; real stamina entries retain their names',()=>{
  expect(getLocalizedFormulaName('Neuvillette','charged_judgment','chs')).toBe('重击·衡平推裁伤害')
  expect(getLocalizedFormulaName('Neuvillette','charged_stam','chs')).toContain('体力消耗')
  for(const [sheet,key] of [['Bennett','charged_2_pyro'],['Keqing','charged_1_electro'],['Charlotte','burstDmg'],['Sayu','darumaDmg'],['TravelerCryo','lockedPassive_stellarconductDmg2']]){
    expect(getFormulaNames()[sheet!]![key!]!.chs).toContain('伤害')
    expect(getFormulaNames()[sheet!]![key!]!.chs).not.toMatch(/体力消耗|治疗量/)
  }
})
test('Mizuki signature distinguishes swirl, skill hit and burst hit; split C6 lists retain their engine values',()=>{
  const c=getCondCatalog()
  expect(c.SunnyMorningSleepIn!.swirl!.label.chs).toContain('扩散')
  expect(c.SunnyMorningSleepIn!.afterSkill!.label.chs).toContain('战技命中')
  expect(c.SunnyMorningSleepIn!.afterBurst!.label.chs).toContain('爆发命中')
  expect(c.SolarPearl!.solarShineNormal!.label.chs).toContain('普攻命中')
  expect(c.SolarPearl!.solarShineSkillBurst!.label.chs).toContain('战技或爆发命中')
  for(const kind of ['Lunarcharged','Lunarbloom','Lunarcrystallize']){
    expect(c.Columbina![`c6${kind}`]!.section).toBe('constellation6')
    expect(c.Columbina![`c6${kind}`]!.minConstellation).toBe(6)
    expect(c.Columbina![`c6${kind}`]!.list).toEqual([kind.toLowerCase()])
  }
})


test('weapon original descriptions follow refinement for all exported ranks',()=>{
 const defs=getCondCatalog();
 expect(getCondDescription(defs.SunnyMorningSleepIn!.afterBurst!,1)?.chs).toContain('32');
 expect(getCondDescription(defs.SunnyMorningSleepIn!.afterBurst!,5)?.chs).toContain('64');
 expect(getCondDescription(defs.SunnyMorningSleepIn!.afterSkill!,5)?.chs).toContain('192');
 expect(getCondDescription(defs.WolfsGravestone!.WolfishTracker!,5)?.chs).toContain('80%');
});
