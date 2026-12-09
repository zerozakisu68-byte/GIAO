import { expect, test } from 'vitest'
import { createArtifactStatEvaluator, evaluateCharacterBuild, evaluateFullDamageSheet, evaluateLiveTeamSnapshot, type LiveTeamSnapshotResponse } from '../index'
import { calculationContracts069, verifyCalculationContracts069 } from './fixtures/calculationContracts069'

test('independent skill-rule contracts cover full, compiled, live and sheet paths', () => {
  const live: Record<string,LiveTeamSnapshotResponse>={}, full: typeof live={}, compiled: typeof live={}, sheets: typeof live={}
  for(const {id,request} of calculationContracts069) {
    live[id]=evaluateLiveTeamSnapshot(request)
    full[id]={...live[id]!,...evaluateCharacterBuild(request)}
    compiled[id]={...live[id]!,targetValue:createArtifactStatEvaluator(request).score(request.artifacts)}
    sheets[id]={...live[id]!,targetValue:evaluateFullDamageSheet(request).targetValue}
  }
  for(const path of [live,full,compiled,sheets]) expect(verifyCalculationContracts069(path)).toBeGreaterThan(30)
  // Prove the gate rejects the exact shared-formula failure modes; equality
  // between fast/full paths alone would accept all four corruptions.
  const missingSwirl=structuredClone(live)
  missingSwirl['qiqi-ss-on']!.targetValue=missingSwirl['qiqi-ss-off']!.targetValue
  expect(()=>verifyCalculationContracts069(missingSwirl)).toThrow('Qiqi C6 ss')
  const doubledSelf=structuredClone(live)
  doubledSelf['linnea-active-0']!.stats.eleMas*=2
  expect(()=>verifyCalculationContracts069(doubledSelf)).toThrow('Linnea self route')
  const stackedWeapon=structuredClone(live)
  stackedWeapon['freedom-both']!.targetValue*=1.1
  expect(()=>verifyCalculationContracts069(stackedWeapon)).toThrow('Freedom duplicate')
  const missingElevation=structuredClone(live)
  missingElevation['odette-sc-plus']!.targetValue=missingElevation['odette-sc']!.targetValue*(2.2/1.2)
  expect(()=>verifyCalculationContracts069(missingElevation)).toThrow('Odette sc')
  const unlockedAtC0=structuredClone(live)
  unlockedAtC0['unlock-Yoimiya-off']!.targetValue=unlockedAtC0['unlock-Yoimiya-on']!.targetValue
  expect(()=>verifyCalculationContracts069(unlockedAtC0)).toThrow('Yoimiya locked attack')
})
