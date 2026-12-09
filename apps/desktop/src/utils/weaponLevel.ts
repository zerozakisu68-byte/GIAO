/**
 * Clamp weapon ascension to the valid range for a given weapon level and rarity cap
 * without downgrading ascended boundary levels (e.g. 80/90 -> asc 6, 70/80 -> asc 5, 20/40 -> asc 1).
 */
export function clampWeaponAscension(
  level: number,
  ascension: number | undefined,
  maxAsc: 4 | 6
): 0 | 1 | 2 | 3 | 4 | 5 | 6 {
  const maxLv = maxAsc === 4 ? 70 : 90
  const lv = Math.max(1, Math.min(maxLv, Math.floor(level || 1)))
  const minAsc = lv > 80 ? 6 : lv > 70 ? 5 : lv > 60 ? 4 : lv > 50 ? 3 : lv > 40 ? 2 : lv > 20 ? 1 : 0
  const maxAtLv = Math.min(
    maxAsc,
    lv >= 80 ? 6 : lv >= 70 ? 5 : lv >= 60 ? 4 : lv >= 50 ? 3 : lv >= 40 ? 2 : lv >= 20 ? 1 : 0
  )
  const target = typeof ascension !== 'number' || !Number.isFinite(ascension) ? maxAtLv : Math.floor(ascension)
  return Math.max(minAsc, Math.min(maxAtLv, target)) as 0 | 1 | 2 | 3 | 4 | 5 | 6
}

