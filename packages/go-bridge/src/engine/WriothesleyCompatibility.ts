/** Missing WR listings and multiplicative C2 terms, outside the read-only vendor. */
import { own, ownBuff, Read, type TagMapNodeEntries } from '@genshin-optimizer/gi/formula'
import { cmpGE, cmpEq, constant, prod, sum } from '@genshin-optimizer/pando/engine'
import type { NumNode } from '@genshin-optimizer/pando/engine'
import { allStats } from '@genshin-optimizer/gi/stats'
import { customDmg, register } from '../../../../vendor/genshin-optimizer/libs/gi/formula/src/data/util'
import { talentSubscript } from '../../../../vendor/genshin-optimizer/libs/gi/formula/src/data/char/util'

export const WRIOTHESLEY_EXTRA_TARGETS = [
  ['skill_hit3StellarDmg', 'normal', false],
  ['skill_hit5StellarDmg', 'normal', false],
  ['charged_lusterStellarDmg', 'charged', false],
  ['c6_hit5StellarDmg', 'normal', true],
  ['c6_lusterStellarDmg', 'charged', true],
  ['c6_icicleDmg', 'charged', true],
] as const
const sp = allStats.char.skillParam.Wriothesley
const condition = (name: string) => new Read({ et: 'own', sheet: 'Wriothesley', qt: 'cond', q: name }, 'max')
const revelation = cmpGE(condition('lockRevelation'), 1, 1)
const sc = cmpGE(condition('lockStellarRadianceSc'), 1, 1)
const c2Full = prod(cmpGE(own.char.constellation, 2, 1), cmpEq(condition('a4EdictStacks'), 5, 1), revelation)

export function wriothesleyC2BaseMultiplier(name: string): NumNode | undefined {
  // WR applies the normal multiplier to Skill-enhanced fists, not the
  // unenhanced normal listings. Keep that distinction when toggling E.
  const index = /^skill_enhanced_\d+$/.test(name) ? 1 :
    name === 'charged' || name === 'charged_rebuke' ? 2 : undefined
  return index === undefined ? undefined : sum(1, prod(c2Full, cmpEq(sc, 0, 1), sp.constellation2[index]!))
}

export function wriothesleyExtraEntries(): TagMapNodeEntries {
  const auto = (i: number) => talentSubscript(own.char.auto, sp.auto[i]!)
  const fist = talentSubscript(own.char.skill, sp.skill[0]!)
  const c2 = (i: number) => prod(c2Full, sc, sp.constellation2[i]!)
  const c6 = cmpGE(own.char.constellation, 6, 1)
  const gate = prod(cmpGE(own.char.ascension, 1, 1), revelation, sc)
  const thirdMulti = sum(1, sp.lockedPassive![4]![0]!, prod(c2Full, sc, sp.constellation2[3]! - sp.lockedPassive![4]![0]!))
  const fifthMulti = sum(1, sp.lockedPassive![5]![0]!, prod(c2Full, sc, sp.constellation2[4]! - sp.lockedPassive![5]![0]!))
  return register('Wriothesley', ...WRIOTHESLEY_EXTRA_TARGETS.flatMap(([name, move, needsC6]) => {
    const ordinary = name === 'c6_icicleDmg'
    const third = name === 'skill_hit3StellarDmg'
    const fifth = name.includes('hit5')
    const base = ordinary ? prod(own.final.atk, auto(6), wriothesleyC2BaseMultiplier('charged_rebuke')!) : prod(own.final.atk,
      third ? prod(auto(2), fist, thirdMulti) : fifth ? prod(auto(5), fist, fifthMulti) : prod(auto(6), sum(1, c2(5))),
      needsC6 ? sp.constellation6[5]! : 1)
    const extras: TagMapNodeEntries = ordinary ? [
      ownBuff.premod.dmg_.charged.add(sum(cmpGE(own.char.ascension, 1, sp.passive1[1]![0]!), cmpGE(own.char.constellation, 1, sp.constellation1[1]!))),
      ownBuff.premod.critRate_.add(prod(c6, sp.constellation6[0]!)),
      ownBuff.premod.critDMG_.add(prod(c6, sp.constellation6[1]!)),
    ] : third ? [] : [
      ownBuff.premod.critRate_.add(prod(c6, sp.constellation6[0]!)),
      ownBuff.premod.critDMG_.add(prod(c6, sp.constellation6[1]!)),
    ]
    return customDmg(name, 'cryo', move, base,
      { cond: cmpGE(prod(ordinary ? constant(1) : gate, needsC6 ? c6 : 1), 1, 'infer', '') }, ...extras)
  }))
}
