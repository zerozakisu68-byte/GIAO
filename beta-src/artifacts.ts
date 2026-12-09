import type { BetaMemberContext, BetaPandoSdk } from '../packages/go-bridge/src/engine/BetaPackRegistry'
import type { ConditionalInput } from '../packages/go-bridge/src/engine/OptimizerAdapter'
import type { TagMapNodeEntries } from '@genshin-optimizer/gi/formula'

function isArtCondOn(conds: readonly ConditionalInput[], src: string, sheet: string, name: string): boolean {
  const v = conds.find((c) => c.src === src && c.sheet === sheet && c.name === name)?.value
  return v !== undefined && v !== 0 && v !== ''
}

export function buildBetaArtifactEntries(
  m: BetaMemberContext,
  conditionals: readonly ConditionalInput[],
  sdk: BetaPandoSdk
): TagMapNodeEntries {
  const out: TagMapNodeEntries = []

  // Dynamic set count read so BOTH static teammates AND Pando dynamic solver ('0') work seamlessly!
  const epochalCount = new sdk.Read(
    { et: 'own', sheet: 'EpochalAdvent', qt: 'common', q: 'count', src: m.src },
    undefined
  )
  const empyreanCount = new sdk.Read(
    { et: 'own', sheet: 'EmpyreanSojourn', qt: 'common', q: 'count', src: m.src },
    undefined
  )

  // 1. EpochalAdvent (肇史之遗):
  //    2pc: +18% ATK
  //    4pc: Cryo DMG CRIT Rate +20% (works on any character, including Cryo infusion),
  //         +20% additional CRIT Rate if Stellar-Conduct / Stellar-Swirl
  out.push(
    ...sdk.withMember(
      m.src,
      sdk.ownBuff.premod.atk_.add(sdk.cmpGE(epochalCount, 2, sdk.percent(0.18)))
    )
  )
  if (isArtCondOn(conditionals, m.src, 'EpochalAdvent', 'starfireActive')) {
    out.push(
      ...sdk.withMember(
        m.src,
        sdk.ownBuff.premod.critRate_.cryo.add(sdk.cmpGE(epochalCount, 4, sdk.percent(0.2))),
        sdk.ownBuff.premod.critRate_.cryo.with('trans', 'stellarconduct').add(sdk.cmpGE(epochalCount, 4, sdk.percent(0.2))),
        sdk.ownBuff.premod.critRate_.cryo.with('trans', 'stellarswirl').add(sdk.cmpGE(epochalCount, 4, sdk.percent(0.2)))
      )
    )
  }

  // 2. EmpyreanSojourn (遥天奉翠华引):
  //    2pc: +20% ER
  //    4pc: Skill & Burst DMG +25%
  out.push(
    ...sdk.withMember(
      m.src,
      sdk.ownBuff.premod.enerRech_.add(sdk.cmpGE(empyreanCount, 2, sdk.percent(0.2))),
      sdk.ownBuff.premod.dmg_.skill.add(sdk.cmpGE(empyreanCount, 4, sdk.percent(0.25))),
      sdk.ownBuff.premod.dmg_.burst.add(sdk.cmpGE(empyreanCount, 4, sdk.percent(0.25)))
    )
  )

  return out
}
