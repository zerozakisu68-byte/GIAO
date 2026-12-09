import { charKeyToLocCharKey, type CharacterKey } from '@genshin-optimizer/gi/consts'
import gameNamesData from '../generated/game_names.json' with { type: 'json' }
import { getRegisteredBetaPack } from './BetaPackRegistry'
import { normalizeConditionalInputs } from './ConditionalLimits'
import type { ConditionalInput, EvaluatedStats, GameNamesBundle, LiveTeamSnapshotRequest, OptimizeArtifactsRequest, OptimizedBuildEntry, TeammateInput } from './OptimizerAdapter'
import type { IWeapon } from '@genshin-optimizer/gi/good'
import { combinationBudgetScenarios, countCombinationBudgetScenarios, isStandardFiveStarWeapon, hasInventoryWeaponConflict, usesCombinationBudget } from './TeamBudget'
export { maxInvestmentBudget } from './TeamBudget'
import { replacementFormations, type ReplacementScope } from './TeamFormations'
export { replacementFormations, type ReplacementScope } from './TeamFormations'
export { isStandardFiveStarWeapon } from './TeamBudget'

export const MAX_BUDGET_REPLACEMENTS = 3
export const MAX_REPLACE_CANDIDATES = 4
/** Highest investment budget, in gold (constellations and refinements). */
export const MAX_INVESTMENT_BUDGET = 36
/** Feasible plans one investment run may evaluate; sized for sharded precision threads. */
export const MAX_INVESTMENT_SCENARIOS = 200_000
export const BUDGET_RANGE_ERROR = `预算须为 0–${MAX_INVESTMENT_BUDGET} 金`
const SCENARIO_LIMIT_TEXT = MAX_INVESTMENT_SCENARIOS.toLocaleString('en-US')

export interface InvestmentCandidate {
  weapon: IWeapon
  cost: 0 | 1
  ownedWeaponId?: string
  conditionals: ConditionalInput[]
}
export interface InvestmentMember {
  enabled: boolean
  maxConstellation: number
  selectedConstellations: number[]
  candidate?: InvestmentCandidate
}
export interface InvestmentReplacement {
  /** Optional stable client-side identifier for multi-candidate replacement lists */
  id?: string
  /** 1-based slot index in investmentCharacters(req), corresponding to live.teammates[slotIndex - 1] */
  slotIndex: 1 | 2 | 3
  teammate: TeammateInput
  /** Conditionals owned by the replacement teammate (character, weapon, artifact set). */
  conditionals: ConditionalInput[]
  /** Optional replacement for team-wide shared conditionals (src === 'all', e.g. Polestar Field / resonances). */
  teamConditionals?: ConditionalInput[]
  /** Optional list of constellations (0..6) to compare for the replacement character in one run. */
  constellations?: number[]
  /** Budget mode: whether the replacement 5★ character is already owned in roster (default false: unowned C0 costs 1 gold). */
  owned?: boolean
  /** Roster ownership baseline, separate from a manually simulated constellation. */
  ownedConstellation?: number
  /** Budget mode: maximum constellation (0..6) allowed for this replacement character (default 6). */
  maxConstellation?: number
  /** Budget mode: inventory weapon ID when the 0-gold base weapon is a 5★ weapon (prevents free unowned 5★ weapons). */
  baseWeaponOwnedId?: string
  /** Budget mode: optional 5★ candidate weapon participating in gold allocation (0 or 1 gold). */
  candidate?: InvestmentCandidate
}
export interface InvestmentScenario {
  id: string
  constellations: number[]
  weapons: boolean[]
  cost: number
  replacedSlot?: 1 | 2 | 3
  /** 0-based index into investmentReplacements(req) (replace modes) or budgetReplacements (budget mode). */
  replacementIndex?: number
  teamSelections?: { slotIndex: 1 | 2 | 3; replacementIndex: number }[]
  weaponRefinements?: number[]
}
export interface InvestmentRequest {
  replacementScope?: ReplacementScope
  replacementSlots?: (1 | 2 | 3)[]
  autoTeamSelection?: boolean
  standardWeaponsFree?: boolean
  compareRefinements?: boolean
  maxWeaponRefinement?: number
  /** Actual inventory identities; virtual optimizer weapon IDs are not inventory copies. */
  baseWeaponOwnedIds?: (string | null)[]
  mode: 'quick' | 'constellations' | 'budget' | 'replace' | 'replace_opt'
  live: LiveTeamSnapshotRequest
  optimization: OptimizeArtifactsRequest
  members: InvestmentMember[]
  budget: number
  replacement?: InvestmentReplacement
  /** Optional list of replacement candidates to compare side-by-side in one run (replace / replace_opt). */
  replacements?: InvestmentReplacement[]
  /** Optional list of up to 3 five-star replacement candidates for one teammate slot in budget mode. */
  budgetReplacements?: InvestmentReplacement[]
}
export interface InvestmentRow extends InvestmentScenario {
  value: number | null
  build?: OptimizedBuildEntry
  stats?: EvaluatedStats
}
export interface InvestmentResponse {
  /** Progress messages may contain only leading rows; this retains the true completed count. */
  completed?: number
  /** `pruned`: scenarios proven unable to reach any shown view; they have no row. */
  metrics?: { searches: number; reusedSearches: number; inventoryReuses: number; pruned?: number }
  baseline: InvestmentRow | null
  rows: InvestmentRow[]
  cancelled: boolean
  total: number
}
type InvestmentNamesLookup = Pick<GameNamesBundle, 'characters' | 'weapons'>

function resolveCharMeta(key: string, names?: InvestmentNamesLookup): { rarity: number; weaponType?: string } | undefined {
  return (
    names?.characters[key] ??
    getRegisteredBetaPack()?.gameNamesPatch.characters[key] ??
    (gameNamesData.characters as Record<string, { rarity: number; weaponType?: string }>)[key]
  )
}
function resolveWeaponMeta(key: string, names?: InvestmentNamesLookup): { rarity: number; weaponType?: string } | undefined {
  return (
    names?.weapons[key] ??
    getRegisteredBetaPack()?.gameNamesPatch.weapons[key] ??
    (gameNamesData.weapons as Record<string, { rarity: number; weaponType?: string }>)[key]
  )
}
/** True only for gacha-pullable 5★ characters (excludes non-pullable 5★ such as Traveler variants and Aloy). */
export function isPullableFiveStar(key: string, names?: InvestmentNamesLookup): boolean {
  if (!key || key === 'Aloy' || key.startsWith('Traveler')) return false
  try {
    if (charKeyToLocCharKey(key as CharacterKey) === 'Traveler') return false
  } catch {
    // Non-standard / Beta keys fall through to metadata lookup.
  }
  return resolveCharMeta(key, names)?.rarity === 5
}
function normalizeWeaponConds(
  conditionals: readonly ConditionalInput[] | undefined,
  filter?: (c: ConditionalInput) => boolean
): string {
  const byName = new Map<string, string>()
  for (const c of conditionals ?? []) {
    if (filter && !filter(c)) continue
    if (c.value === 0 || c.value === '0' || c.value === '') byName.delete(c.name)
    else byName.set(c.name, String(c.value))
  }
  return Array.from(byName.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join(',')
}
function baseWeaponSignature(
  weapon: Pick<IWeapon, 'key' | 'level' | 'ascension' | 'refinement'>,
  conditionals: readonly ConditionalInput[] | undefined,
  src?: string
): string {
  const conds = normalizeWeaponConds(
    conditionals,
    (c) => (src === undefined || c.src === src) && c.sheet === weapon.key
  )
  return `${weapon.key}@${weapon.level}/${weapon.ascension}/R${weapon.refinement}|${conds}`
}
function candidateWeaponSignature(candidate: InvestmentCandidate): string {
  const w = candidate.weapon
  const conds = normalizeWeaponConds(candidate.conditionals)
  return `${w.key}@${w.level}/${w.ascension}/R${w.refinement}|${conds}`
}
export function investmentCharacters(req: InvestmentRequest) {
  return [req.live.character, ...(req.live.teammates ?? []).map(t => t.character)]
}
export function investmentReplacements(req: InvestmentRequest): InvestmentReplacement[] {
  if (req.replacements && req.replacements.length > 0) return req.replacements
  return req.replacement ? [req.replacement] : []
}
export function investmentBudgetReplacements(req: InvestmentRequest): InvestmentReplacement[] {
  return req.budgetReplacements ?? []
}
export function validateBudgetReplacements(
  req: InvestmentRequest,
  names?: InvestmentNamesLookup
): void {
  const reps = investmentBudgetReplacements(req)
  if (req.replacementScope === 'none') return
  if (reps.length === 0) return
  if (new Set(reps.map(r => r.teammate?.character.key)).size > MAX_BUDGET_REPLACEMENTS || reps.length > 12) {
    throw new Error(`金数分配至多支持 ${MAX_BUDGET_REPLACEMENTS} 名备选五星替换角色`)
  }
  const teammates = req.live.teammates ?? []
  const chars = investmentCharacters(req)
  const targetSlot = reps[0]!.slotIndex
  const seenLocs = new Set<string>()
  for (const rep of reps) {
    if (!Number.isInteger(rep.slotIndex) || rep.slotIndex < 1 || rep.slotIndex > teammates.length) {
      throw new Error('请选择有效的队友位置进行替换')
    }
    if (req.replacementScope === undefined && rep.slotIndex !== targetSlot) {
      throw new Error('金数分配中的备选替换角色须针对同一队友位置')
    }
    const repChar = rep.teammate?.character
    const repWeapon = rep.teammate?.weapon
    if (!repChar?.key || !repWeapon?.key) throw new Error('请完善备选替换角色与武器配置')
    const charMeta = resolveCharMeta(repChar.key, names)
    if (!isPullableFiveStar(repChar.key, names) && !(req.replacementScope !== undefined && charMeta && [4, 5].includes(charMeta.rarity) && rep.owned)) {
      throw new Error('金数分配中的备选替换角色仅限可抽取五星角色（不含旅行者、埃洛伊）')
    }
    const repLoc = charKeyToLocCharKey(repChar.key)
    const replacedOrig = chars[targetSlot]!
    if (replacedOrig.key === repChar.key || charKeyToLocCharKey(replacedOrig.key) === repLoc) {
      throw new Error('备选替换角色不能与被替换的原队友相同')
    }
    for (let i = 0; i < chars.length; i++) {
      if (i === targetSlot) continue
      const other = chars[i]!
      if (other.key === repChar.key || charKeyToLocCharKey(other.key) === repLoc) {
        throw new Error('备选替换角色不能与队伍中其他未替换成员重复')
      }
    }
    if (seenLocs.has(repLoc) && req.replacementScope === undefined) {
      throw new Error('备选替换角色不能重复选择同一角色')
    }
    seenLocs.add(repLoc)
    const weaponMeta = resolveWeaponMeta(repWeapon.key, names)
    if (charMeta?.weaponType && weaponMeta?.weaponType && weaponMeta.weaponType !== charMeta.weaponType) {
      throw new Error('备选替换角色的武器类型与角色不匹配')
    }
    if (weaponMeta?.rarity === 5 && !rep.baseWeaponOwnedId && !(req.standardWeaponsFree && isStandardFiveStarWeapon(repWeapon.key))) {
      throw new Error('备选角色的 0 金基础武器若为五星，须从库存选择（未拥有五星请放入候选五星武器计 1 金）')
    }
    if (rep.candidate) {
      const candMeta = resolveWeaponMeta(rep.candidate.weapon.key, names)
      if (candMeta?.rarity !== 5 || (charMeta?.weaponType && candMeta.weaponType !== charMeta.weaponType)) {
        throw new Error('备选替换角色的候选武器须为其可用的五星武器')
      }
      if (![0, 1].includes(rep.candidate.cost)) {
        throw new Error('武器成本须为 0 或 1 金')
      }
    }
  }
}
export function validateInvestmentReplacement(
  req: InvestmentRequest,
  names?: Pick<GameNamesBundle, 'characters' | 'weapons'>
): void {
  const reps = investmentReplacements(req)
  if (req.replacementScope === 'none') return
  if (reps.length === 0) throw new Error('请先选择要替换的队友与替换角色')
  const teammates = req.live.teammates ?? []
  const chars = investmentCharacters(req)
  for (const rep of reps) {
    if (!Number.isInteger(rep.slotIndex) || rep.slotIndex < 1 || rep.slotIndex > teammates.length) {
      throw new Error('请选择有效的队友位置进行替换')
    }
    const repChar = rep.teammate?.character
    const repWeapon = rep.teammate?.weapon
    if (!repChar?.key || !repWeapon?.key) throw new Error('请完善替换角色与武器配置')
    const repLoc = charKeyToLocCharKey(repChar.key)
    for (let i = 0; i < chars.length; i++) {
      if (i === rep.slotIndex) continue
      const other = chars[i]!
      if (other.key === repChar.key || charKeyToLocCharKey(other.key) === repLoc) {
        throw new Error('替换角色不能与队伍中其他未替换成员重复')
      }
    }
    if (names) {
      const charMeta = names.characters[repChar.key]
      const weaponMeta = names.weapons[repWeapon.key]
      if (charMeta && weaponMeta && weaponMeta.weaponType !== charMeta.weaponType) {
        throw new Error('替换角色的武器类型与角色不匹配')
      }
    }
  }
}
/**
 * How many scenarios `investmentScenarios` returns and how many distinct teams they use. Large
 * budget runs are counted without being built (the UI recounts on every settings change).
 */
export function investmentScenarioCount(req: InvestmentRequest, names?: InvestmentNamesLookup): { count: number; teams: number } {
  if (usesCombinationBudget(req)) return countCombinationBudgetScenarios(req, names)
  const rows = investmentScenarios(req, names)
  return { count: rows.length, teams: new Set(rows.map(s => s.teamSelections?.map(t => `${t.slotIndex}=${t.replacementIndex}`).join(',') ?? 'original')).size }
}

export function investmentScenarios(req: InvestmentRequest, names?: InvestmentNamesLookup): InvestmentScenario[] {
  if (usesCombinationBudget(req)) return combinationBudgetScenarios(req, names)
  if ((req.mode === 'replace' || req.mode === 'replace_opt') && req.replacementScope !== undefined) return scopedReplacementScenarios(req)
  const chars = investmentCharacters(req)
  const current = chars.map(c => c.constellation)
  if (req.mode === 'replace' || req.mode === 'replace_opt') {
    const reps = investmentReplacements(req)
    const teammates = req.live.teammates ?? []
    if (reps.length === 0) return []
    const multiRep = reps.length > 1
    const out: InvestmentScenario[] = []
    reps.forEach((rep, repIdx) => {
      if (!Number.isInteger(rep.slotIndex) || rep.slotIndex < 1 || rep.slotIndex > teammates.length) {
        return
      }
      const repLoc = charKeyToLocCharKey(rep.teammate.character.key)
      for (let i = 0; i < chars.length; i++) {
        if (i === rep.slotIndex) continue
        if (chars[i]!.key === rep.teammate.character.key || charKeyToLocCharKey(chars[i]!.key) === repLoc) {
          return
        }
      }
      const requestedConstellations = rep.constellations?.length
        ? Array.from(new Set(rep.constellations.filter(n => Number.isInteger(n) && n >= 0 && n <= 6))).sort((a, b) => a - b)
        : [rep.teammate.character.constellation]
      for (const c of requestedConstellations) {
        const cs = [...current]
        cs[rep.slotIndex] = c
        out.push({
          id: multiRep
            ? `replace-${repIdx}-${rep.slotIndex}-${rep.teammate.character.key}-c${c}`
            : requestedConstellations.length > 1
              ? `replace-${rep.slotIndex}-${rep.teammate.character.key}-c${c}`
              : `replace-${rep.slotIndex}-${rep.teammate.character.key}`,
          constellations: cs,
          weapons: chars.map(() => false),
          cost: 0,
          replacedSlot: rep.slotIndex,
          replacementIndex: repIdx,
        })
      }
    })
    return out
  }
  if (!Number.isInteger(req.budget) || req.budget < 0 || req.budget > MAX_INVESTMENT_BUDGET) throw new Error(BUDGET_RANGE_ERROR)
  const canBuyConstellation = (i: number) => isPullableFiveStar(chars[i]!.key, names)
  const rows: InvestmentScenario[] = []
  const add = (constellations: number[], weapons: boolean[], cost: number) => {
    rows.push({ id: `${constellations.join('-')}/${weapons.map(Number).join('')}`, constellations, weapons, cost })
  }
  if (req.mode !== 'budget') {
    chars.forEach((c, i) => {
      const choices = req.mode === 'quick' ? [1, 2, 3, 4, 5, 6] : req.members[i]?.selectedConstellations ?? []
      for (const n of new Set(choices)) if (Number.isInteger(n) && n > c.constellation && n <= 6) {
        const cs = [...current]; cs[i] = n
        add(cs, chars.map(() => false), n - c.constellation)
      }
    })
  } else {
    const origWeapons = [req.live.weapon, ...(req.live.teammates ?? []).map(t => t.weapon)]
    const origBaseWepSigs = origWeapons.map((w, idx) => baseWeaponSignature(w, req.live.conditionals, String(idx)))
    const origCandWepSigs = chars.map((_, idx) =>
      req.members[idx]?.candidate ? candidateWeaponSignature(req.members[idx]!.candidate!) : ''
    )
    const baselineSig = `-1||-1||0||${current.join(',')}||${origBaseWepSigs.join(';')}`
    const seenBudgetSigs = new Set<string>([baselineSig])

    // Upper bounds may overestimate (e.g. shared owned weapons), which is safe:
    // only branches that provably cannot reach the requested cost are removed.
    const remainingMax = new Array<number>(chars.length + 1).fill(0)
    for (let i = chars.length - 1; i >= 0; i--) {
      const member = req.members[i]
      const extra = member?.enabled ? (canBuyConstellation(i) ? Math.max(0, Math.min(6, Math.floor(member.maxConstellation)) - current[i]!) : 0) + (member.candidate?.cost ?? 0) : 0
      remainingMax[i] = remainingMax[i + 1]! + extra
    }
    const visit = (i: number, cs: number[], ws: boolean[], cost: number, owned: Set<string>) => {
      if (cost > req.budget || cost + remainingMax[i]! < req.budget) return
      if (i === chars.length) {
        if (cost === req.budget && (cost || ws.some(Boolean))) {
          const effWeps = ws.map((useCand, idx) => (useCand ? origCandWepSigs[idx]! : origBaseWepSigs[idx]!)).join(';')
          const sig = `-1||-1||${cost}||${cs.join(',')}||${effWeps}`
          if (!seenBudgetSigs.has(sig)) {
            seenBudgetSigs.add(sig)
            add(cs, ws, cost)
          }
        }
        return
      }
      const config = req.members[i]
      const maximum = config?.enabled && canBuyConstellation(i) ? Math.max(current[i]!, Math.min(6, Math.floor(config.maxConstellation))) : current[i]!
      for (let n = current[i]!; n <= maximum; n++) {
        const nextCost = cost + n - current[i]!
        if (nextCost > req.budget) break
        visit(i + 1, [...cs, n], [...ws, false], nextCost, owned)
        const candidate = config?.enabled ? config.candidate : undefined
        const isRedundantZeroCostCand =
          candidate !== undefined && candidate.cost === 0 && origCandWepSigs[i] === origBaseWepSigs[i]
        if (
          candidate &&
          !isRedundantZeroCostCand &&
          nextCost + candidate.cost <= req.budget &&
          (!candidate.ownedWeaponId || !owned.has(candidate.ownedWeaponId))
        ) {
          const nextOwned = new Set(owned)
          if (candidate.ownedWeaponId) nextOwned.add(candidate.ownedWeaponId)
          visit(i + 1, [...cs, n], [...ws, true], nextCost + candidate.cost, nextOwned)
        }
      }
    }
    visit(0, [], [], 0, new Set())

    const budgetReps = investmentBudgetReplacements(req)
    const teammates = req.live.teammates ?? []
    if (budgetReps.length > 0 && budgetReps.length <= MAX_BUDGET_REPLACEMENTS) {
      const targetSlot = budgetReps[0]!.slotIndex
      const seenLocs = new Set<string>()
      budgetReps.forEach((rep, repIdx) => {
        if (
          !Number.isInteger(rep.slotIndex) ||
          rep.slotIndex < 1 ||
          rep.slotIndex > teammates.length ||
          rep.slotIndex !== targetSlot
        ) {
          return
        }
        const repCharKey = rep.teammate?.character?.key
        const repWepKey = rep.teammate?.weapon?.key
        if (!repCharKey || !repWepKey) return
        if (!isPullableFiveStar(repCharKey, names)) return
        if (resolveWeaponMeta(repWepKey, names)?.rarity === 5 && !rep.baseWeaponOwnedId) return
        const repLoc = charKeyToLocCharKey(repCharKey)
        const replacedOrig = chars[targetSlot]!
        if (replacedOrig.key === repCharKey || charKeyToLocCharKey(replacedOrig.key) === repLoc) return
        for (let i = 0; i < chars.length; i++) {
          if (i === targetSlot) continue
          if (chars[i]!.key === repCharKey || charKeyToLocCharKey(chars[i]!.key) === repLoc) return
        }
        if (seenLocs.has(repLoc)) return
        seenLocs.add(repLoc)

        const repBaseWepSig = baseWeaponSignature(rep.teammate.weapon, rep.conditionals)
        const repCandWepSig = rep.candidate ? candidateWeaponSignature(rep.candidate) : ''
        const isOwned = Boolean(rep.owned)
        const baseC = Math.max(0, Math.min(6, Math.floor(rep.teammate.character.constellation || 0)))
        const minRepC = isOwned ? baseC : 0
        const maxRepC = Math.max(minRepC, Math.min(6, Math.floor(rep.maxConstellation ?? 6)))
        const repMinCost = isOwned ? 0 : 1
        const repMaxCost = (isOwned ? maxRepC - baseC : maxRepC + 1) + (rep.candidate?.cost ?? 0)

        const repRemainingMin = new Array<number>(chars.length + 1).fill(0)
        const repRemainingMax = new Array<number>(chars.length + 1).fill(0)
        for (let i = chars.length - 1; i >= 0; i--) {
          if (i === targetSlot) {
            repRemainingMin[i] = repRemainingMin[i + 1]! + repMinCost
            repRemainingMax[i] = repRemainingMax[i + 1]! + repMaxCost
          } else {
            const member = req.members[i]
            const extra = member?.enabled
              ? (canBuyConstellation(i) ? Math.max(0, Math.min(6, Math.floor(member.maxConstellation)) - current[i]!) : 0) +
                (member.candidate?.cost ?? 0)
              : 0
            repRemainingMin[i] = repRemainingMin[i + 1]!
            repRemainingMax[i] = repRemainingMax[i + 1]! + extra
          }
        }

        const visitRep = (i: number, cs: number[], ws: boolean[], cost: number, owned: Set<string>) => {
          if (cost + repRemainingMin[i]! > req.budget || cost + repRemainingMax[i]! < req.budget) return
          if (i === chars.length) {
            if (cost === req.budget) {
              const effWeps = ws
                .map((useCand, idx) =>
                  idx === targetSlot
                    ? useCand
                      ? repCandWepSig
                      : repBaseWepSig
                    : useCand
                      ? origCandWepSigs[idx]!
                      : origBaseWepSigs[idx]!
                )
                .join(';')
              const sig = `${targetSlot}||${repIdx}||${cost}||${cs.join(',')}||${effWeps}`
              if (!seenBudgetSigs.has(sig)) {
                seenBudgetSigs.add(sig)
                rows.push({
                  id: `r${repIdx}@${targetSlot}:${cs.join('-')}/${ws.map(Number).join('')}`,
                  constellations: cs,
                  weapons: ws,
                  cost,
                  replacedSlot: targetSlot,
                  replacementIndex: repIdx,
                })
              }
            }
            return
          }
          if (i === targetSlot) {
            for (let n = minRepC; n <= maxRepC; n++) {
              const charGold = isOwned ? n - baseC : n + 1
              const nextCost = cost + charGold
              if (nextCost > req.budget) break
              const canUseBase = !rep.baseWeaponOwnedId || !owned.has(rep.baseWeaponOwnedId)
              if (canUseBase) {
                const nextOwnedBase = rep.baseWeaponOwnedId ? new Set(owned).add(rep.baseWeaponOwnedId) : owned
                visitRep(i + 1, [...cs, n], [...ws, false], nextCost, nextOwnedBase)
              }
              const candidate = rep.candidate
              const isRedundantSameCopy =
                canUseBase &&
                candidate !== undefined &&
                candidate.cost === 0 &&
                repCandWepSig === repBaseWepSig &&
                (!rep.baseWeaponOwnedId || candidate.ownedWeaponId === rep.baseWeaponOwnedId)
              if (
                candidate &&
                !isRedundantSameCopy &&
                nextCost + candidate.cost <= req.budget &&
                (!candidate.ownedWeaponId || !owned.has(candidate.ownedWeaponId))
              ) {
                const nextOwned = new Set(owned)
                if (candidate.ownedWeaponId) nextOwned.add(candidate.ownedWeaponId)
                visitRep(i + 1, [...cs, n], [...ws, true], nextCost + candidate.cost, nextOwned)
              }
            }
            return
          }
          const config = req.members[i]
          const maximum =
            config?.enabled && canBuyConstellation(i)
              ? Math.max(current[i]!, Math.min(6, Math.floor(config.maxConstellation)))
              : current[i]!
          for (let n = current[i]!; n <= maximum; n++) {
            const nextCost = cost + n - current[i]!
            if (nextCost > req.budget) break
            visitRep(i + 1, [...cs, n], [...ws, false], nextCost, owned)
            const candidate = config?.enabled ? config.candidate : undefined
            const isRedundantZeroCostCand =
              candidate !== undefined && candidate.cost === 0 && origCandWepSigs[i] === origBaseWepSigs[i]
            if (
              candidate &&
              !isRedundantZeroCostCand &&
              nextCost + candidate.cost <= req.budget &&
              (!candidate.ownedWeaponId || !owned.has(candidate.ownedWeaponId))
            ) {
              const nextOwned = new Set(owned)
              if (candidate.ownedWeaponId) nextOwned.add(candidate.ownedWeaponId)
              visitRep(i + 1, [...cs, n], [...ws, true], nextCost + candidate.cost, nextOwned)
            }
          }
        }
        visitRep(0, [], [], 0, new Set())
      })
    }
  }
  return rows.filter(row => !hasInventoryWeaponConflict(req, row))
}

function scopedReplacementScenarios(req: InvestmentRequest): InvestmentScenario[] {
  const chars = investmentCharacters(req), reps = investmentReplacements(req), rows: InvestmentScenario[] = []
  if (new Set(reps.map(r => r.teammate.character.key)).size > MAX_REPLACE_CANDIDATES || reps.length > 12) throw new Error(`最多选择 ${MAX_REPLACE_CANDIDATES} 种备选角色；同角色可配置不同方案`)
  for (const selection of replacementFormations(req)) {
    if (!selection.length) continue // The unchanged team is already the baseline.
    const bySlot = new Map(selection.map(s => [s.slotIndex as number, s.replacementIndex]))
    const keys = chars.map((c, i) => bySlot.has(i) ? reps[bySlot.get(i)!]!.teammate.character.key : c.key).map(charKeyToLocCharKey)
    if (new Set(keys).size !== keys.length) continue
    const visit = (i: number, cs: number[]) => {
      if (i === chars.length) {
        const row: InvestmentScenario = { id: `swap:${selection.map(s => `${s.slotIndex}=${s.replacementIndex}`).join(',')}/${cs.join('-')}`, constellations: cs, weapons: chars.map(() => false), cost: 0, teamSelections: selection,
          ...(selection.length === 1 ? { replacedSlot: selection[0]!.slotIndex, replacementIndex: selection[0]!.replacementIndex } : {}) }
        if (hasInventoryWeaponConflict(req, row)) return
        const ids = new Set<string>()
        for (const mate of investmentContext(req, row).teammates ?? []) for (const a of mate.artifacts ?? []) { if (ids.has(a.id)) return; ids.add(a.id) }
        rows.push(row)
        if (rows.length > MAX_INVESTMENT_SCENARIOS) throw new Error(`可行方案超过 ${SCENARIO_LIMIT_TEXT} 项，请缩小替换范围`)
        return
      }
      const rep = bySlot.has(i) ? reps[bySlot.get(i)!]! : undefined
      const choices = rep ? rep.constellations?.length ? [...new Set(rep.constellations.filter(n => Number.isInteger(n) && n >= 0 && n <= 6))] : [rep.teammate.character.constellation] : [chars[i]!.constellation]
      for (const n of choices) visit(i + 1, [...cs, n])
    }
    visit(0, [])
  }
  return rows
}

export function investmentContext(req: InvestmentRequest, scenario: InvestmentScenario): LiveTeamSnapshotRequest {
  const live = structuredClone(req.live)
  const reps = req.mode === 'budget' ? investmentBudgetReplacements(req) : investmentReplacements(req)
  const selections = scenario.teamSelections ?? (scenario.replacedSlot !== undefined
    ? [{ slotIndex: scenario.replacedSlot, replacementIndex: scenario.replacementIndex ?? 0 }] : [])
  const selected = new Map<number, InvestmentReplacement>()
  const sharedChanges = new Map<string, ConditionalInput>()
  const sharedBase = new Map((req.live.conditionals ?? []).filter(c => c.src === 'all').map(c => [`${c.sheet}:${c.name}`, c.value]))
  for (const selection of selections) {
    const sourceRep = reps[selection.replacementIndex]
    if (!sourceRep) throw new Error('备选队友配置已失效，请重新选择')
    const idx = selection.slotIndex
    selected.set(idx, sourceRep)
    const rep = structuredClone(sourceRep)
    const src = String(idx) as ConditionalInput['src']
    live.teammates = (live.teammates ?? []).map((mate, i) => i === idx - 1 ? rep.teammate : mate)
    live.conditionals = [...(live.conditionals ?? []).filter(c => c.src !== src), ...rep.conditionals.map(c => ({ ...c, src }))]
    if (rep.teamConditionals !== undefined) {
      if (!scenario.teamSelections) live.conditionals = [...live.conditionals.filter(c => c.src !== 'all'), ...rep.teamConditionals.map(c => ({ ...c, src: 'all' as const }))]
      else for (const c of rep.teamConditionals) {
        const key = `${c.sheet}:${c.name}`
        if (sharedBase.get(key) === c.value) continue
        const existing = sharedChanges.get(key)
        if (existing && existing.value !== c.value) throw new Error('备选角色的共用队伍条件不一致，请将星辉领域等共用条件设置一致')
        sharedChanges.set(key, { ...c, src: 'all' })
      }
    }
  }
  if (sharedChanges.size) live.conditionals = [...(live.conditionals ?? []).filter(c => c.src !== 'all' || !sharedChanges.has(`${c.sheet}:${c.name}`)), ...sharedChanges.values()]
  const members = [{ character: live.character, weapon: live.weapon }, ...(live.teammates ?? [])]
  members.forEach((member, i) => {
    if (scenario.constellations[i] !== undefined) {
      member.character.constellation = scenario.constellations[i]!
    }
    const candidate = scenario.weapons[i]
      ? (selected.has(i) ? selected.get(i)?.candidate : req.members[i]?.candidate)
      : undefined
    if (!candidate) {
      const refinement = scenario.weaponRefinements?.[i]
      if (refinement !== undefined) member.weapon.refinement = refinement as IWeapon['refinement']
      return
    }
    const oldKey = member.weapon.key
    const src = String(i) as ConditionalInput['src']
    live.conditionals = (live.conditionals ?? []).filter(c => !(c.src === src && (c.sheet === oldKey || c.sheet === candidate.weapon.key)))
    live.conditionals = [...live.conditionals, ...candidate.conditionals.map(c => ({ ...c, src, sheet: candidate.weapon.key }))]
    member.weapon = { ...candidate.weapon, refinement: (scenario.weaponRefinements?.[i] ?? candidate.weapon.refinement) as IWeapon['refinement'] }
    if (i === 0) live.weapon = member.weapon
    // Teammate weapon assignment must update the actual cloned teammate object.
    else live.teammates![i - 1]!.weapon = member.weapon
  })
  live.conditionals = normalizeConditionalInputs(live.conditionals ?? [], members.map(m => m.character))
  return live
}

