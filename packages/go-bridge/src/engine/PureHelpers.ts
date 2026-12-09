import type { ArtifactSetKey, CharacterKey } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact } from '@genshin-optimizer/gi/db'
import type { CondCatalogMap, LocalizedText } from './CondCatalog'

export type PureReactionMode = 'none' | 'vaporize' | 'melt' | 'aggravate' | 'spread'

export interface PureConditionalInput {
  src: '0' | '1' | '2' | '3' | 'all'
  sheet: string
  name: string
  value: number | string
}

export interface PureFormulaTargetOption {
  id: string
  sheet: string
  name: string
  dim: string
  category: 'character' | 'reaction' | 'stat' | 'fun'
  group: string
  element?: string
  label?: LocalizedText
}

/** Missing combat conditions stay off. Callers may explicitly supply saved or user-selected conditions. */
export function buildDefaultSetConditionals(
  setKey: string,
  catalog: CondCatalogMap
): PureConditionalInput[] {
  // Combat activation is explicitly selected by the player; never assume max stacks.
  void setKey; void catalog
  return []
}

export interface GoCustomTargetJson {
  weight: number
  path: string[]
  hitMode?: string
  reaction?: string
  infusionAura?: string
  bonusStats?: Record<string, number>
  description?: string
}

export interface GoCustomMultiTargetJson {
  name: string
  description?: string
  targets: GoCustomTargetJson[]
}

export interface GoMultiTargetImportFrame {
  id: string
  formulaId: string
  label: string
  multiplier: number
  reaction: PureReactionMode
}

export interface GoMultiTargetImportResult {
  name: string
  description?: string
  frames: GoMultiTargetImportFrame[]
  warnings: string[]
  matchedCount: number
  unmatchedCount: number
}

function normalizePathTokens(pathArr: readonly string[]): string[] {
  return pathArr
    .map((s) => String(s).trim())
    .filter(Boolean)
    .map((s) => s.toLowerCase())
}

function matchFormulaFromGoPath(
  pathArr: readonly string[],
  charKey: string,
  formulas: readonly PureFormulaTargetOption[]
): PureFormulaTargetOption | undefined {
  const tokens = normalizePathTokens(pathArr)
  if (tokens.length === 0) return undefined

  const charFormulas = formulas.filter((f) => f.category === 'character')
  const candidates = charFormulas.length > 0 ? charFormulas : formulas

  const joinedUnderscore = tokens.join('_')
  const joinedCamel = tokens
    .map((t, idx) => (idx === 0 ? t : t.charAt(0).toUpperCase() + t.slice(1)))
    .join('')

  // 1. Direct name match (e.g. ['normal', '0'] -> 'normal_0', ['skill', 'dmg'] -> 'skill_dmg' or 'skill')
  const exact = candidates.find((f) => {
    const fn = f.name.toLowerCase()
    const fid = f.id.toLowerCase()
    return (
      fn === joinedUnderscore ||
      fn === joinedCamel ||
      fid === `${charKey.toLowerCase()}:${joinedUnderscore}:dmg` ||
      (tokens.length === 2 && tokens[1] === 'dmg' && (fn === tokens[0] || fn === `${tokens[0]}_dmg`))
    )
  })
  if (exact) return exact

  // 2. Group + segment fuzzy match (e.g. ['plunging', 'high'] -> group 'plunging' + 'high')
  const [gTok, ...rest] = tokens
  const restJoined = rest.join('_')
  const groupMatches = candidates.filter((f) => f.group.toLowerCase() === gTok)
  if (groupMatches.length > 0) {
    if (rest.length === 0) return groupMatches[0]
    const subMatch =
      groupMatches.find((f) => {
        const fn = f.name.toLowerCase()
        return fn === restJoined || fn.includes(restJoined) || rest.every((r) => fn.includes(r))
      }) ??
      (restJoined === 'dmg' ? groupMatches[0] : undefined)
    if (subMatch) return subMatch
  }

  // 3. Token inclusion across all formulas
  return candidates.find((f) => {
    const fn = f.name.toLowerCase()
    return tokens.every((t) => t === 'dmg' || fn.includes(t))
  })
}

const VALID_REACTIONS = new Set<PureReactionMode>(['vaporize', 'melt', 'aggravate', 'spread'])

export function importGoCustomMultiTarget(
  rawInput: string | GoCustomMultiTargetJson,
  charKey: CharacterKey,
  formulas: readonly PureFormulaTargetOption[]
): GoMultiTargetImportResult {
  const parsed: unknown = typeof rawInput === 'string' ? JSON.parse(rawInput) : rawInput
  if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as GoCustomMultiTargetJson).targets)) {
    throw new Error('无效的 GO CustomMultiTarget JSON：缺少 targets 数组')
  }
  const obj = parsed as GoCustomMultiTargetJson
  const warnings: string[] = []
  const frames: GoMultiTargetImportFrame[] = []
  let unmatchedCount = 0

  obj.targets.forEach((t, idx) => {
    if (!t || !Array.isArray(t.path)) {
      unmatchedCount++
      warnings.push(`第 ${idx + 1} 项缺少 path 数组，已跳过`)
      return
    }
    const matched = matchFormulaFromGoPath(t.path, charKey, formulas)
    if (!matched) {
      unmatchedCount++
      warnings.push(`第 ${idx + 1} 项未能匹配技能路径 [${t.path.join(', ')}]，已跳过`)
      return
    }

    if (t.hitMode && t.hitMode !== 'avgHit') {
      warnings.push(`第 ${idx + 1} 项 (${t.path.join('.')}) 使用了单段命中模式 "${t.hitMode}"，GIAO 将使用全局暴击模式`)
    }
    if (t.infusionAura) {
      warnings.push(`第 ${idx + 1} 项 (${t.path.join('.')}) 包含附魔光环 "${t.infusionAura}"，请确保队伍中有对应附魔角色`)
    }
    if (t.bonusStats && Object.keys(t.bonusStats).length > 0) {
      warnings.push(`第 ${idx + 1} 项 (${t.path.join('.')}) 包含单段独立 bonusStats，GIAO 暂不按单段生效，已忽略`)
    }

    const weight = typeof t.weight === 'number' && Number.isFinite(t.weight) && t.weight > 0 ? t.weight : 1
    const rawReaction = String(t.reaction ?? '').toLowerCase() as PureReactionMode
    const reaction: PureReactionMode = VALID_REACTIONS.has(rawReaction) ? rawReaction : 'none'
    if (t.reaction && reaction === 'none') {
      warnings.push(`第 ${idx + 1} 项的反应 "${t.reaction}" 暂不支持单段标注，已重置为无反应`)
    }

    frames.push({
      id: `go_imp_${Date.now().toString(36)}_${idx}`,
      formulaId: matched.id,
      label: t.description?.trim() || matched.label?.chs || matched.name,
      multiplier: weight,
      reaction,
    })
  })

  return {
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : 'Imported Multi-Opt',
    description: typeof obj.description === 'string' ? obj.description : undefined,
    frames,
    warnings,
    matchedCount: frames.length,
    unmatchedCount,
  }
}

export function exportGoCustomMultiTarget(
  name: string,
  frames: readonly { formulaId: string; label: string; multiplier: number; reaction: PureReactionMode }[],
  formulas: readonly PureFormulaTargetOption[],
  description?: string
): GoCustomMultiTargetJson {
  const byId = new Map(formulas.map((f) => [f.id, f]))
  const targets: GoCustomTargetJson[] = frames.map((fr) => {
    const opt = byId.get(fr.formulaId)
    let pathArr: string[] = ['skill', 'dmg']
    if (opt) {
      if (opt.name.startsWith(`${opt.group}_`)) {
        pathArr = [opt.group, opt.name.slice(opt.group.length + 1) || 'dmg']
      } else if (opt.name === opt.group) {
        pathArr = [opt.group, 'dmg']
      } else {
        pathArr = [opt.group, opt.name]
      }
    }
    return {
      weight: fr.multiplier > 0 ? fr.multiplier : 1,
      path: pathArr,
      hitMode: 'avgHit',
      ...(fr.reaction !== 'none' ? { reaction: fr.reaction } : {}),
      bonusStats: {},
      description: fr.label || '',
    }
  })

  return {
    name: name.trim() || 'GIAO Multi-Opt',
    ...(description ? { description } : {}),
    targets,
  }
}

export interface ArtifactDupGroup {
  id: string
  kind: 'duplicate' | 'upgraded'
  keepId: string
  dropIds: string[]
  reasonChs: string
  reasonEn: string
  artifacts: ICachedArtifact[]
}

function normalizeSubMap(art: ICachedArtifact): Map<string, number> {
  const m = new Map<string, number>()
  for (const s of art.substats) {
    if (!s.key || !s.value) continue
    m.set(s.key, Math.round(s.value * 10))
  }
  return m
}

function isProtectedArtifact(a: ICachedArtifact): number {
  return (a.location ? 2 : 0) + (a.lock ? 1 : 0)
}

/**
 * Scans artifacts for exact duplicates and suspected pre-upgrade / post-upgrade pairs.
 * Normalizes substat values to 0.1 precision (`Math.round(val * 10)`) to avoid OCR/floating-point false negatives.
 */
export function findDuplicateAndUpgradedArtifacts(
  artifacts: readonly ICachedArtifact[]
): ArtifactDupGroup[] {
  const buckets = new Map<string, ICachedArtifact[]>()
  for (const a of artifacts) {
    const bucketKey = `${a.setKey}:${a.slotKey}:${a.rarity}:${a.mainStatKey}`
    const list = buckets.get(bucketKey)
    if (list) list.push(a)
    else buckets.set(bucketKey, [a])
  }

  const groups: ArtifactDupGroup[] = []
  const droppedInDup = new Set<string>()

  for (const list of buckets.values()) {
    if (list.length < 2) continue

    // 1. Exact duplicates (same level + same normalized substat key/values)
    const sigMap = new Map<string, ICachedArtifact[]>()
    for (const a of list) {
      const subs = Array.from(normalizeSubMap(a).entries())
        .sort(([k1], [k2]) => k1.localeCompare(k2))
        .map(([k, v]) => `${k}=${v}`)
        .join('|')
      const sig = `${a.level}:${subs}`
      const arr = sigMap.get(sig)
      if (arr) arr.push(a)
      else sigMap.set(sig, [a])
    }
    for (const dupList of sigMap.values()) {
      if (dupList.length < 2) continue
      const sorted = [...dupList].sort(
        (a, b) => isProtectedArtifact(b) - isProtectedArtifact(a) || a.id.localeCompare(b.id)
      )
      const keep = sorted[0]!
      const drops = sorted.slice(1)
      for (const item of drops) droppedInDup.add(item.id)
      groups.push({
        id: `dup:${keep.id}`,
        kind: 'duplicate',
        keepId: keep.id,
        dropIds: drops.map((d) => d.id),
        reasonChs: `完全重复（+` + keep.level + `，词条与数值完全一致）`,
        reasonEn: `Exact duplicate (+${keep.level}, identical substats)`,
        artifacts: sorted,
      })
    }

    // 2. Suspected upgraded pairs: match each older piece to the closest higher-level newer piece
    //    and enforce roll-step sanity (increasedKeys + addedKeys <= available +4 upgrade steps).
    const remaining = [...list]
      .filter((a) => !droppedInDup.has(a.id))
      .sort((a, b) => a.level - b.level || isProtectedArtifact(a) - isProtectedArtifact(b))

    const groupedByNewer = new Map<string, { newer: ICachedArtifact; older: ICachedArtifact[] }>()
    for (let i = 0; i < remaining.length; i++) {
      const older = remaining[i]!
      const olderSubs = normalizeSubMap(older)
      if (olderSubs.size === 0) continue

      let bestNewer: ICachedArtifact | null = null
      let bestScore = Number.POSITIVE_INFINITY

      for (let j = i + 1; j < remaining.length; j++) {
        const newer = remaining[j]!
        if (newer.level <= older.level) continue
        const newerSubs = normalizeSubMap(newer)
        if (newerSubs.size < olderSubs.size) continue

        const maxRollSteps = Math.max(0, Math.floor(newer.level / 4) - Math.floor(older.level / 4))
        let subsetOk = true
        let increasedKeys = 0
        let totalDelta = 0
        for (const [k, oldVal] of olderSubs.entries()) {
          const newVal = newerSubs.get(k)
          if (newVal === undefined || oldVal > newVal + 1) {
            subsetOk = false
            break
          }
          if (newVal > oldVal + 1) {
            increasedKeys++
            totalDelta += newVal - oldVal
          }
        }
        if (!subsetOk) continue
        const addedKeys = newerSubs.size - olderSubs.size
        if (increasedKeys + addedKeys > maxRollSteps) continue

        const score = (newer.level - older.level) * 10000 + totalDelta
        if (score < bestScore) {
          bestScore = score
          bestNewer = newer
        }
      }

      if (bestNewer) {
        const entry = groupedByNewer.get(bestNewer.id)
        if (entry) entry.older.push(older)
        else groupedByNewer.set(bestNewer.id, { newer: bestNewer, older: [older] })
      }
    }

    for (const { newer, older } of groupedByNewer.values()) {
      const sortedOlder = [...older].sort((a, b) => b.level - a.level)
      groups.push({
        id: `upg:${newer.id}`,
        kind: 'upgraded',
        keepId: newer.id,
        dropIds: sortedOlder.map((o) => o.id),
        reasonChs: `疑似同一件圣遗物强化前后（+${sortedOlder[0]!.level} → +${newer.level}）`,
        reasonEn: `Suspected upgraded piece (+${sortedOlder[0]!.level} → +${newer.level})`,
        artifacts: [newer, ...sortedOlder],
      })
    }
  }

  return groups
}

export type PureTalentSlot = 'auto' | 'skill' | 'burst'

export function computeEffectiveRosterTalents(
  charKey: string,
  constellation: number,
  base: { auto: number; skill: number; burst: number },
  gameNames?: {
    characters: Record<string, { talentBoost?: { c3?: PureTalentSlot; c5?: PureTalentSlot } }>
  } | null
): {
  auto: number
  skill: number
  burst: number
  c3Target?: PureTalentSlot
  c5Target?: PureTalentSlot
} {
  const meta = gameNames?.characters[charKey]
  const tb = meta?.talentBoost
  const c3Target = tb?.c3
  const c5Target = tb?.c5
  const out = {
    auto: base.auto,
    skill: base.skill,
    burst: base.burst,
    c3Target,
    c5Target,
  }
  if (constellation >= 3 && c3Target) out[c3Target] += 3
  if (constellation >= 5 && c5Target) out[c5Target] += 3
  return out
}

export interface ResolvedSetPrefs {
  setFilter2: ArtifactSetKey[]
  setFilter4: ArtifactSetKey[]
  allow2pc: boolean
  allow4pc: boolean
  allowRainbow3: boolean
  allowRainbow5: boolean
}

export function resolveArtifactSetPrefs(opts: {
  setFilter2?: readonly ArtifactSetKey[]
  setFilter4?: readonly ArtifactSetKey[]
  allow2pc?: boolean
  allow4pc?: boolean
  allowRainbow3?: boolean
  allowRainbow5?: boolean
  allowRainbow?: boolean
}): ResolvedSetPrefs {
  const setFilter2 = [...(opts.setFilter2 ?? [])]
  const setFilter4 = [...(opts.setFilter4 ?? [])]
  // Four-piece selections exclude unselected shapes; explicit two-piece selections add 2+2 candidates.
  if (setFilter4.length > 0) {
    return { setFilter2, setFilter4, allow4pc: true, allow2pc: setFilter2.length > 0,
      allowRainbow3: false, allowRainbow5: false }
  }
  const hasExplicit =
    opts.allow2pc !== undefined ||
    opts.allow4pc !== undefined ||
    opts.allowRainbow3 !== undefined ||
    opts.allowRainbow5 !== undefined

  if (hasExplicit) {
    const allow4pc = opts.allow4pc ?? true
    const allow2pc = opts.allow2pc ?? true
    return {
      setFilter2,
      setFilter4,
      allow4pc,
      allow2pc,
      allowRainbow3: allow2pc ? (opts.allowRainbow3 ?? false) : false,
      allowRainbow5: opts.allowRainbow5 ?? false,
    }
  }

  // Legacy allowRainbow migration preserving exact prior search scope
  if (opts.allowRainbow === false) {
    return {
      setFilter2,
      setFilter4,
      allow4pc: true,
      allow2pc: false,
      allowRainbow3: false,
      allowRainbow5: false,
    }
  }
  return {
    setFilter2,
    setFilter4,
    allow4pc: true,
    allow2pc: true,
    allowRainbow3: true,
    allowRainbow5: true,
  }
}

/** Explicit skill elements stay fixed; infer-element attacks follow the active infusion. */
export function formulaDisplayElement(formula:{element?:string;group:string;dim:string},activeInfusion?:string):string|undefined {
  if(formula.element)return formula.element
  if(formula.dim==='dmg'&&['normal','charged','plunging'].includes(formula.group))return activeInfusion
  return undefined
}
