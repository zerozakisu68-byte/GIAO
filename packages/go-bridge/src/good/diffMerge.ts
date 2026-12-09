import type {
  ArtifactSetKey,
  ArtifactSlotKey,
  MainStatKey,
  SubstatKey,
} from '@genshin-optimizer/gi/consts'
import type { ArtCharDatabase, ICachedArtifact } from '@genshin-optimizer/gi/db'
import type { IArtifact, IGOOD, ISubstat, IWeapon } from '@genshin-optimizer/gi/good'
import { validateGOODImport } from '@genshin-optimizer/gi/good'
import { allStats } from '@genshin-optimizer/gi/stats'

export type ArtifactDiffKind =
  | 'unchanged'
  | 'state_changed'
  | 'upgraded'
  | 'added'
  | 'missing'

export interface UpgradeCandidateMatch {
  existingId: string
  existing: ICachedArtifact
  score: number
}

export interface ArtifactDiffItem {
  diffId: string
  kind: ArtifactDiffKind
  existingId?: string
  existing?: ICachedArtifact
  incomingIndex?: number
  incoming?: IArtifact
  /** Human-readable field changes (e.g. level, lock, location, substats) */
  changedFields: string[]
  /** True when >=2 existing/incoming artifacts plausibly match upgrade paths */
  ambiguousUpgrade?: boolean
  upgradeCandidates?: UpgradeCandidateMatch[]
  /** Optional scanner metadata attached by OCR pipeline (confidence, warnings, thumbnail) */
  scanMeta?: {
    confidence?: number
    warnings?: string[]
    thumbnailBase64?: string
  }
}

export type DiffInventoryDomain = 'artifacts' | 'characters' | 'weapons'
export interface ArtifactDiffSummary {
  /** Source GOOD IDs in original array order, used only to remap imported builds. */
  incomingArtifactIds?: (string | null)[]
  captureSessionId?: string
  /** Desktop-issued origin; checked again by main before applying any changes. */
  sourceSlotId?: string
  sourceEpoch?: number
  sourceInventoryEpochs?: Record<DiffInventoryDomain, number>
  sourceDomains?: DiffInventoryDomain[]
  totalExisting: number
  totalIncoming: number
  unchangedCount: number
  stateChangedCount: number
  upgradedCount: number
  addedCount: number
  missingCount: number
  ambiguousUpgradeCount?: number
  items: ArtifactDiffItem[]
}

export interface ApplyDiffOptions {
  /** Whether to apply newly scanned artifacts (default: true) */
  applyAdded?: boolean
  /** Whether to apply detected artifact upgrades in-place preserving ID (default: true) */
  applyUpgraded?: boolean
  /** Whether to apply lock/location/astralMark state changes (default: true) */
  applyStateChanged?: boolean
  /**
   * Specific existing artifact IDs from `missing` items that the user explicitly
   * opted to delete. Defaults to empty array so partial scans NEVER wipe inventory.
   */
  deleteMissingIds?: string[]
  /** Optional subset of diffIds to exclude from applying */
  excludedDiffIds?: string[]
  /** Optional user-edited overrides keyed by diffId (e.g. manual OCR corrections) */
  overridesByDiffId?: Record<string, IArtifact>
  /** Explicit user binding for ambiguous upgrade items: diffId -> existingId */
  upgradeBindingsByDiffId?: Record<string, string>
}

export interface InvalidUpgradeBinding {
  diffId: string
  existingId: string
  reason: 'not_candidate' | 'missing_target' | 'duplicate_target'
}

export interface ApplyDiffResult {
  added: number
  upgraded: number
  stateChanged: number
  deleted: number
  skipped: number
  invalidBindings?: InvalidUpgradeBinding[]
}

const SUBSTAT_EXACT_TOLERANCE = 0.06
const SUBSTAT_UPGRADE_TOLERANCE = 0.11

function getDiscreteDisplayRolls(rarity: number, statKey: SubstatKey): number[] {
  const artSub = (allStats.art.sub as Record<string, Record<string, readonly number[]> | undefined>)[
    String(rarity)
  ]
  const raw = artSub?.[statKey]
  if (!raw || raw.length === 0) return []
  const isPct = statKey.endsWith('_')
  return raw.map((v) => (isPct ? v * 100 : v))
}

function getPossibleRollCounts(
  rarity: number,
  statKey: SubstatKey,
  oldVal: number,
  newVal: number,
  minRolls: number,
  maxRolls: number
): number[] {
  const isPct = statKey.endsWith('_')
  const zeroTol = isPct ? 0.06 : 0.6
  const rollTol = isPct ? 0.11 : 1.1
  const delta = newVal - oldVal
  if (delta + zeroTol < 0) return []

  const valid: number[] = []
  if (minRolls <= 0 && Math.abs(delta) <= zeroTol) {
    valid.push(0)
  }

  const tiers = getDiscreteDisplayRolls(rarity, statKey)
  if (tiers.length === 0 || maxRolls <= 0) {
    // Fallback if unknown stat/rarity
    if (maxRolls > 0 && delta > zeroTol && minRolls <= maxRolls) {
      for (let k = Math.max(1, minRolls); k <= maxRolls; k++) valid.push(k)
    }
    return valid
  }

  // Compute reachable sums for k = 1..maxRolls draws with replacement from 4 tiers
  let sums: number[] = [0]
  for (let k = 1; k <= maxRolls; k++) {
    const nextSums: number[] = []
    for (const s of sums) {
      for (const t of tiers) {
        const candidate = s + t
        // Deduplicate within 1e-4 to keep set tiny
        if (!nextSums.some((x) => Math.abs(x - candidate) < 1e-4)) {
          nextSums.push(candidate)
        }
      }
    }
    sums = nextSums
    if (k >= minRolls) {
      const tol = rollTol + (isPct ? 0.03 * k : 0.3 * k)
      if (sums.some((s) => Math.abs(delta - s) <= tol)) {
        valid.push(k)
      }
    }
  }
  return valid
}

function normalizeSubstats(substats: readonly ISubstat[] | undefined): Map<SubstatKey, number> {
  const map = new Map<SubstatKey, number>()
  if (!substats) return map
  for (const s of substats) {
    if (s.key) {
      map.set(s.key as SubstatKey, s.value)
    }
  }
  return map
}

function sameCoreIdentity(
  a: { setKey: ArtifactSetKey; slotKey: ArtifactSlotKey; rarity: number; mainStatKey: MainStatKey },
  b: { setKey: ArtifactSetKey; slotKey: ArtifactSlotKey; rarity: number; mainStatKey: MainStatKey }
): boolean {
  return (
    a.setKey === b.setKey &&
    a.slotKey === b.slotKey &&
    a.rarity === b.rarity &&
    a.mainStatKey === b.mainStatKey
  )
}

function substatsEqual(a: readonly ISubstat[] | undefined, b: readonly ISubstat[] | undefined): boolean {
  const mapA = normalizeSubstats(a)
  const mapB = normalizeSubstats(b)
  if (mapA.size !== mapB.size) return false
  for (const [k, vA] of mapA.entries()) {
    const vB = mapB.get(k)
    if (vB === undefined || Math.abs(vA - vB) > SUBSTAT_EXACT_TOLERANCE) return false
  }
  return true
}

function getMetadataChanges(existing: ICachedArtifact, incoming: IArtifact): string[] {
  const changes: string[] = []
  if ((existing.location ?? '') !== (incoming.location ?? '')) changes.push('location')
  if (Boolean(existing.lock) !== Boolean(incoming.lock)) changes.push('lock')
  if (Boolean(existing.astralMark) !== Boolean(incoming.astralMark)) changes.push('astralMark')
  if (Boolean(existing.elixirCrafted) !== Boolean(incoming.elixirCrafted)) changes.push('elixirCrafted')
  return changes
}

/**
 * Checks whether `incoming` is a plausible leveled-up version of `existing`
 * using discrete substat roll reachability and upgrade-node roll budget checks.
 * Returns a match quality score (>= 0) or -1 if incompatible.
 */
function upgradeMatchScore(existing: ICachedArtifact, incoming: IArtifact): number {
  if (!sameCoreIdentity(existing, incoming)) return -1
  if (incoming.level <= existing.level) return -1

  const oldSubs = normalizeSubstats(existing.substats)
  const newSubs = normalizeSubstats(incoming.substats)
  if (newSubs.size < oldSubs.size || newSubs.size > 4) return -1

  const oldNodes = Math.floor(existing.level / 4)
  const newNodes = Math.floor(incoming.level / 4)
  const deltaRolls = newNodes - oldNodes
  const newKeys = [...newSubs.keys()].filter((k) => !oldSubs.has(k))
  if (newKeys.length > deltaRolls) return -1

  // If existing had a known unactivated substat, incoming must either keep it unactivated or activate it
  const oldUnact = normalizeSubstats(existing.unactivatedSubstats)
  const newUnact = normalizeSubstats(incoming.unactivatedSubstats)
  for (const [key, oldVal] of oldUnact.entries()) {
    const activatedVal = newSubs.get(key)
    const stillUnactVal = newUnact.get(key)
    if (activatedVal === undefined && stillUnactVal === undefined) return -1
    const targetVal = activatedVal ?? stillUnactVal ?? 0
    if (targetVal + SUBSTAT_UPGRADE_TOLERANCE < oldVal) return -1
  }

  const upgradeBudget = deltaRolls - newKeys.length
  let statDeltaSum = 0
  const rollChoicesPerStat: number[][] = []

  for (const [key, oldVal] of oldSubs.entries()) {
    const newVal = newSubs.get(key)
    if (newVal === undefined) return -1
    if (newVal + SUBSTAT_UPGRADE_TOLERANCE < oldVal) return -1
    const choices = getPossibleRollCounts(existing.rarity, key, oldVal, newVal, 0, upgradeBudget)
    if (choices.length === 0) return -1
    rollChoicesPerStat.push(choices)
    statDeltaSum += Math.max(0, newVal - oldVal)
  }

  for (const key of newKeys) {
    const newVal = newSubs.get(key)!
    const oldUnactVal = oldUnact.get(key)
    if (oldUnactVal !== undefined) {
      // Unlock consumes 1 roll (the unactivated value itself), remaining rolls are upgrades
      const choices = getPossibleRollCounts(
        existing.rarity,
        key,
        oldUnactVal,
        newVal,
        0,
        upgradeBudget
      )
      if (choices.length === 0) return -1
      rollChoicesPerStat.push(choices)
      statDeltaSum += Math.max(0, newVal - oldUnactVal)
    } else {
      // Total rolls on newly appeared substat = 1 (unlock) + extra upgrades
      const totalChoices = getPossibleRollCounts(
        existing.rarity,
        key,
        0,
        newVal,
        1,
        1 + upgradeBudget
      )
      if (totalChoices.length === 0) return -1
      rollChoicesPerStat.push(totalChoices.map((c) => c - 1))
      statDeltaSum += newVal
    }
  }

  // Subset-sum DP: verify total discrete rolls across all substats can equal upgradeBudget
  let reachable = new Set<number>([0])
  for (const choices of rollChoicesPerStat) {
    const next = new Set<number>()
    for (const s of reachable) {
      for (const c of choices) {
        if (s + c <= upgradeBudget) next.add(s + c)
      }
    }
    reachable = next
    if (reachable.size === 0) return -1
  }
  if (!reachable.has(upgradeBudget)) return -1

  // Higher score for closer level delta, same location, and more shared substats
  let score = 100
  score += oldSubs.size * 20
  if ((existing.location ?? '') === (incoming.location ?? '')) score += 25
  if (Boolean(existing.lock) === Boolean(incoming.lock)) score += 10
  score -= (incoming.level - existing.level) * 0.5
  score -= statDeltaSum * 0.01
  return score
}

export function validateIncomingGOOD(payload: unknown): {
  valid: boolean
  data?: IGOOD
  errors: Array<{ path: string; message: string }>
} {
  const res = validateGOODImport(payload)
  if (res.success) {
    return { valid: true, data: res.data, errors: [] }
  }
  return { valid: false, errors: res.errors }
}

/**
 * Computes a deterministic incremental diff between existing database artifacts
 * and newly scanned/imported GOOD artifacts.
 */
export function computeArtifactDiff(
  existingArtifacts: readonly ICachedArtifact[],
  incomingArtifacts: readonly IArtifact[],
  scanMetaByIndex?: Record<number, ArtifactDiffItem['scanMeta']>
): ArtifactDiffSummary {
  const usedExisting = new Set<string>()
  const usedIncoming = new Set<number>()
  const items: ArtifactDiffItem[] = []
  let seq = 0
  const nextId = (prefix: string) => `${prefix}_${++seq}`

  // Pass 1: Exact matches (including metadata)
  for (let i = 0; i < incomingArtifacts.length; i++) {
    const inc = incomingArtifacts[i]!
    const match = existingArtifacts.find(
      (ex) =>
        !usedExisting.has(ex.id) &&
        sameCoreIdentity(ex, inc) &&
        ex.level === inc.level &&
        substatsEqual(ex.substats, inc.substats) &&
        substatsEqual(ex.unactivatedSubstats, inc.unactivatedSubstats) &&
        getMetadataChanges(ex, inc).length === 0
    )
    if (match) {
      usedExisting.add(match.id)
      usedIncoming.add(i)
      items.push({
        diffId: nextId('unch'),
        kind: 'unchanged',
        existingId: match.id,
        existing: match,
        incomingIndex: i,
        incoming: inc,
        changedFields: [],
        scanMeta: scanMetaByIndex?.[i],
      })
    }
  }

  // Pass 2: Same stats/level, only state/metadata changed (location, lock, astralMark, elixirCrafted)
  for (let i = 0; i < incomingArtifacts.length; i++) {
    if (usedIncoming.has(i)) continue
    const inc = incomingArtifacts[i]!
    const match = existingArtifacts.find(
      (ex) =>
        !usedExisting.has(ex.id) &&
        sameCoreIdentity(ex, inc) &&
        ex.level === inc.level &&
        substatsEqual(ex.substats, inc.substats) &&
        substatsEqual(ex.unactivatedSubstats, inc.unactivatedSubstats)
    )
    if (match) {
      usedExisting.add(match.id)
      usedIncoming.add(i)
      items.push({
        diffId: nextId('meta'),
        kind: 'state_changed',
        existingId: match.id,
        existing: match,
        incomingIndex: i,
        incoming: inc,
        changedFields: getMetadataChanges(match, inc),
        scanMeta: scanMetaByIndex?.[i],
      })
    }
  }

  // Pass 3: Upgrade detection (require unambiguous 1-to-1 match; flag ambiguous candidates instead of overwriting)
  const upgradePairs: Array<{ existing: ICachedArtifact; incomingIndex: number; score: number }> = []
  for (let i = 0; i < incomingArtifacts.length; i++) {
    if (usedIncoming.has(i)) continue
    const inc = incomingArtifacts[i]!
    for (const ex of existingArtifacts) {
      if (usedExisting.has(ex.id)) continue
      const score = upgradeMatchScore(ex, inc)
      if (score >= 0) {
        upgradePairs.push({ existing: ex, incomingIndex: i, score })
      }
    }
  }

  const pairsByIncoming = new Map<number, Array<{ existing: ICachedArtifact; incomingIndex: number; score: number }>>()
  const pairsByExisting = new Map<string, Array<{ existing: ICachedArtifact; incomingIndex: number; score: number }>>()
  for (const p of upgradePairs) {
    const listInc = pairsByIncoming.get(p.incomingIndex) ?? []
    listInc.push(p)
    pairsByIncoming.set(p.incomingIndex, listInc)
    const listEx = pairsByExisting.get(p.existing.id) ?? []
    listEx.push(p)
    pairsByExisting.set(p.existing.id, listEx)
  }

  for (const pair of upgradePairs) {
    const incMatches = pairsByIncoming.get(pair.incomingIndex) ?? []
    const exMatches = pairsByExisting.get(pair.existing.id) ?? []
    if (incMatches.length !== 1 || exMatches.length !== 1) continue
    if (usedExisting.has(pair.existing.id) || usedIncoming.has(pair.incomingIndex)) continue
    const inc = incomingArtifacts[pair.incomingIndex]!
    usedExisting.add(pair.existing.id)
    usedIncoming.add(pair.incomingIndex)
    const changed = ['level', 'substats', ...getMetadataChanges(pair.existing, inc)]
    items.push({
      diffId: nextId('upg'),
      kind: 'upgraded',
      existingId: pair.existing.id,
      existing: pair.existing,
      incomingIndex: pair.incomingIndex,
      incoming: inc,
      changedFields: changed,
      scanMeta: scanMetaByIndex?.[pair.incomingIndex],
    })
  }

  // Pass 4: Brand new artifacts (and ambiguous upgrade candidates requiring user confirmation)
  for (let i = 0; i < incomingArtifacts.length; i++) {
    if (usedIncoming.has(i)) continue
    const candidates = (pairsByIncoming.get(i) ?? [])
      .filter((p) => !usedExisting.has(p.existing.id))
      .sort((a, b) => b.score - a.score)
      .map((p) => ({
        existingId: p.existing.id,
        existing: p.existing,
        score: p.score,
      }))
    const isAmbiguous = candidates.length > 0
    items.push({
      diffId: nextId('add'),
      kind: 'added',
      incomingIndex: i,
      incoming: incomingArtifacts[i]!,
      changedFields: isAmbiguous ? ['ambiguous_upgrade'] : ['new'],
      ...(isAmbiguous ? { ambiguousUpgrade: true, upgradeCandidates: candidates } : {}),
      scanMeta: scanMetaByIndex?.[i],
    })
  }

  // Pass 5: Missing from scan (existing but not observed in incoming scan)
  for (const ex of existingArtifacts) {
    if (usedExisting.has(ex.id)) continue
    items.push({
      diffId: nextId('miss'),
      kind: 'missing',
      existingId: ex.id,
      existing: ex,
      changedFields: ['not_in_scan'],
    })
  }

  return {
    totalExisting: existingArtifacts.length,
    totalIncoming: incomingArtifacts.length,
    unchangedCount: items.filter((x) => x.kind === 'unchanged').length,
    stateChangedCount: items.filter((x) => x.kind === 'state_changed').length,
    upgradedCount: items.filter((x) => x.kind === 'upgraded').length,
    addedCount: items.filter((x) => x.kind === 'added').length,
    missingCount: items.filter((x) => x.kind === 'missing').length,
    ambiguousUpgradeCount: items.filter((x) => x.ambiguousUpgrade).length,
    items,
  }
}

/**
 * Applies a previously computed ArtifactDiffSummary onto an ArtCharDatabase.
 * Preserves existing artifact IDs (and therefore character/build bindings) on
 * upgrades and state changes; never deletes missing artifacts unless explicitly listed.
 */
export function applyArtifactDiff(
  db: ArtCharDatabase,
  diff: ArtifactDiffSummary,
  options: ApplyDiffOptions = {},
  onResolved?: (incomingIndex: number, artifactId: string) => void
): ApplyDiffResult {
  const applyAdded = options.applyAdded ?? true
  const applyUpgraded = options.applyUpgraded ?? true
  const applyStateChanged = options.applyStateChanged ?? true
  const deleteMissingSet = new Set(options.deleteMissingIds ?? [])
  const excludedSet = new Set(options.excludedDiffIds ?? [])
  const overrides = options.overridesByDiffId ?? {}
  const upgradeBindings = options.upgradeBindingsByDiffId ?? {}
  const boundExistingIds = new Set<string>()

  const result: ApplyDiffResult = {
    added: 0,
    upgraded: 0,
    stateChanged: 0,
    deleted: 0,
    skipped: 0,
  }
  const invalidBindings: InvalidUpgradeBinding[] = []

  for (const item of diff.items) {
    if (excludedSet.has(item.diffId)) {
      result.skipped++
      continue
    }

    const payload = overrides[item.diffId] ?? item.incoming
    let resolvedId = item.existingId

    switch (item.kind) {
      case 'unchanged':
        result.skipped++
        break
      case 'added': {
        const boundId = upgradeBindings[item.diffId]
        if (boundId) {
          const isCandidate = Boolean(
            item.upgradeCandidates?.some((c) => c.existingId === boundId)
          )
          if (!isCandidate) {
            invalidBindings.push({
              diffId: item.diffId,
              existingId: boundId,
              reason: 'not_candidate',
            })
            result.skipped++
          } else if (boundExistingIds.has(boundId)) {
            invalidBindings.push({
              diffId: item.diffId,
              existingId: boundId,
              reason: 'duplicate_target',
            })
            result.skipped++
          } else if (!db.arts.get(boundId)) {
            invalidBindings.push({
              diffId: item.diffId,
              existingId: boundId,
              reason: 'missing_target',
            })
            result.skipped++
          } else if (applyUpgraded && payload) {
            db.arts.set(boundId, payload)
            resolvedId = boundId
            boundExistingIds.add(boundId)
            result.upgraded++
          } else {
            result.skipped++
          }
        } else if (applyAdded && payload) {
          resolvedId = db.arts.new(payload)
          result.added++
        } else {
          result.skipped++
        }
        break
      }
      case 'upgraded':
        if (applyUpgraded && item.existingId && payload) {
          db.arts.set(item.existingId, payload)
          result.upgraded++
        } else {
          result.skipped++
        }
        break
      case 'state_changed':
        if (applyStateChanged && item.existingId && payload) {
          const existing = db.arts.get(item.existingId)
          const mergedPayload: IArtifact = existing
            ? {
                ...payload,
                totalRolls: payload.totalRolls ?? existing.totalRolls,
                elixirCrafted: payload.elixirCrafted ?? existing.elixirCrafted,
                substats: payload.substats.map((sub) => {
                  if (!sub.key || sub.initialValue !== undefined) return sub
                  const prevSub = existing.substats.find(
                    (s) => s.key === sub.key && Math.abs(s.value - sub.value) <= SUBSTAT_EXACT_TOLERANCE
                  )
                  return prevSub?.initialValue !== undefined
                    ? { ...sub, initialValue: prevSub.initialValue }
                    : sub
                }),
              }
            : payload
          db.arts.set(item.existingId, mergedPayload)
          result.stateChanged++
        } else {
          result.skipped++
        }
        break
      case 'missing':
        if (
          item.existingId &&
          deleteMissingSet.has(item.existingId) &&
          !boundExistingIds.has(item.existingId)
        ) {
          db.arts.remove(item.existingId)
          result.deleted++
        } else {
          result.skipped++
        }
        break
    }
    if (item.incomingIndex !== undefined && resolvedId && db.arts.get(resolvedId)) onResolved?.(item.incomingIndex, resolvedId)
  }

  if (invalidBindings.length > 0) {
    result.invalidBindings = invalidBindings
  }
  return result
}

/**
 * Count-based weapon merge: preserves multiple identical weapons in GOOD imports
 * while remaining idempotent when re-importing the same file.
 */
export function mergeIncomingWeapons(
  db: ArtCharDatabase,
  incomingWeapons: readonly IWeapon[]
): { added: number; skipped: number } {
  const dummyKeys = new Set([
    'DullBlade',
    'WasterGreatsword',
    'BeginnersProtector',
    'ApprenticesNotes',
    'HuntersBow',
  ])
  const sigOf = (w: IWeapon) =>
    `${w.key}|${w.level}|${w.ascension}|${w.refinement}|${w.location ?? ''}`

  const existingCounts = new Map<string, number>()
  for (const w of db.weapons.values) {
    const sig = sigOf(w)
    existingCounts.set(sig, (existingCounts.get(sig) ?? 0) + 1)
  }

  const incomingRealLocs = new Set<string>()
  const incomingBySig = new Map<string, IWeapon[]>()
  for (const w of incomingWeapons) {
    if (w.location && !dummyKeys.has(w.key)) {
      incomingRealLocs.add(w.location)
    }
    const sig = sigOf(w)
    const list = incomingBySig.get(sig) ?? []
    list.push(w)
    incomingBySig.set(sig, list)
  }

  // Remember placeholder weapon IDs on locations that are receiving a real equipped weapon
  const dummyIdsToClean: string[] = []
  for (const existing of db.weapons.values) {
    if (
      existing.location &&
      incomingRealLocs.has(existing.location) &&
      dummyKeys.has(existing.key) &&
      existing.refinement === 1 &&
      !existing.lock
    ) {
      dummyIdsToClean.push(existing.id)
    }
  }

  let added = 0
  let skipped = 0
  for (const [sig, list] of incomingBySig.entries()) {
    const have = existingCounts.get(sig) ?? 0
    const toAdd = Math.max(0, list.length - have)
    skipped += list.length - toAdd
    for (let i = 0; i < toAdd; i++) {
      db.weapons.new(list[i]!)
      added++
    }
  }

  // Clean up replaced 1-star default placeholders after equipping real weapons
  for (const dummyId of dummyIdsToClean) {
    if (db.weapons.get(dummyId)) {
      db.weapons.remove(dummyId)
    }
  }
  return { added, skipped }
}
