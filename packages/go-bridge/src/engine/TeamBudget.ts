import { replacementFormations } from './TeamFormations'
import { charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { GameNamesBundle } from './OptimizerAdapter'
import { BUDGET_RANGE_ERROR, investmentCharacters, investmentContext, isPullableFiveStar, MAX_INVESTMENT_BUDGET, MAX_INVESTMENT_SCENARIOS, type InvestmentRequest, type InvestmentScenario } from './InvestmentScenarios'
import gameNames from '../generated/game_names.json' with { type: 'json' }
import { getRegisteredBetaPack } from './BetaPackRegistry'

const STANDARD = new Set(['AquilaFavonia', 'SkywardBlade', 'WolfsGravestone', 'SkywardPride', 'PrimordialJadeWingedSpear', 'SkywardSpine', 'AmosBow', 'SkywardHarp', 'LostPrayerToTheSacredWinds', 'SkywardAtlas'])
export const isStandardFiveStarWeapon = (key: string) => STANDARD.has(key)
type Names = Pick<GameNamesBundle, 'characters' | 'weapons'>
type Selection = NonNullable<InvestmentScenario['teamSelections']>

export function originalWeaponCopy(req: InvestmentRequest, i: number): string | undefined {
  const explicit = req.baseWeaponOwnedIds?.[i]
  if (explicit) return explicit
  const weapon = i === 0 ? req.optimization.weapon : req.live.teammates?.[i - 1]?.weapon
  const id = (weapon as { id?: string } | undefined)?.id
  return id && !id.startsWith('opt_wep_') ? id : undefined
}

export function hasInventoryWeaponConflict(req: InvestmentRequest, row: InvestmentScenario): boolean {
  const used = new Set<string>()
  const reps = req.mode === 'budget' ? req.budgetReplacements ?? [] : req.replacements ?? (req.replacement ? [req.replacement] : [])
  for (let i = 0; i < row.weapons.length; i++) {
    const selection = row.teamSelections?.find(s => s.slotIndex === i)
    const rep = selection ? reps[selection.replacementIndex] : row.replacedSlot === i ? reps[row.replacementIndex ?? 0] : undefined
    const id = row.weapons[i] ? (rep?.candidate ?? req.members[i]?.candidate)?.ownedWeaponId : rep ? rep.baseWeaponOwnedId : originalWeaponCopy(req, i)
    if (id && used.has(id)) return true
    if (id) used.add(id)
  }
  return false
}

type BudgetChoice = { c: number; use: boolean; r: number; gold: number; id?: string }
type BudgetFormation = {
  teamSelections: Selection
  gear: { refinement: number }[]
  /** Per slot: every constellation/weapon/refinement option costing at most the cap. */
  choices: BudgetChoice[][]
  /** Cheapest and dearest total of the slots from index i onward (ignoring weapon-copy clashes). */
  min: number[]
  max: number[]
}

function checkBudgetCandidates(req: InvestmentRequest) {
  const reps = req.replacementScope === 'none' ? [] : req.budgetReplacements ?? []
  if (new Set(reps.map(r => r.teammate.character.key)).size > 3 || reps.length > 12) throw new Error('最多选择三种备选角色')
  return reps
}

/** Valid formations with their per-slot purchase options, each option costing at most `cap` gold. */
function* budgetFormations(req: InvestmentRequest, names: Names | undefined, cap: number): Generator<BudgetFormation> {
  const chars = investmentCharacters(req), reps = checkBudgetCandidates(req)
  for (const teamSelections of replacementFormations(req)) {
    const mapping = new Map(teamSelections.map(s => [s.slotIndex as number, s.replacementIndex]))
    const effectiveChars = chars.map((c, i) => mapping.has(i) ? reps[mapping.get(i)!]!.teammate.character : c)
    const locs = effectiveChars.map(c => charKeyToLocCharKey(c.key))
    if (new Set(locs).size !== locs.length) continue
    const baseScenario: InvestmentScenario = { id: 'formation', cost: 0, constellations: effectiveChars.map(c => c.constellation), weapons: chars.map(() => false), teamSelections }
    const live = investmentContext(req, baseScenario)
    const equipped = new Set<string>()
    let conflict = false
    for (const mate of live.teammates ?? []) for (const artifact of mate.artifacts ?? []) {
      if (equipped.has(artifact.id)) conflict = true
      equipped.add(artifact.id)
    }
    if (conflict) continue
    const gear = [live.weapon, ...(live.teammates ?? []).map(t => t.weapon)]
    const choices = effectiveChars.map((c, i) => {
      const rep = mapping.has(i) ? reps[mapping.get(i)!]! : undefined
      const config = rep ? { enabled: true, maxConstellation: rep.maxConstellation ?? 6, candidate: rep.candidate } : req.members[i]
      const owned = !rep || !!rep.owned
      const startC = owned ? rep && isPullableFiveStar(c.key, names) ? rep.ownedConstellation ?? c.constellation : c.constellation : 0
      const maximum = config?.enabled && isPullableFiveStar(c.key, names) ? Math.max(startC, Math.min(6, Math.floor(config.maxConstellation))) : startC
      const candidate = config?.enabled ? config.candidate : undefined
      const originalId = rep ? rep.baseWeaponOwnedId : originalWeaponCopy(req, i)
      const free = (key: string) => !!req.standardWeaponsFree && isStandardFiveStarWeapon(key)
      const weps: { use: boolean; r: number; gold: number; id?: string }[] = []
      const addWeapon = (use: boolean) => {
        const w = use ? candidate!.weapon : gear[i]!
        const firstGold = use ? (free(w.key) ? 0 : candidate!.cost ? w.refinement : 0) : 0
        const id = use ? candidate!.ownedWeaponId : originalId
        const rarity = names?.weapons[w.key]?.rarity ?? getRegisteredBetaPack()?.gameNamesPatch.weapons[w.key]?.rarity ?? (gameNames.weapons as Record<string, { rarity: number }>)[w.key]?.rarity
        const ceiling = req.compareRefinements && config?.enabled && (rarity === 5 || use)
          ? Math.max(w.refinement, Math.min(5, Math.max(1, Math.floor(req.maxWeaponRefinement ?? 2)))) : w.refinement
        for (let r = w.refinement; r <= ceiling; r++) {
          const extra = r - w.refinement
          weps.push({ use, r, gold: firstGold + (free(w.key) ? 0 : extra), id })
        }
      }
      addWeapon(false)
      if (candidate) addWeapon(true)
      const out: BudgetChoice[] = []
      for (let n = startC; n <= maximum; n++) for (const w of weps) {
        const gold = (owned ? n - startC : n + 1) + w.gold
        if (gold <= cap) out.push({ ...w, c: n, gold })
      }
      return out
    })
    const min = new Array(chars.length + 1).fill(0), max = [...min]
    for (let i = chars.length - 1; i >= 0; i--) {
      min[i] = min[i + 1] + Math.min(...choices[i]!.map(c => c.gold))
      max[i] = max[i + 1] + Math.max(...choices[i]!.map(c => c.gold))
    }
    yield { teamSelections, gear, choices, min, max }
  }
}

/** Complete roster combinations followed by exact-cost constellation/weapon allocation. */
export function combinationBudgetScenarios(req: InvestmentRequest, names?: Names): InvestmentScenario[] {
  if (!Number.isInteger(req.budget) || req.budget < 0 || req.budget > MAX_INVESTMENT_BUDGET) throw new Error(BUDGET_RANGE_ERROR)
  const chars = investmentCharacters(req)
  const output: InvestmentScenario[] = [], seen = new Set<string>()
  for (const { teamSelections, gear, choices, min, max } of budgetFormations(req, names, req.budget)) {
    const enumerate = (i: number, cost: number, cs: number[], ws: boolean[], rs: number[], used: Set<string>) => {
      if (cost + min[i]! > req.budget || cost + max[i]! < req.budget) return
      if (i === chars.length) {
        if (cost !== req.budget) return
        const id = `team:${teamSelections.map(s => `${s.slotIndex}=${s.replacementIndex}`).join(',')}/${cs.join('-')}/${ws.map(Number).join('')}/${rs.join('-')}`
        // The original unchanged team remains the separately evaluated baseline.
        if (!teamSelections.length && !ws.some(Boolean) && cs.every((c, j) => c === chars[j]!.constellation) && rs.every((r, j) => r === gear[j]!.refinement)) return
        if (seen.has(id)) return
        seen.add(id)
        output.push({ id, cost, constellations: cs, weapons: ws, weaponRefinements: rs, teamSelections,
          ...(teamSelections.length === 1 ? { replacedSlot: teamSelections[0]!.slotIndex, replacementIndex: teamSelections[0]!.replacementIndex } : {}) })
        if (output.length > MAX_INVESTMENT_SCENARIOS) throw new Error(`可行方案超过 ${MAX_INVESTMENT_SCENARIOS.toLocaleString('en-US')} 项，请降低精炼上限或命座上限后再计算`)
        return
      }
      for (const choice of choices[i]!) {
        if (choice.id && used.has(choice.id)) continue
        const next = new Set(used); if (choice.id) next.add(choice.id)
        enumerate(i + 1, cost + choice.gold, [...cs, choice.c], [...ws, choice.use], [...rs, choice.r], next)
      }
    }
    enumerate(0, 0, [], [], [], new Set())
  }
  return output
}

/**
 * Most gold the current budget settings can spend: the largest total any formation reaches when
 * every slot buys its dearest option, priced exactly as `combinationBudgetScenarios` prices it
 * (one weapon copy never serves two slots). 0 when nothing can be bought. Settings that could spend
 * more than MAX_INVESTMENT_BUDGET return MAX_INVESTMENT_BUDGET + 1, read as "beyond the cap".
 * Requests the combination enumerator does not handle return undefined.
 */
export function maxInvestmentBudget(req: InvestmentRequest, names?: Names): number | undefined {
  if (!usesCombinationBudget(req)) return undefined
  const beyond = MAX_INVESTMENT_BUDGET + 1
  let best = 0
  for (const { choices, max } of budgetFormations(req, names, beyond)) {
    if (max[0]! <= best) continue
    const sorted = choices.map(list => [...list].sort((a, b) => b.gold - a.gold))
    const search = (i: number, cost: number, used: Set<string>) => {
      if (cost + max[i]! <= best) return
      if (i === sorted.length) { best = Math.min(cost, beyond); return }
      for (const choice of sorted[i]!) {
        if (choice.id && used.has(choice.id)) continue
        if (choice.id) used.add(choice.id)
        search(i + 1, cost + choice.gold, used)
        if (choice.id) used.delete(choice.id)
        if (best >= beyond) return
      }
    }
    search(0, 0, new Set())
    if (best >= beyond) return beyond
  }
  return best
}

/**
 * Number of scenarios `combinationBudgetScenarios` returns, and of distinct teams among them,
 * without building them: plans with the same remaining slots, spend and claimed weapon copies
 * share one count. Throws exactly where the enumerator throws.
 */
export function countCombinationBudgetScenarios(req: InvestmentRequest, names?: Names): { count: number; teams: number } {
  if (!Number.isInteger(req.budget) || req.budget < 0 || req.budget > MAX_INVESTMENT_BUDGET) throw new Error(BUDGET_RANGE_ERROR)
  const chars = investmentCharacters(req)
  let count = 0, teams = 0
  const seenTeams = new Set<string>()
  for (const { teamSelections, gear, choices, min, max } of budgetFormations(req, names, req.budget)) {
    const team = teamSelections.map(s => `${s.slotIndex}=${s.replacementIndex}`).join(',')
    // A repeated formation yields the same scenario ids, which the enumerator drops.
    if (seenTeams.has(team)) continue
    seenTeams.add(team)
    const original = !teamSelections.length
    const memo = new Map<string, number>()
    // `base`: every slot so far keeps its current constellation, weapon and refinement.
    const walk = (i: number, cost: number, base: boolean, used: readonly string[]): number => {
      if (cost + min[i]! > req.budget || cost + max[i]! < req.budget) return 0
      if (i === chars.length) return cost === req.budget && !(original && base) ? 1 : 0
      const key = `${i}|${cost}|${base ? 1 : 0}|${used.join('\u0000')}`
      const hit = memo.get(key)
      if (hit !== undefined) return hit
      let total = 0
      for (const choice of choices[i]!) {
        if (choice.id && used.includes(choice.id)) continue
        const next = choice.id ? [...used, choice.id].sort() : used
        const stays = base && choice.c === chars[i]!.constellation && !choice.use && choice.r === gear[i]!.refinement
        total += walk(i + 1, cost + choice.gold, stays, next)
      }
      memo.set(key, total)
      return total
    }
    const found = walk(0, 0, true, [])
    if (found > 0) teams++
    count += found
    if (count > MAX_INVESTMENT_SCENARIOS) throw new Error(`可行方案超过 ${MAX_INVESTMENT_SCENARIOS.toLocaleString('en-US')} 项，请降低精炼上限或命座上限后再计算`)
  }
  return { count, teams }
}

/** Budget requests that `investmentScenarios` hands to the combination enumerator. */
export function usesCombinationBudget(req: InvestmentRequest): boolean {
  return req.mode === 'budget' && (req.replacementScope !== undefined || !!req.autoTeamSelection || !!req.standardWeaponsFree || !!req.compareRefinements)
}
