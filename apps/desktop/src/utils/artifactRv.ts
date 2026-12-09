import type { SubstatKey, UiLocale } from '@giao/go-bridge'

/** Shared RV presets: the filter rail's quick buttons and the legend's set name. */
export const RV_PRESETS: ReadonlyArray<{ chs: string; en: string; keys: readonly SubstatKey[] }> = [
  { chs: '攻击双暴', en: 'ATK+CRIT', keys: ['critRate_', 'critDMG_', 'atk_'] },
  { chs: '生命双暴', en: 'HP+CRIT', keys: ['critRate_', 'critDMG_', 'hp_'] },
  { chs: '防御双暴', en: 'DEF+CRIT', keys: ['critRate_', 'critDMG_', 'def_'] },
  { chs: '精通反应', en: 'EM+CRIT', keys: ['critRate_', 'critDMG_', 'eleMas', 'atk_'] },
  { chs: '充能辅助', en: 'ER Support', keys: ['enerRech_', 'critRate_', 'hp_', 'def_'] },
]

export function matchRvPreset(keys: readonly SubstatKey[]) {
  return RV_PRESETS.find((p) => p.keys.length === keys.length && p.keys.every((k) => keys.includes(k))) ?? null
}

const MAX_LEVEL_BY_RARITY: Record<number, number> = { 5: 20, 4: 16, 3: 12, 2: 4, 1: 4 }

/** Upgrades left before the artifact is maxed (one substat roll every 4 levels). */
export function remainingUpgrades(level: number, rarity: number): number {
  const max = MAX_LEVEL_BY_RARITY[rarity] ?? 20
  return Math.max(0, Math.ceil((max - level) / 4))
}

/**
 * The RV ceiling only says something when upgrades are left and they could still raise RV.
 * On a maxed artifact it always equals the current RV, so it is not shown.
 */
export function hasRvCeiling(rv: { currentRV: number; maxRV: number }, level: number, rarity: number): boolean {
  return remainingUpgrades(level, rarity) > 0 && rv.maxRV - rv.currentRV >= 0.5
}

export function rvCeilingTitle(upgrades: number, locale: UiLocale): string {
  return locale === 'chs'
    ? `还能强化 ${upgrades} 次。上限假设每次都命中有效词条并取最大值，是乐观上限，不是预期值。`
    : `${upgrades} upgrade${upgrades === 1 ? '' : 's'} left. The ceiling assumes every one lands on a useful substat at its highest roll: a best case, not an expectation.`
}

export function rvDefinitionTitle(locale: UiLocale): string {
  return locale === 'chs'
    ? 'RV = 有效词条每一段数值 ÷ 该词条单段最大值，再相加。100% ≈ 一段满值。只统计当前选中的有效词条，切换有效词条后 RV 会变。'
    : 'RV = each useful roll ÷ that substat’s highest single roll, summed. 100% ≈ one max roll. Only the selected useful substats count, so RV changes with the selection.'
}

/** Hover text for one substat line's roll pips; rolls include the initial one. */
export function substatRollTitle(statName: string, rolls: number, useful: boolean, locale: UiLocale): string {
  const upgrades = Math.max(0, rolls - 1)
  if (locale === 'chs') {
    return `${statName} · ${rolls} 个词条（初始 1 + 强化 ${upgrades}）· ${useful ? '计入 RV' : '不计入 RV（不在有效词条中）'}`
  }
  return `${statName} · ${rolls} roll${rolls === 1 ? '' : 's'} (1 initial + ${upgrades} upgrade${upgrades === 1 ? '' : 's'}) · ${
    useful ? 'counts toward RV' : 'not counted (not a useful substat)'
  }`
}
