import {expect,test} from 'vitest'
import {formulaDisplayElement} from '../engine/PureHelpers'
import {evaluateFullDamageSheet,listCharacterFormulas} from '../engine/OptimizerAdapter'
test('infer-element attacks follow infusion while explicit and non-damage projects keep their element',()=>{
 for(const group of ['normal','charged','plunging'])expect(formulaDisplayElement({group,dim:'dmg'},'pyro')).toBe('pyro')
 expect(formulaDisplayElement({group:'charged',dim:'dmg',element:'cryo'},'pyro')).toBe('cryo')
 expect(formulaDisplayElement({group:'charged',dim:'dmg',element:'physical'},'pyro')).toBe('physical')
 expect(formulaDisplayElement({group:'skill',dim:'dmg'},'pyro')).toBeUndefined()
 expect(formulaDisplayElement({group:'charged',dim:'heal'},'pyro')).toBeUndefined()
})
test('Hu Tao full sheet reports infused charged attack as Pyro',()=>{
 const target=listCharacterFormulas('HuTao').find(f=>f.name==='charged')!
 const result=evaluateFullDamageSheet({character:{key:'HuTao',level:90,ascension:6,constellation:0,talent:{auto:9,skill:9,burst:9}},weapon:{key:'StaffOfHoma',level:90,ascension:6,refinement:1,location:'HuTao',lock:false},artifacts:[],targetTag:target.tag,conditionals:[{src:'0',sheet:'HuTao',name:'GuideToAfterlifeVoyage',value:1}]})
 expect(result.formulas.find(f=>f.name==='charged')?.element).toBe('pyro')
})
