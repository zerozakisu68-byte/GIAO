import type { BetaMemberContext, BetaPandoSdk } from '../packages/go-bridge/src/engine/BetaPackRegistry'
import type { ConditionalInput } from '../packages/go-bridge/src/engine/OptimizerAdapter'
import type { TagMapNodeEntries } from '@genshin-optimizer/gi/formula'

// Standard Genshin weapon ascension base ATK bonuses (A0..A6)
const ASC_BONUS_5 = [0, 31.1, 62.2, 93.4, 124.5, 155.6, 186.7]
const ASC_BONUS_4 = [0, 25.9, 51.9, 77.8, 103.8, 129.7, 155.6]

function interpolateWeaponAtk(
  lvl: number,
  ascension: number,
  v1: number,
  v90: number,
  rarity: 4 | 5
): number {
  const clv = Math.max(1, Math.min(90, lvl))
  const asc = Math.max(0, Math.min(6, Math.round(ascension)))
  const ascTable = rarity === 5 ? ASC_BONUS_5 : ASC_BONUS_4
  const maxAsc = ascTable[6]!
  const v90NoAsc = v90 - maxAsc
  const base = v1 + ((v90NoAsc - v1) * (clv - 1)) / 89
  return base + (ascTable[asc] ?? 0)
}

function interpolateWeaponSub(lvl: number, maxSub: number): number {
  const clv = Math.max(1, Math.min(90, lvl))
  // Weapon secondary stat steps every 5 levels from Lv1 (~0.218) to Lv90 (1.0)
  const stepLvl = clv < 5 ? 1 : Math.floor(clv / 5) * 5
  const ratio = 0.218 + 0.782 * ((stepLvl - 1) / 89)
  return maxSub * ratio
}

function isWepCondOn(conds: readonly ConditionalInput[], src: string, sheet: string, name: string): boolean {
  const v = conds.find((c) => c.src === src && c.sheet === sheet && c.name === name)?.value
  return v !== undefined && v !== 0 && v !== ''
}

export function buildBetaWeaponEntries(
  m: BetaMemberContext,
  conditionals: readonly ConditionalInput[],
  sdk: BetaPandoSdk
): TagMapNodeEntries {
  const { weapon } = m
  const ref = Math.max(1, Math.min(5, Math.round(weapon.refinement || 1)))
  const out: TagMapNodeEntries = []

  if (weapon.key === 'TorrentsOfSpring') {
    const baseAtk = interpolateWeaponAtk(weapon.level, weapon.ascension, 49, 741, 5)
    const atk_ = interpolateWeaponSub(weapon.level, 0.165)
    const passiveAtk = [0, 0.16, 0.2, 0.24, 0.28, 0.32][ref]!
    const teamScDmg = [0, 0.2, 0.25, 0.3, 0.35, 0.4][ref]!
    out.push(
      ...sdk.withMember(
        m.src,
        sdk.ownBuff.base.atk.add(baseAtk),
        sdk.ownBuff.premod.atk_.add(atk_ + passiveAtk)
      )
    )
    if (isWepCondOn(conditionals, m.src, 'TorrentsOfSpring', 'lawActive')) {
      out.push(
        ...sdk.withMember(
          m.activeMember,
          sdk.ownBuff.premod.dmg_.stellarconduct.add(teamScDmg)
        )
      )
      if (isWepCondOn(conditionals, m.src, 'TorrentsOfSpring', 'lawEnhanced')) {
        out.push(
          ...sdk.withMember(m.src, sdk.ownBuff.premod.atk_.add(passiveAtk)),
          ...sdk.withMember(
            m.activeMember,
            sdk.ownBuff.premod.dmg_.stellarconduct.add(teamScDmg)
          )
        )
      }
    }
  } else if (weapon.key === 'Silverdawn') {
    const baseAtk = interpolateWeaponAtk(weapon.level, weapon.ascension, 48, 674, 5)
    const cd_ = interpolateWeaponSub(weapon.level, 0.441)
    const buffVal = [0, 0.4, 0.52, 0.64, 0.76, 0.88][ref]!
    out.push(
      ...sdk.withMember(
        m.src,
        sdk.ownBuff.base.atk.add(baseAtk),
        sdk.ownBuff.premod.critDMG_.add(cd_)
      )
    )
    if (isWepCondOn(conditionals, m.src, 'Silverdawn', 'whiteCrown')) {
      out.push(
        ...sdk.withMember(
          m.src,
          sdk.ownBuff.premod.atk_.add(buffVal),
          sdk.ownBuff.premod.critDMG_.stellarconduct.add(buffVal),
          sdk.ownBuff.premod.critDMG_.stellarswirl.add(buffVal)
        )
      )
    }
  } else if (weapon.key === 'BlazingLionfang') {
    const baseAtk = interpolateWeaponAtk(weapon.level, weapon.ascension, 42, 510, 4)
    const er_ = interpolateWeaponSub(weapon.level, 0.459)
    const atkBuff = [0, 0.2, 0.25, 0.3, 0.35, 0.4][ref]!
    out.push(
      ...sdk.withMember(
        m.src,
        sdk.ownBuff.base.atk.add(baseAtk),
        sdk.ownBuff.premod.enerRech_.add(er_)
      )
    )
    if (isWepCondOn(conditionals, m.src, 'BlazingLionfang', 'revivingSpark')) {
      out.push(...sdk.withMember(m.src, sdk.ownBuff.premod.atk_.add(atkBuff)))
    }
  }

  return out
}
