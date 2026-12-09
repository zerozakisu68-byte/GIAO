import type { ArtifactDupGroup, ICachedArtifact } from '@giao/go-bridge'

/**
 * Strict "is this the same artifact before and after upgrading?" check.
 *
 * The go-bridge detector only checks that every substat went up or stayed and counts how many keys grew,
 * so a +0 fodder piece and an unrelated +20 piece with the same four substats pass. Here every upgrade step
 * (one per +4 levels) must be accounted for by exactly one roll, and each substat's growth must fit
 * that many rolls of its real roll range (70%–100% of the max roll value).
 */

// Max value of a single substat roll. 5★ and 4★ come from the game's substat tables.
const MAX_ROLL: Record<number, Record<string, number>> = {
  5: { hp: 298.75, atk: 19.45, def: 23.15, hp_: 5.83, atk_: 5.83, def_: 7.29, eleMas: 23.31, enerRech_: 6.48, critRate_: 3.89, critDMG_: 7.77 },
  4: { hp: 239.0, atk: 15.56, def: 18.52, hp_: 4.66, atk_: 4.66, def_: 5.83, eleMas: 18.65, enerRech_: 5.18, critRate_: 3.11, critDMG_: 6.22 },
}
const MIN_ROLL_RATIO = 0.7

// Stored values are display-rounded: one decimal for percentages, whole numbers for flat stats.
// A difference of two rounded values can be off by up to one rounding unit.
const tolerance = (key: string) => (key.endsWith('_') ? 0.11 : 1.01)

function subMap(art: ICachedArtifact): Map<string, number> {
  const m = new Map<string, number>()
  for (const s of art.substats) if (s.key && s.value) m.set(s.key, s.value)
  return m
}

/** Roll counts that can produce `gain` on `key` (0 means the stat did not change). */
function feasibleRollCounts(key: string, gain: number, maxRoll: number, steps: number, mustRoll: boolean): number[] {
  const tol = tolerance(key)
  const counts: number[] = []
  for (let n = mustRoll ? 1 : 0; n <= steps; n++) {
    if (gain >= n * maxRoll * MIN_ROLL_RATIO - tol && gain <= n * maxRoll + tol) counts.push(n)
  }
  return counts
}

export function isPlausibleUpgrade(older: ICachedArtifact, newer: ICachedArtifact): boolean {
  const rolls = MAX_ROLL[older.rarity]
  if (!rolls || older.rarity !== newer.rarity) return false
  if (older.setKey !== newer.setKey || older.slotKey !== newer.slotKey || older.mainStatKey !== newer.mainStatKey) return false
  if (newer.level <= older.level) return false
  const steps = Math.floor(newer.level / 4) - Math.floor(older.level / 4)
  if (steps <= 0) return false

  const before = subMap(older)
  const after = subMap(newer)
  if (after.size > 4) return false
  // Each key's possible roll counts; the counts chosen must add up to exactly `steps`.
  const options: number[][] = []
  for (const [key, oldVal] of before) {
    const newVal = after.get(key)
    const maxRoll = rolls[key]
    if (newVal === undefined || maxRoll === undefined) return false
    const counts = feasibleRollCounts(key, newVal - oldVal, maxRoll, steps, false)
    if (counts.length === 0) return false
    options.push(counts)
  }
  for (const [key, newVal] of after) {
    if (before.has(key)) continue
    const maxRoll = rolls[key]
    if (maxRoll === undefined) return false
    // A new substat appears with its first roll, which also uses one upgrade step.
    const counts = feasibleRollCounts(key, newVal, maxRoll, steps, true)
    if (counts.length === 0) return false
    options.push(counts)
  }

  let sums = new Set([0])
  for (const counts of options) {
    const next = new Set<number>()
    for (const s of sums) for (const n of counts) if (s + n <= steps) next.add(s + n)
    sums = next
  }
  return sums.has(steps)
}

/**
 * Keeps exact-duplicate groups as they are and drops every suspected-upgrade pairing that fails the strict check.
 * The detector pairs each older piece with one newer piece only, so a rejected pairing is simply not suggested.
 */
export function strictDupGroups(groups: readonly ArtifactDupGroup[]): ArtifactDupGroup[] {
  const out: ArtifactDupGroup[] = []
  for (const g of groups) {
    if (g.kind !== 'upgraded') {
      out.push(g)
      continue
    }
    const keep = g.artifacts.find((a) => a.id === g.keepId)
    if (!keep) continue
    const dropIds = g.dropIds.filter((id) => {
      const older = g.artifacts.find((a) => a.id === id)
      return older ? isPlausibleUpgrade(older, keep) : false
    })
    if (dropIds.length === 0) continue
    out.push({ ...g, dropIds, artifacts: g.artifacts.filter((a) => a.id === g.keepId || dropIds.includes(a.id)) })
  }
  return out
}
