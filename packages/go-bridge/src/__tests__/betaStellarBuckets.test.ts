import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import {
  evaluateCharacterBuild,
  inspectFormulaDebug,
  listCharacterFormulas,
  optimizeArtifactsSync,
  registerBetaPack,
  type CharacterKey,
  type ICachedArtifact,
  type IWeapon,
  type WeaponKey,
} from '../index'
import fixture from './fixtures/durin-go-dark-pyro-cup.json'

const betaPackPath = path.resolve(__dirname, '../../../../beta/pack.cjs')

function withBetaPack(fn: () => void) {
  if (!fs.existsSync(betaPackPath)) return
  const reqMod = createRequire(import.meta.url)(betaPackPath)
  registerBetaPack(reqMod?.default?.default ?? reqMod?.default ?? reqMod)
  try {
    fn()
  } finally {
    registerBetaPack(null)
  }
}

function stepValue(steps: ReadonlyArray<{ label: string; value: number }> | undefined, label: string): number {
  const found = steps?.find((s) => s.label === label)
  if (!found) throw new Error(`Missing formula stage "${label}"`)
  return found.value
}

test('Beta teammates (Anastasya/Danica) do not subtract their A0/C2/C6 buckets from native Stellar reaction DMG%', () => {
  withBetaPack(() => {
    const targetTag = listCharacterFormulas('Sandrone').find((f) => f.name === 'charged_beamStellarDmg')!.tag
    const req = {
      character: {
        key: 'Sandrone' as CharacterKey,
        level: 90,
        ascension: 6 as const,
        constellation: 0,
        talent: { auto: 10, skill: 10, burst: 10 },
      },
      weapon: {
        key: 'FavoniusGreatsword' as WeaponKey,
        level: 90,
        ascension: 6 as const,
        refinement: 1 as const,
        location: 'Sandrone' as IWeapon['location'],
        lock: false,
      },
      artifacts: [] as ICachedArtifact[],
      targetTag,
      critMode: 'avg' as const,
      teammates: [
        {
          character: {
            key: 'Anastasya' as CharacterKey,
            level: 90,
            ascension: 6 as const,
            constellation: 6,
            talent: { auto: 9, skill: 9, burst: 9 },
          },
          weapon: {
            key: 'FavoniusWarbow' as WeaponKey,
            level: 90,
            ascension: 6 as const,
            refinement: 1 as const,
            location: 'Anastasya' as IWeapon['location'],
            lock: false,
          },
          statOverrides: { atk: 2000 },
        },
        {
          character: {
            key: 'Danica' as CharacterKey,
            level: 90,
            ascension: 6 as const,
            constellation: 6,
            talent: { auto: 9, skill: 9, burst: 9 },
          },
          weapon: {
            key: 'FavoniusGreatsword' as WeaponKey,
            level: 90,
            ascension: 6 as const,
            refinement: 1 as const,
            location: 'Danica' as IWeapon['location'],
            lock: false,
          },
          statOverrides: { atk: 2000 },
        },
      ],
      conditionals: [
        { src: '0' as const, sheet: 'Sandrone', name: 'a0StellarRadianceSc', value: 'on' },
        { src: '1' as const, sheet: 'Anastasya', name: 'blessing', value: 'mercy' },
        { src: '1' as const, sheet: 'Anastasya', name: 'honorMode', value: 'none' },
        { src: '1' as const, sheet: 'Anastasya', name: 'qBuffActive', value: 0 },
        { src: '2' as const, sheet: 'Danica', name: 'anchorActive', value: 1 },
        { src: '2' as const, sheet: 'Danica', name: 'form', value: 'none' },
      ],
    }

    const snap = evaluateCharacterBuild(req)
    const debug = inspectFormulaDebug(req)
    const steps = debug.readable?.steps
    const emBonus = (6 * snap.stats.eleMas) / (snap.stats.eleMas + 2000)
    const sandroneA0 = Math.min(snap.stats.atk * 0.00007, 0.14)

    expect(stepValue(steps, '精通与反应增伤')).toBeCloseTo(1 + emBonus, 6)
    expect(stepValue(steps, '基础伤害提升')).toBeCloseTo(1 + sandroneA0 + 0.14 + 0.14, 6)
    expect(stepValue(steps, '独立伤害提升')).toBeCloseTo(1 + 0.05 + 0.1 + 0.15, 6)

    const artifacts = fixture.artifacts.map((a) => ({ ...a, location: '' })) as unknown as ICachedArtifact[]
    const solved = optimizeArtifactsSync({
      ...req,
      weapon: { ...req.weapon, id: 'test' },
      allArtifacts: artifacts,
      allowRainbow5: true,
      topN: 1,
    })
    expect(solved.builds[0]!.targetValue).toBeCloseTo(
      evaluateCharacterBuild({
        ...req,
        artifacts: Object.values(solved.builds[0]!.artifactIds)
          .filter(Boolean)
          .map((id) => artifacts.find((a) => a.id === id)!),
      }).targetValue,
      6
    )
  })
})

test('Beta DPS (Anastasya/Danica) keep exact 0% false subtraction in Stellar reaction DMG%', () => {
  withBetaPack(() => {
    const anaReq = {
      character: {
        key: 'Anastasya' as CharacterKey,
        level: 90,
        ascension: 6 as const,
        constellation: 6,
        talent: { auto: 9, skill: 10, burst: 10 },
      },
      weapon: {
        key: 'FavoniusWarbow' as WeaponKey,
        level: 90,
        ascension: 6 as const,
        refinement: 1 as const,
        location: 'Anastasya' as IWeapon['location'],
        lock: false,
      },
      artifacts: [] as ICachedArtifact[],
      targetTag: listCharacterFormulas('Anastasya' as CharacterKey).find((f) => f.name === 'skill_lance1ScDmg')!.tag,
      critMode: 'avg' as const,
      conditionals: [
        { src: '0' as const, sheet: 'Anastasya', name: 'blessing', value: 'glory' },
        { src: '0' as const, sheet: 'Anastasya', name: 'honorMode', value: 'none' },
      ],
    }
    const anaSnap = evaluateCharacterBuild(anaReq)
    const anaDebug = inspectFormulaDebug(anaReq)
    const anaEmBonus = (6 * anaSnap.stats.eleMas) / (anaSnap.stats.eleMas + 2000)
    expect(anaEmBonus).toBeCloseTo(0, 6)
    // When reaction DMG% + EM bonus = 0%, the multiplier is 1.0 and inspectFormulaDebug omits ×1.0 steps
    // (before the fix it was 1 - 0.14 - 0.05 - 0.20 = 0.61 and appeared as a reduced multiplier).
    expect(anaDebug.readable?.steps.find((s) => s.label === '精通与反应增伤')).toBeUndefined()
    expect(stepValue(anaDebug.readable?.steps, '基础伤害提升')).toBeCloseTo(
      1 + Math.min(anaSnap.stats.atk * 0.00007, 0.14),
      6
    )
    expect(stepValue(anaDebug.readable?.steps, '独立伤害提升')).toBeCloseTo(1.25, 6)

    const danicaReq = {
      character: {
        key: 'Danica' as CharacterKey,
        level: 90,
        ascension: 6 as const,
        constellation: 6,
        talent: { auto: 9, skill: 10, burst: 10 },
      },
      weapon: {
        key: 'FavoniusGreatsword' as WeaponKey,
        level: 90,
        ascension: 6 as const,
        refinement: 1 as const,
        location: 'Danica' as IWeapon['location'],
        lock: false,
      },
      artifacts: [] as ICachedArtifact[],
      targetTag: listCharacterFormulas('Danica' as CharacterKey).find((f) => f.name === 'skill_sweepStellarDmg')!.tag,
      critMode: 'avg' as const,
      conditionals: [
        { src: '0' as const, sheet: 'Danica', name: 'form', value: 'sweeper' },
        { src: '0' as const, sheet: 'Danica', name: 'anchorActive', value: 1 },
        { src: '0' as const, sheet: 'Danica', name: 'qEnhanced', value: 0 },
      ],
    }
    const danicaSnap = evaluateCharacterBuild(danicaReq)
    const danicaDebug = inspectFormulaDebug(danicaReq)
    const danicaEmBonus = (6 * danicaSnap.stats.eleMas) / (danicaSnap.stats.eleMas + 2000)
    expect(danicaEmBonus).toBeCloseTo(0, 6)
    expect(danicaDebug.readable?.steps.find((s) => s.label === '精通与反应增伤')).toBeUndefined()
    expect(stepValue(danicaDebug.readable?.steps, '基础伤害提升')).toBeCloseTo(
      1 + Math.min(danicaSnap.stats.atk * 0.00007, 0.14),
      6
    )
    expect(stepValue(danicaDebug.readable?.steps, '独立伤害提升')).toBeCloseTo(1.15, 6)
  })
})
