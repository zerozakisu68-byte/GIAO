import { ReplacementScopePicker } from './ReplacementScopePicker'
import { CompareSourceBadge, CURRENT_BUILD_SOURCE, type CompareSource } from './CompareSource'
import { PrecisionSelect } from '../../components/common/PrecisionSelect'
import { SlidingSegment } from '../../components/common/SlidingSegment'
import { elementWashStyle } from '../../utils/elementAccent'
import React, { useEffect, useRef, useState } from 'react'
import { ArrowLeftRight, ArrowRight, Coins, TrendingUp, TriangleAlert, X } from 'lucide-react'
import {
  getEffectiveRosterTalents,
  charKeyToLocCharKey,
  getMainStatValue,
  getLocalizedFormulaName,
  investmentScenarioCount,
  isMoonsignCharacter,
  MAX_INVESTMENT_BUDGET,
  maxInvestmentBudget,
  type ReplacementScope,
  validateBudgetReplacements,
  investmentContext,
  isStandardFiveStarWeapon,
  isPullableFiveStar,
  type ConditionalInput,
  type CondCatalogMap,
  type ElementKey,
  type EvaluatedStats,
  type GameNamesBundle,
  type ICharacter,
  type ICachedWeapon,
  type InvestmentMember,
  type InvestmentReplacement,
  type InvestmentRequest,
  type InvestmentResponse,
  type InvestmentRow,
  type TeammateInput,
  type UiLocale,
  type WeaponKey,
} from '@giao/go-bridge'
import { useAppStore } from '../../stores/appStore'
import { useEscapeClose } from '../../utils/useEscapeClose'
import { localizeRuntimeError } from '../../i18n/runtimeMessages'
import { WeaponPickerModal } from '../pickers/WeaponPickerModal'
import { BuffToggleCard } from './BuffToggleCard'
import { InvestmentConditionsSummary } from './InvestmentConditionsSummary'
import { InvestmentGainExplanation } from './InvestmentGainExplanation'
import { explainInvestmentGain, snapshotInvestmentRequest } from '../../utils/investmentExplanation'
import { ConditionalTypeGroups, conditionalTypeGroup } from './ConditionalTypeGroups'
import {
  BudgetReplacementSection,
  createEmptyBudgetReplacementDraft,
  type BudgetReplacementDraft,
} from './BudgetReplacementSection'
import {
  createEmptyReplacementDraft,
  InvestmentReplacementPanel,
  type ReplacementDraft,
} from './InvestmentReplacementPanel'
import { getInvestmentStrings } from '../../i18n/investmentStrings'
import {
  formatStatValue,
  getStatName,
  getWeaponName,
  safeArtifactIcon,
  safeCharIcon,
  safeWeaponIcon,
} from '../../utils/gameDisplay'

interface Props {
  open: boolean
  base: Pick<InvestmentRequest, 'live' | 'optimization'> | null
  gameNames: GameNamesBundle | null
  locale: UiLocale
  characters?: readonly ICharacter[]
  inventory: ICachedWeapon[]
  condCatalog: CondCatalogMap | null
  /** Active simulation target element(s); multi-frame rotations with mixed elements render separate DMG% cells. */
  targetElements?: Array<ElementKey | 'physical'>
  /** Which build's artifacts the investment rows start from (current gear, or a result #N). */
  source?: CompareSource
  onClose: () => void
}

type DmgBucketKey = ElementKey | 'physical'

const DMG_BUCKET_META: Record<
  DmgBucketKey,
  { chs: string; en: string; read: (stats: EvaluatedStats) => number }
> = {
  pyro: { chs: '火元素／全伤', en: 'Pyro / All DMG', read: (s) => s.pyro_dmg_ + (s.all_dmg_ ?? 0) },
  hydro: { chs: '水元素／全伤', en: 'Hydro / All DMG', read: (s) => s.hydro_dmg_ + (s.all_dmg_ ?? 0) },
  electro: { chs: '雷元素／全伤', en: 'Electro / All DMG', read: (s) => s.electro_dmg_ + (s.all_dmg_ ?? 0) },
  cryo: { chs: '冰元素／全伤', en: 'Cryo / All DMG', read: (s) => s.cryo_dmg_ + (s.all_dmg_ ?? 0) },
  anemo: { chs: '风元素／全伤', en: 'Anemo / All DMG', read: (s) => s.anemo_dmg_ + (s.all_dmg_ ?? 0) },
  geo: { chs: '岩元素／全伤', en: 'Geo / All DMG', read: (s) => s.geo_dmg_ + (s.all_dmg_ ?? 0) },
  dendro: { chs: '草元素／全伤', en: 'Dendro / All DMG', read: (s) => s.dendro_dmg_ + (s.all_dmg_ ?? 0) },
  physical: { chs: '物理／全伤', en: 'Physical / All DMG', read: (s) => s.physical_dmg_ + (s.all_dmg_ ?? 0) },
}

function isDmgBucketKey(v: unknown): v is DmgBucketKey {
  return typeof v === 'string' && v in DMG_BUCKET_META
}

function deltaToneClass(pct: number | null): string {
  if (pct === null || Math.abs(pct) < 0.05) return 'text-giao-text-secondary'
  return pct > 0 ? 'text-giao-positive' : 'text-giao-negative'
}

const displayOrderCache = new WeakMap<readonly InvestmentRow[], InvestmentRow[]>()
const NO_ROWS: InvestmentRow[] = []

/** Rows best-first (ties by id); sorted once per response, since a run can hold 200k rows. */
function displayOrder(rows: readonly InvestmentRow[] | undefined): InvestmentRow[] {
  if (!rows) return NO_ROWS
  let sorted = displayOrderCache.get(rows)
  if (!sorted) {
    sorted = [...rows].sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity) || a.cost - b.cost || a.id.localeCompare(b.id))
    displayOrderCache.set(rows, sorted)
  }
  return sorted
}

export function InvestmentModal({
  open,
  base,
  gameNames,
  locale,
  characters = [],
  inventory,
  condCatalog,
  targetElements,
  source = CURRENT_BUILD_SOURCE,
  onClose,
}: Props) {
  const appVersion = useAppStore((s) => s.appInfo?.appVersion)
  const [pickerIndex, setPickerIndex] = useState<number | null>(null)
  const [mode, setMode] = useState<'quick' | 'budget' | 'replace'>('quick')
  const [members, setMembers] = useState<InvestmentMember[]>([])
  const [replacementDrafts, setReplacementDrafts] = useState<ReplacementDraft[]>(() => [createEmptyReplacementDraft(1)])
  const [activeReplacementId, setActiveReplacementId] = useState<string>('')
  const [replacementScope, setReplacementScope] = useState<ReplacementScope>('none')
  const [replacementSlots, setReplacementSlots] = useState<(1 | 2 | 3)[]>([])
  const budgetReplaceEnabled = replacementScope !== 'none'
  const autoTeamSelection = true
  const [compareRefinements, setCompareRefinements] = useState(false)
  const [maxWeaponRefinement, setMaxWeaponRefinement] = useState(2)
  const countCache = useRef<{ key: string; names: GameNamesBundle | null; count: number; teams: number; error: string; maxBudget?: number }>()
  const [budgetReplaceSlot, setBudgetReplaceSlot] = useState<1 | 2 | 3>(1)
  const budgetReplacementDrafts = replacementDrafts
  const activeBudgetRepId = activeReplacementId
  const setActiveBudgetRepId = setActiveReplacementId
  const setBudgetReplacementDrafts = (next: React.SetStateAction<BudgetReplacementDraft[]>) => setReplacementDrafts(previous => {
    const updated = typeof next === 'function' ? next(previous) : next
    return updated.map(d => ({ ...d, slotIndex: d.replacement?.slotIndex ?? previous.find(p => p.id === d.id)?.slotIndex ?? 1 }))
  })
  const [budgetRouteFilter, setBudgetRouteFilter] = useState<'all' | 'orig' | number>('all')
  const [reoptimize, setReoptimize] = useState(false)
  const [budget, setBudget] = useState(4)
  // All comparison modes share constellation draft in memory only.
  const [conditions, setConditions] = useState<InvestmentRequest['live']['conditionals']>([])
  const [response, setResponse] = useState<InvestmentResponse | null>(null)
  const [resultRequest, setResultRequest] = useState<InvestmentRequest | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [detail, setDetail] = useState<string | null>(null)
  const running = useRef(false)
  const generation = useRef(0)
  const resultAnchorRef = useRef<HTMLDivElement>(null)
  const context = JSON.stringify(base)

  useEffect(() => {
    generation.current++
    if (running.current) void window.giao.cancelInvestmentComparison()
    running.current = false
    setPickerIndex(null)
    setBusy(false)
    setResponse(null)
    setResultRequest(null)
    setError('')
    setDetail(null)
    const initialDraft = createEmptyReplacementDraft(1)
    setReplacementDrafts([initialDraft])
    setActiveReplacementId(initialDraft.id)
    setReplacementScope('none')
    setReplacementSlots([])
    setBudgetReplaceSlot(1)
    setBudgetRouteFilter('all')
    if (open && base) {
      setMembers(
        [base.live.character, ...(base.live.teammates ?? []).map((t) => t.character)].map((c) => ({
          enabled: true,
          maxConstellation: 6,
          selectedConstellations: [1, 2, 3, 4, 5, 6].filter(n => n > c.constellation),
        }))
      )
      setConditions(base.live.conditionals ?? [])
    }
  }, [open, context])

  useEffect(
    () => () => {
      generation.current++
      if (running.current) void window.giao.cancelInvestmentComparison()
    },
    []
  )

  useEffect(() => {
    if (!open) return
    return window.giao.onInvestmentProgress((r) => {
      if (running.current) setResponse(r)
    })
  }, [open])

  const close = () => {
    generation.current++
    if (running.current) void window.giao.cancelInvestmentComparison()
    running.current = false
    setBusy(false)
    onClose()
  }

  useEscapeClose(Boolean(open && base), close)

  if (!open || !base) return null

  const t = getInvestmentStrings(locale)
  const team = [{ character: base.live.character, weapon: base.live.weapon }, ...(base.live.teammates ?? [])]
  const chars = team.map((m) => m.character)
  const cn = (i: number) => gameNames?.characters[chars[i]!.key]?.[locale] ?? chars[i]!.key
  const definitions = (sheet: string) => Object.values(condCatalog?.[sheet] ?? {})
  const wn = (key: string) => getWeaponName(gameNames, key, locale)

  const resolvedMode: InvestmentRequest['mode'] =
    mode === 'budget'
      ? 'budget'
      : mode === 'replace'
        ? reoptimize
          ? 'replace_opt'
          : 'replace'
        : reoptimize
          ? 'constellations'
          : 'quick'

  const prepareCandidate = (rep: InvestmentReplacement): InvestmentReplacement => {
    const slot = replacementScope === 'one' ? replacementSlots[0] ?? (team.length === 2 ? 1 : undefined) : undefined
    if (!slot) return rep
    const keys = chars.map((c, i) => i === slot ? rep.teammate.character.key : c.key)
    if (keys.filter(isMoonsignCharacter).length >= 2 && !isMoonsignCharacter(rep.teammate.character.key)) return rep
    return { ...rep, conditionals: rep.conditionals.filter(c => !(c.sheet === 'moonsign' && c.name === 'moonsignAfterSkillBurst')) }
  }
  const validReplacements = (replacementScope === 'none' ? [] : replacementDrafts).map(d => d.replacement).filter((r): r is InvestmentReplacement => r !== null).map(prepareCandidate)
  const validBudgetReplacements = budgetReplaceEnabled ? validReplacements : []

  const effectiveReplacementScope: ReplacementScope =
    (mode === 'replace' || mode === 'budget') && replacementScope === 'all' ? 'auto' : replacementScope

  const request: InvestmentRequest = {
    ...base,
    live: { ...base.live, conditionals: conditions },
    ...((mode === 'replace' || mode === 'budget') ? { replacementScope: effectiveReplacementScope, replacementSlots } : {}),
    mode: resolvedMode,
    members: resolvedMode === 'constellations'
      ? members.map((m, i) => ({ ...m, selectedConstellations: [1, 2, 3, 4, 5, 6].filter(n => n > chars[i]!.constellation) }))
      : members,
    budget,
    ...(mode === 'budget' ? {
      standardWeaponsFree: true,
      autoTeamSelection: budgetReplaceEnabled,
      compareRefinements, maxWeaponRefinement,
      baseWeaponOwnedIds: team.map(m => {
        const copies = inventory.filter(w => w.key === m.weapon.key && w.location === charKeyToLocCharKey(m.character.key) && w.level === m.weapon.level && w.refinement === m.weapon.refinement)
        return copies.length === 1 ? copies[0]!.id : null
      }),
    } : {}),
    ...(mode === 'replace' && validReplacements.length === 1
      ? { replacement: validReplacements[0] }
      : mode === 'replace' && validReplacements.length > 1
        ? { replacements: validReplacements }
        : {}),
    ...(mode === 'budget' && validBudgetReplacements.length > 0
      ? { budgetReplacements: validBudgetReplacements }
      : {}),
  }
  const countKey = JSON.stringify({ ...request, optimization: undefined, live: { ...request.live, artifacts: undefined, teammates: request.live.teammates?.map(t => ({ ...t, artifacts: undefined })) } })
  if (countCache.current?.key !== countKey || countCache.current?.names !== gameNames) {
    let maxBudget: number | undefined
    try {
      if (mode === 'budget') validateBudgetReplacements(request, gameNames ?? undefined)
      if (mode === 'budget') for (const rep of validBudgetReplacements) {
        if (!rep.baseWeaponOwnedId) continue
        const copy = inventory.find(w => w.id === rep.baseWeaponOwnedId)
        const weapon = rep.teammate.weapon
        if (!copy || copy.key !== weapon.key || copy.level !== weapon.level || copy.refinement !== weapon.refinement) throw new Error(t.inventoryCopyMismatchError)
      }
      // Independent of the budget itself, and still shown when the chosen budget has too many plans.
      if (mode === 'budget') maxBudget = maxInvestmentBudget(request, gameNames ?? undefined)
      const { count, teams } = investmentScenarioCount(request, gameNames ?? undefined)
      countCache.current = { key: countKey, names: gameNames, count, teams, error: '', maxBudget }
    }
    catch (error) { countCache.current = { key: countKey, names: gameNames, count: 0, teams: 0, error: error instanceof Error ? error.message : String(error), maxBudget } }
  }
  const count = countCache.current!.count
  const countError = countCache.current!.error
  const maxBudget = countCache.current!.maxBudget

  const formatTeammateSet = (mate?: Partial<TeammateInput>): string => {
    if (!mate) return ''
    if (mate.set4) return `4×${gameNames?.artifactSets[mate.set4]?.[locale] ?? mate.set4}`
    const arts = mate.artifacts ?? []
    if (arts.length === 0) return ''
    const counts = new Map<string, number>()
    for (const a of arts) counts.set(a.setKey, (counts.get(a.setKey) ?? 0) + 1)
    const active = Array.from(counts.entries())
      .filter(([, n]) => n >= 2)
      .sort((a, b) => b[1] - a[1])
      .map(([k, n]) => `${n >= 4 ? 4 : 2}×${gameNames?.artifactSets[k]?.[locale] ?? k}`)
    return active.length > 0 ? active.join(' + ') : t.rainbowPieces(arts.length)
  }

  const formatOverridesShort = (ov?: TeammateInput['statOverrides']): string => {
    if (!ov) return ''
    const parts: string[] = []
    if (ov.hp !== undefined) parts.push(`${t.statShort.hp} ${Math.round(ov.hp)}`)
    if (ov.atk !== undefined) parts.push(`${t.statShort.atk} ${Math.round(ov.atk)}`)
    if (ov.def !== undefined) parts.push(`${t.statShort.def} ${Math.round(ov.def)}`)
    if (ov.eleMas !== undefined) parts.push(`${t.statShort.eleMas} ${Math.round(ov.eleMas)}`)
    if (ov.enerRech_ !== undefined) parts.push(`${t.statShort.enerRech_} ${ov.enerRech_}%`)
    if (ov.baseAtk !== undefined) parts.push(`${t.statShort.baseAtk} ${Math.round(ov.baseAtk)}`)
    return parts.join(' · ')
  }

  const formatMateShortRef = (mate?: { character: { key: string; constellation: number }; weapon: { refinement: number } }): string => {
    if (!mate) return t.originalTeamShort
    const name = gameNames?.characters[mate.character.key]?.[locale] ?? mate.character.key
    return `${name} C${mate.character.constellation} R${mate.weapon.refinement}`
  }

  const change = (i: number, patch: Partial<InvestmentMember>) => {
    setMembers((ms) => ms.map((m, n) => (n === i ? { ...m, ...patch } : m)))
    setResponse(null)
    setDetail(null)
  }

  const choose = (i: number, key: WeaponKey | '', selectedConditions?: ConditionalInput[]) => {
    change(i, {
      candidate: key
        ? {
            weapon: { key, level: 90, ascension: 6, refinement: 1, location: '', lock: false },
            cost: 1,
            conditionals:
              selectedConditions?.map((c) => ({ ...c, src: String(i) as '0' | '1' | '2' | '3' })) ??
              (key === team[i]!.weapon.key
                ? (conditions ?? []).filter((c) => c.src === String(i) && c.sheet === key)
                : []),
          }
        : undefined,
    })
  }

  const run = async () => {
    const submitted = snapshotInvestmentRequest(request)
    const seq = ++generation.current
    running.current = true
    setBusy(true)
    setResponse(null)
    setResultRequest(submitted)
    setError('')
    setDetail(null)
    try {
      const r = await window.giao.compareInvestments(submitted)
      if (generation.current === seq) {
        setResponse(r)
        setTimeout(() => {
          resultAnchorRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' })
        }, 40)
      }
    } catch (e) {
      if (generation.current === seq) setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (generation.current === seq) {
        running.current = false
        setBusy(false)
      }
    }
  }

  const calcDeltaPct = (value: number | null, refValue = response?.baseline?.value): number | null => {
    if (value === null || !refValue) return null
    return (value / refValue - 1) * 100
  }

  const formatDeltaPct = (pct: number | null): string => {
    if (pct === null) return '—'
    if (Math.abs(pct) < 0.05) return '0.0%'
    return `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`
  }

  const percent = (value: number | null) => formatDeltaPct(calcDeltaPct(value))

  const budgetRepFor = (row: InvestmentRow): InvestmentReplacement | undefined =>
    row.replacedSlot !== undefined && row.replacementIndex !== undefined
      ? validBudgetReplacements[row.replacementIndex]
      : undefined

  const budgetTeams = new Map<string, ReturnType<typeof investmentContext>>()
  const budgetTeamFor = (row: InvestmentRow) => {
    let live = budgetTeams.get(row.id)
    if (!live) { live = investmentContext(request, row); budgetTeams.set(row.id, live) }
    return [{ character: live.character, weapon: live.weapon }, ...(live.teammates ?? [])]
  }

  const label = (row: InvestmentRow) => {
    if ((mode === 'budget' || mode === 'replace') && row.teamSelections !== undefined) {
      return budgetTeamFor(row).flatMap((m, i) => {
        const name = gameNames?.characters[m.character.key]?.[locale] ?? m.character.key
        const incoming = row.teamSelections!.find(s => s.slotIndex === i)
        const parts: string[] = []
        if (incoming) parts.push(t.swapForTag(name, m.character.constellation, cn(i)))
        else if (m.character.constellation !== chars[i]!.constellation) parts.push(`${name} C${chars[i]!.constellation}→C${m.character.constellation}`)
        const rep = incoming ? (mode === 'budget' ? validBudgetReplacements : validReplacements)[incoming.replacementIndex] : undefined
        const original = rep?.teammate.weapon ?? team[i]!.weapon
        if (row.weapons[i]) parts.push(`${name}${t.colon}${wn(m.weapon.key)} R${m.weapon.refinement}`)
        else if (m.weapon.refinement !== original.refinement) parts.push(`${name}${t.colon}${wn(m.weapon.key)} R${original.refinement}→R${m.weapon.refinement}`)
        return parts
      }).join(t.separator) || t.keepCurrentConstellationsAndWeapons
    }
    const rep = mode === 'budget' ? budgetRepFor(row) : undefined
    return row.constellations
      .flatMap((n, i) => {
        const parts: string[] = []
        if (rep && i === rep.slotIndex) {
          const repName = gameNames?.characters[rep.teammate.character.key]?.[locale] ?? rep.teammate.character.key
          const origName = cn(i)
          const costNote = rep.owned
            ? n === rep.teammate.character.constellation
              ? t.ownedZeroCost
              : t.ownedUpgradeCon(rep.teammate.character.constellation, n)
            : t.newPullCost(n + 1)
          parts.push(t.swapBudgetTag(repName, n, origName, costNote))
          if (row.weapons[i] && rep.candidate) {
            parts.push(`${repName}${t.colon}${wn(rep.candidate.weapon.key)}`)
          }
          return parts
        }
        if (n !== chars[i]!.constellation) parts.push(`${cn(i)} C${chars[i]!.constellation}→C${n}`)
        if (row.weapons[i] && members[i]?.candidate) parts.push(`${cn(i)}${t.colon}${wn(members[i]!.candidate!.weapon.key)}`)
        return parts
      })
      .join(t.separator)
  }

  const input = 'h-8 bg-giao-input border border-giao-hairline-strong hover:border-giao-text-muted/40 focus:border-giao-primary outline-none rounded-lg px-2 text-xs text-giao-text transition-colors'
  const button = 'px-3 h-8 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-xs font-medium text-giao-text-secondary hover:text-giao-text cursor-pointer disabled:opacity-40 transition-colors'
  const baseline = response?.baseline
  const orderedRows = displayOrder(response?.rows)
  const completedCount = response ? response.completed ?? response.rows.length + (response.baseline ? 1 : 0) : 0
  const progressPct = response?.total ? Math.min(100, Math.round((completedCount / response.total) * 100)) : 0

  const resolvedDmgBuckets: DmgBucketKey[] = (() => {
    if (targetElements !== undefined) {
      return Array.from(new Set(targetElements.filter(isDmgBucketKey)))
    }
    const inferred = new Set<DmgBucketKey>()
    if (base.live.frames && base.live.frames.length > 0) {
      for (const f of base.live.frames) {
        const ele = (f.tag as Record<string, unknown> | undefined)?.ele
        if (isDmgBucketKey(ele)) inferred.add(ele)
      }
    } else {
      const ele = (base.live.targetTag as Record<string, unknown> | undefined)?.ele
      if (isDmgBucketKey(ele)) inferred.add(ele)
    }
    if (inferred.size > 0) return Array.from(inferred)
    const charEle = gameNames?.characters[chars[0]!.key]?.element
    return isDmgBucketKey(charEle) ? [charEle] : []
  })()

  const renderStatsDeltaStrip = (baseStats?: EvaluatedStats, nextStats?: EvaluatedStats, title?: string) => {
    if (!baseStats || !nextStats) return null
    const baseCr = (baseStats.uncappedCritRate_ ?? baseStats.critRate_) * 100
    const nextCr = (nextStats.uncappedCritRate_ ?? nextStats.critRate_) * 100
    const dmgCells =
      resolvedDmgBuckets.length > 0
        ? resolvedDmgBuckets.map((ele) => {
            const meta = DMG_BUCKET_META[ele]
            const baseVal = meta.read(baseStats) * 100
            const nextVal = meta.read(nextStats) * 100
            return {
              label: meta[locale],
              nextText: `${nextVal.toFixed(1)}%`,
              delta: nextVal - baseVal,
              deltaText: `${nextVal >= baseVal ? '+' : ''}${(nextVal - baseVal).toFixed(1)}%`,
              threshold: 0.05,
              isKeyMultiplier: true,
            }
          })
        : [
            {
              label: t.stripStats.allDmg,
              nextText: `${((nextStats.all_dmg_ ?? 0) * 100).toFixed(1)}%`,
              delta: ((nextStats.all_dmg_ ?? 0) - (baseStats.all_dmg_ ?? 0)) * 100,
              deltaText: `${(nextStats.all_dmg_ ?? 0) >= (baseStats.all_dmg_ ?? 0) ? '+' : ''}${(((nextStats.all_dmg_ ?? 0) - (baseStats.all_dmg_ ?? 0)) * 100).toFixed(1)}%`,
              threshold: 0.05,
              isKeyMultiplier: true,
            },
          ]
    const cells: Array<{
      label: string
      nextText: string
      delta: number
      deltaText: string
      threshold: number
      isKeyMultiplier?: boolean
    }> = [
      {
        label: t.stripStats.hp,
        nextText: Math.round(nextStats.hp).toLocaleString(),
        delta: nextStats.hp - baseStats.hp,
        deltaText: `${nextStats.hp >= baseStats.hp ? '+' : ''}${Math.round(nextStats.hp - baseStats.hp).toLocaleString()}`,
        threshold: 1,
      },
      {
        label: t.stripStats.atk,
        nextText: Math.round(nextStats.atk).toLocaleString(),
        delta: nextStats.atk - baseStats.atk,
        deltaText: `${nextStats.atk >= baseStats.atk ? '+' : ''}${Math.round(nextStats.atk - baseStats.atk).toLocaleString()}`,
        threshold: 1,
      },
      {
        label: t.stripStats.def,
        nextText: Math.round(nextStats.def).toLocaleString(),
        delta: nextStats.def - baseStats.def,
        deltaText: `${nextStats.def >= baseStats.def ? '+' : ''}${Math.round(nextStats.def - baseStats.def).toLocaleString()}`,
        threshold: 1,
      },
      {
        label: t.stripStats.eleMas,
        nextText: Math.round(nextStats.eleMas).toLocaleString(),
        delta: nextStats.eleMas - baseStats.eleMas,
        deltaText: `${nextStats.eleMas >= baseStats.eleMas ? '+' : ''}${Math.round(nextStats.eleMas - baseStats.eleMas).toLocaleString()}`,
        threshold: 0.5,
      },
      {
        label: t.stripStats.enerRech_,
        nextText: `${(nextStats.enerRech_ * 100).toFixed(1)}%`,
        delta: (nextStats.enerRech_ - baseStats.enerRech_) * 100,
        deltaText: `${nextStats.enerRech_ >= baseStats.enerRech_ ? '+' : ''}${((nextStats.enerRech_ - baseStats.enerRech_) * 100).toFixed(1)}%`,
        threshold: 0.05,
      },
      {
        label: t.stripStats.critRate_,
        nextText: `${nextCr.toFixed(1)}%`,
        delta: nextCr - baseCr,
        deltaText: `${nextCr >= baseCr ? '+' : ''}${(nextCr - baseCr).toFixed(1)}%`,
        threshold: 0.05,
        isKeyMultiplier: true,
      },
      {
        label: t.stripStats.critDMG_,
        nextText: `${(nextStats.critDMG_ * 100).toFixed(1)}%`,
        delta: (nextStats.critDMG_ - baseStats.critDMG_) * 100,
        deltaText: `${nextStats.critDMG_ >= baseStats.critDMG_ ? '+' : ''}${((nextStats.critDMG_ - baseStats.critDMG_) * 100).toFixed(1)}%`,
        threshold: 0.05,
        isKeyMultiplier: true,
      },
      ...dmgCells,
    ]

    return (
      <div aria-label={t.statsDeltaAria} className="investment-stat-strip [&_.font-sans]:text-xs [&_.text-xs]:text-[13px] py-3 border-y border-giao-hairline space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-giao-text-secondary">{title ?? t.statsDeltaDefaultTitle(cn(0))}</span>
          <span className="text-xs text-giao-text-muted">{t.statsDeltaLegend}</span>
        </div>
        <div className={`grid gap-px bg-giao-hairline border border-giao-hairline rounded-xl overflow-hidden giao-num tabular-nums ${cells.length > 8 ? 'grid-cols-3 sm:grid-cols-5 lg:grid-cols-9' : 'grid-cols-4 md:grid-cols-8'}`}>
          {cells.map((c) => {
            const changed = Math.abs(c.delta) >= c.threshold
            const tone = !changed ? 'text-giao-text-muted' : c.delta > 0 ? 'text-giao-positive' : 'text-giao-negative'
            return (
              <div key={c.label} className="bg-giao-panel/90 px-2.5 py-2 min-w-0">
                <div className="text-xs font-sans text-giao-text-muted truncate">{c.label}</div>
                <div className={`text-xs font-medium mt-0.5 ${c.isKeyMultiplier ? 'text-giao-silver' : 'text-giao-text'}`}>{c.nextText}</div>
                <div className={`text-xs font-medium ${tone}`}>{changed ? c.deltaText : '—'}</div>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  const renderArtifactCards = (build: InvestmentRow['build'], heading?: string) => {
    if (!build) return null
    const setSummary =
      Object.entries(build.setCounts)
        .filter(([, n]) => (n ?? 0) >= 2)
        .map(([k, n]) => `${n}×${gameNames?.artifactSets[k]?.[locale] ?? k}`)
        .join(' / ') || t.rainbow
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          {heading && <strong className="font-medium text-giao-accent">{heading}</strong>}
          <span className="px-2 py-0.5 rounded-md bg-giao-panel border border-giao-hairline text-giao-text-secondary font-medium">
            {setSummary}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-px bg-giao-hairline border border-giao-hairline rounded-xl overflow-hidden">
          {Object.values(build.artifactIds).map((id) => {
            const art = base.optimization.allArtifacts.find((a) => a.id === id)
            if (!art) {
              return (
                <div key={id} className="bg-giao-card p-3 text-xs text-giao-text-secondary font-mono">
                  {id}
                </div>
              )
            }
            return (
              <div key={id} className="bg-giao-card p-3 text-xs space-y-2 min-w-0">
                <div className="flex items-center gap-2">
                  <div className="relative shrink-0">
                    <img
                      src={safeArtifactIcon(art.setKey, art.slotKey)}
                      alt={art.setKey}
                      className="w-9 h-9 rounded-lg bg-giao-input border border-giao-hairline object-contain p-0.5"
                    />
                    <span className="absolute -bottom-1 -right-1 px-1 rounded bg-giao-panel border border-giao-hairline-strong text-xs leading-tight giao-num tabular-nums text-giao-silver">
                      +{art.level}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-giao-text text-xs">
                      {gameNames?.artifactSets[art.setKey]?.[locale] ?? art.setKey}
                    </div>

                  </div>
                </div>
                    <div className="text-xs text-giao-primary font-medium flex items-baseline justify-between gap-1 mt-0.5">
                      <span className="truncate">{t.slotShort[art.slotKey] ?? art.slotKey} · {getStatName(gameNames, art.mainStatKey, locale)}</span>
                      <span className="giao-num tabular-nums shrink-0">
                        {formatStatValue(art.mainStatKey, getMainStatValue(art.mainStatKey, art.rarity, art.level), true)}
                      </span>
                    </div>
                <div className="space-y-0.5 text-xs text-giao-text-secondary pt-1.5 border-t border-giao-hairline">
                  {art.substats
                    .filter((s) => s.key)
                    .map((s, idx) => (
                      <div key={idx} className="flex justify-between gap-1.5">
                        <span className="truncate text-giao-text-muted">{getStatName(gameNames, s.key, locale)}</span>
                        <span className="giao-num tabular-nums text-giao-text shrink-0">+{formatStatValue(s.key, s.value)}</span>
                      </div>
                    ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div
      data-testid="investment-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) close()
      }}
      className="giao-modal-backdrop fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={t.modalTitle}
        className="investment-workbench [&_table]:text-[13px] [&_table]:leading-[1.65] [&_th]:text-xs [&_th]:font-medium [&_th]:py-3 [&_td]:py-3.5 giao-modal-panel w-full max-w-6xl max-h-full flex flex-col overflow-hidden bg-giao-canvas border border-giao-hairline-strong rounded-2xl shadow-2xl text-giao-text"
      >
        {/* Sticky Header */}
        <header
          style={elementWashStyle(gameNames?.characters[chars[0]!.key]?.element)}
          className="studio-element-wash shrink-0 px-6 pt-5 pb-4 max-[1200px]:px-4 [&_p]:text-[13px] border-b border-giao-hairline bg-giao-panel space-y-3"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={safeCharIcon(chars[0]!.key)}
                alt={cn(0)}
                className="w-10 h-10 rounded-xl object-cover border border-giao-hairline-strong bg-giao-input shrink-0"
              />
              <div className="min-w-0">
                <h2 className="text-base font-medium text-giao-text flex items-center gap-2 min-w-0">
                  <span className="truncate">
                    {t.modalTitle}{appVersion ? <span className="text-giao-text-muted giao-num text-xs ml-1.5">v{appVersion}</span> : ''}
                  </span>
                  <CompareSourceBadge source={source} locale={locale} />
                </h2>
                <p className="text-xs text-giao-text-muted mt-0.5 truncate">
                  {t.modalSubtitle(cn(0))}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={close}
              className="px-2.5 h-8 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-xs text-giao-text-secondary hover:text-giao-text flex items-center gap-1 giao-press transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
              <span>{t.close}</span>
            </button>
          </div>

          {/* Segmented Tab Bar (Silver chrome active pill so footer CTA stays single primary) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
          <nav aria-label={t.modeNavAria}>
            <SlidingSegment
              role="group"
              ariaLabel={t.modeNavAria}
              tone="chrome"
              itemClassName="px-4 h-9 text-[13px]"
              value={mode}
              onChange={(key) => {
                if (busy) return
                if (key === 'replace' && (replacementScope === 'none' || replacementScope === 'auto')) setReplacementScope('one')
                setMode(key)
                setResponse(null)
                setDetail(null)
                setError('')
              }}
              items={[
                {
                  id: 'quick',
                  disabled: busy,
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <TrendingUp className="w-3.5 h-3.5" />
                      <span>{t.tabs.quick}</span>
                    </span>
                  ),
                },
                {
                  id: 'budget',
                  disabled: busy,
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <Coins className="w-3.5 h-3.5" />
                      <span>{t.tabs.budget}</span>
                    </span>
                  ),
                },
                {
                  id: 'replace',
                  disabled: busy,
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      <span>{t.tabs.replace}</span>
                    </span>
                  ),
                },
              ]}
            />
          </nav>
            <details className="investment-help text-[13px] text-giao-text-muted">
              <summary className="cursor-pointer hover:text-giao-text">{t.helpSummary}</summary>
              <div className="mt-3 space-y-2 leading-relaxed max-w-[85ch]">
          <div className="px-3.5 py-2.5 rounded-xl bg-giao-panel border border-giao-hairline space-y-1 text-xs text-giao-text-secondary leading-relaxed">
            <p className="max-w-[76ch]">
              {mode === 'replace'
                ? !reoptimize
                  ? t.helpReplaceDirect
                  : t.helpReplaceReopt
                : mode !== 'budget' && !reoptimize
                  ? t.helpQuickDirect
                  : t.helpReoptShared}
            </p>
            {(mode === 'budget' || reoptimize) && (
              <p className="text-giao-accent max-w-[76ch]">
                {t.helpFilterTip}
              </p>
            )}
          </div>

                {mode === 'budget' && <p className="max-w-[76ch]">{t.helpBudgetRules}</p>}
              </div>
            </details>
          </div>
        </header>

        {/* Scrollable Body */}
        <div className="investment-body max-[1200px]:px-4 flex-1 overflow-y-auto px-6 py-3 space-y-3">
          <details className="investment-settings [&>summary]:mb-3 [&>summary]:list-none [&>summary]:after:content-['+'] open:[&>summary]:after:content-['−'] [&_fieldset]:pt-1 [&_label]:text-[13px] [&_select]:text-[13px] [&_input]:text-[13px] [&_button]:text-[13px] [&_input[type=checkbox]]:size-[15px] [&_input[type=checkbox]]:accent-giao-primary" open={!response || busy}>
            <summary className="cursor-pointer flex items-center justify-between gap-3 py-2 text-sm font-medium text-giao-text">
              <span>{t.settingsSummary}</span><span className="ml-auto text-xs font-normal text-giao-text-muted">{response && !busy ? t.settingsCompleteHint : ''}</span>
            </summary>
          <fieldset disabled={busy} className="space-y-4 disabled:opacity-60">
            {mode === 'budget' && (
              <div className="investment-budget-controls">
                <div className="flex flex-wrap gap-3 items-center justify-between">
                  <div className="flex flex-wrap gap-3 items-center">
                    <label className="text-xs sm:text-sm font-medium flex items-center gap-2 text-giao-text">
                      <span>{t.budgetLabel}</span>
                      <input
                        aria-label={t.budgetAria}
                        className={`${input} investment-budget-input w-16 text-center giao-num font-semibold tabular-nums text-giao-primary`}
                        type="number"
                        min={0}
                        max={MAX_INVESTMENT_BUDGET}
                        value={budget}
                        onChange={(e) => {
                          setBudget(Math.max(0, Math.min(MAX_INVESTMENT_BUDGET, Math.floor(Number(e.target.value) || 0))))
                          setResponse(null)
                        }}
                      />
                      <span>{t.budgetUnit}</span>
                    </label>
                    {maxBudget !== undefined && (
                      <span className="text-xs giao-num tabular-nums text-giao-text-muted">
                        {maxBudget > MAX_INVESTMENT_BUDGET
                          ? t.budgetBeyondCapHint(MAX_INVESTMENT_BUDGET)
                          : budget === maxBudget && maxBudget > 0 && count > 0 ? t.budgetAtMaxHint(count) : t.maxBudgetHint(maxBudget)}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-giao-text-secondary">
                  <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" aria-label={t.compareRefinements} checked={compareRefinements} onChange={e => { setCompareRefinements(e.target.checked); setResponse(null); setDetail(null) }} />{t.compareRefinements}</label>
                  {compareRefinements && <label className="flex items-center gap-2">{t.maxRefinementLabel}<PrecisionSelect variant="well" aria-label={t.maxRefinementAria} value={maxWeaponRefinement} onChange={e => { setMaxWeaponRefinement(Number(e.target.value)); setResponse(null); setDetail(null) }}>{[2,3,4,5].map(r => <option key={r} value={r}>R{r}</option>)}</PrecisionSelect></label>}
                  <span className="text-giao-text-muted">{t.standardWeaponsHint}</span>
                </div>
              </div>
            )}

            {(mode === 'replace' || mode === 'budget') && <ReplacementScopePicker allowNone={mode === 'budget'} mixOriginalInAll maxCandidates={mode === 'budget' ? 3 : 4} scope={replacementScope} slots={replacementSlots} teammates={base.live.teammates ?? []} locale={locale} gameNames={gameNames}
              onScopeChange={scope => { setReplacementScope(scope); setReplacementSlots([]); setResponse(null); setDetail(null); setError(''); setBudgetRouteFilter('all') }}
              onSlotsChange={slots => {
                setReplacementSlots(slots); setResponse(null); setDetail(null); setError(''); setBudgetRouteFilter('all')
                if (slots.length === 1) { setBudgetReplaceSlot(slots[0]!); setReplacementDrafts(prev => prev.map(d => ({ ...d, slotIndex: slots[0]!, replacement: d.replacement ? { ...d.replacement, slotIndex: slots[0]! } : null }))) }
              }} />}
            {mode === 'replace' && replacementScope !== 'none' && (
              <InvestmentReplacementPanel
                locale={locale}
                gameNames={gameNames}
                condCatalog={condCatalog}
                characters={characters}
                weapons={inventory}
                allArtifacts={base.optimization.allArtifacts}
                mainCharacter={base.live.character}
                teammates={base.live.teammates ?? []}
                baseTeamConditionals={(base.live.conditionals ?? []).filter((c) => c.src === 'all')}
                reoptimize={reoptimize}
                managedScope
                showTargetPreview={replacementScope === 'one' && replacementSlots.length === 1}
                drafts={replacementDrafts}
                activeDraftId={activeReplacementId}
                onSelectDraft={setActiveReplacementId}
                onChangeDrafts={(next) => {
                  setReplacementDrafts(next)
                  setResponse(null)
                  setDetail(null)
                  setError('')
                }}
                disabled={busy}
              />
            )}

            {mode === 'budget' && budgetReplaceEnabled && (
              <BudgetReplacementSection
                locale={locale}
                gameNames={gameNames}
                condCatalog={condCatalog}
                characters={characters}
                weapons={inventory}
                allArtifacts={base.optimization.allArtifacts}
                mainCharacter={base.live.character}
                teammates={base.live.teammates ?? []}
                baseTeamConditionals={(base.live.conditionals ?? []).filter((c) => c.src === 'all')}
                autoTeamSelection
                scopedPool
                targetSlot={budgetReplaceSlot}
                onChangeTargetSlot={(slot) => {
                  setBudgetReplaceSlot(slot)
                  setResponse(null)
                  setDetail(null)
                  setError('')
                  setBudgetRouteFilter('all')
                }}
                drafts={budgetReplacementDrafts}
                activeDraftId={activeBudgetRepId}
                onSelectDraft={setActiveBudgetRepId}
                onChangeDrafts={(next) => {
                  setBudgetReplacementDrafts(next)
                  setResponse(null)
                  setDetail(null)
                  setError('')
                }}
                disabled={busy}
              />
            )}

            {(mode === 'budget' || (mode === 'quick' && reoptimize)) && (
              <><div className="investment-member-settings grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
                {team.map((member, i) => {
                  const config = members[i]
                  if (!config) return null
                  const candidate = config.candidate
                  const isRawFiveStar = gameNames?.characters[member.character.key]?.rarity === 5
                  const isPullableFive = isPullableFiveStar(member.character.key, gameNames ?? undefined)
                  const isBudgetReplaceTarget = mode === 'budget' && budgetReplaceEnabled && i > 0 && (!(replacementScope === 'one' || replacementScope === 'two') || !replacementSlots.length || replacementSlots.includes(i as 1 | 2 | 3))
                  return (
                    <div
                      key={member.character.key}
                      className={`border rounded-xl p-3.5 space-y-3 ${
                        isBudgetReplaceTarget
                          ? 'border-giao-primary/45 bg-giao-primary/8'
                          : 'border-giao-hairline bg-giao-card amg-surface'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={safeCharIcon(member.character.key)}
                            alt={cn(i)}
                            className="w-8 h-8 rounded-full object-cover border border-giao-hairline-strong bg-giao-input shrink-0"
                          />
                          <div className="min-w-0">
                            <strong className="text-sm font-medium text-giao-text block truncate">
                              {cn(i)} · C{member.character.constellation}
                              {i === 0 ? t.mainRoleTag : ''}
                            </strong>
                            <span className="text-xs text-giao-text-muted flex items-center gap-1 truncate">
                              <img src={safeWeaponIcon(member.weapon.key)} alt="" className="w-4 h-4 object-contain" />
                              {wn(member.weapon.key)} R{member.weapon.refinement}
                            </span>
                          </div>
                        </div>
                        {isBudgetReplaceTarget && (
                          <span className="px-2 py-0.5 rounded-md border border-giao-primary/40 bg-giao-primary/14 text-xs font-medium text-giao-primary shrink-0">
                            {t.swappableSlotBadge}
                          </span>
                        )}
                      </div>
                      {mode === 'budget' && (
                        <>
                          <div className="flex gap-4 items-center text-xs">
                            <label className="flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={config.enabled}
                                onChange={(e) => change(i, { enabled: e.target.checked })}
                              />{' '}
                              {t.allowInvestment}
                            </label>
                            {isPullableFive ? (
                              <label className="flex items-center gap-1.5">
                                <span>{t.maxConLabel}</span>
                                <PrecisionSelect
                                  variant="well"
                                  value={config.maxConstellation}
                                  onChange={(e) => change(i, { maxConstellation: Number(e.target.value) })}
                                >
                                  {[0, 1, 2, 3, 4, 5, 6]
                                    .filter((n) => n >= member.character.constellation)
                                    .map((n) => (
                                      <option key={n} value={n}>
                                        C{n}
                                      </option>
                                    ))}
                                </PrecisionSelect>
                              </label>
                            ) : (
                              <span className="text-xs text-giao-text-muted">
                                {isRawFiveStar
                                  ? t.nonPullableFiveStarFixed(member.character.constellation)
                                  : t.fourStarFixed(member.character.constellation)}
                              </span>
                            )}
                          </div>
                          <div className="text-xs space-y-1">
                            <span className="text-giao-text-muted block">{t.candidateWeaponLabel}</span>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                aria-label={t.candidateWeaponAria(cn(i))}
                                className={`${button} flex-1 text-left flex items-center gap-2 ${candidate ? 'text-giao-text' : 'text-giao-text-secondary'}`}
                                onClick={() => setPickerIndex(i)}
                              >
                                {candidate && <img src={safeWeaponIcon(candidate.weapon.key)} alt="" className="w-5 h-5 object-contain" />}
                                <span>{candidate ? wn(candidate.weapon.key) : t.selectFiveStarWeapon}</span>
                              </button>
                              {candidate && (
                                <button type="button" className={button} onClick={() => choose(i, '')}>
                                  {t.remove}
                                </button>
                              )}
                            </div>
                          </div>
                          {candidate && (
                            <>
                              <div className="text-xs flex items-center gap-2">
                                <span className="text-giao-text-muted shrink-0">{t.weaponSourceLabel}</span>
                                <PrecisionSelect
                                  variant="well"
                                  wrapperClassName="flex-1 min-w-0 max-w-full"
                                  aria-label={t.weaponSourceAria(cn(i))}
                                  value={candidate.ownedWeaponId ?? 'new'}
                                  onChange={(e) => {
                                    const owned = inventory.find((w) => w.id === e.target.value)
                                    change(i, {
                                      candidate: {
                                        ...candidate,
                                        cost: owned ? 0 : 1,
                                        ownedWeaponId: owned?.id,
                                        weapon: owned
                                          ? { ...owned }
                                          : { ...candidate.weapon, level: 90, ascension: 6, refinement: 1 },
                                      },
                                    })
                                  }}
                                >
                                  <option value="new">{isStandardFiveStarWeapon(candidate.weapon.key) ? t.weaponSourceStandard : t.weaponSourceNewLimited}</option>
                                  {inventory
                                    .filter(w => w.key === candidate.weapon.key)
                                    .map((w, n) => (
                                      <option key={w.id} value={w.id}>
                                        {t.weaponSourceInventory(n + 1, w.level, w.refinement)}
                                      </option>
                                    ))}
                                </PrecisionSelect>
                              </div>
                              <section className="space-y-1.5">
                                <h3 className="text-xs font-medium text-giao-accent">{t.candidateWeaponPassives}</h3>
                                <div className="space-y-2">
                                  {definitions(candidate.weapon.key).map((def) => (
                                    <BuffToggleCard
                                      key={def.name}
                                      def={def}
                                      weaponRefinement={candidate.weapon.refinement}
                                      locale={locale}
                                      compact
                                      value={candidate.conditionals.find((c) => c.name === def.name)?.value}
                                      onChange={(value) =>
                                        change(i, {
                                          candidate: {
                                            ...candidate,
                                            conditionals: [
                                              ...candidate.conditionals.filter((c) => c.name !== def.name),
                                              { src: String(i) as '0' | '1' | '2' | '3', sheet: candidate.weapon.key, name: def.name, value },
                                            ],
                                          },
                                        })
                                      }
                                    />
                                  ))}
                                </div>
                              </section>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  )
                })}
              </div></>
            )}

            {mode !== 'replace' && (
              <details className="border border-giao-hairline bg-giao-panel rounded-xl p-3.5">
                <summary className="cursor-pointer text-xs sm:text-sm font-medium text-giao-accent">
                  {t.sharedCondsSummary}
                </summary>
                <p className="text-xs text-giao-accent/90 my-2 leading-relaxed max-w-[76ch]">
                  {t.sharedCondsSyncNote}
                </p>
                <p className="text-xs text-giao-text-muted my-2 leading-relaxed max-w-[76ch]">
                  {t.sharedCondsDetailNote}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {chars.map((c, i) => (
                    <ConditionalTypeGroups
                      key={`group-${i}`}
                      defs={definitions(c.key)}
                      locale={locale}
                      constellation={6}
                      ascension={c.ascension}
                      getValue={(name) => conditions?.find((x) => x.src === String(i) && x.sheet === c.key && x.name === name)?.value}
                      onChange={(name, value) => {
                        setConditions((cs) => [
                          ...(cs ?? []).filter((x) => !(x.src === String(i) && x.sheet === c.key && x.name === name)),
                          { src: String(i) as '0' | '1' | '2' | '3', sheet: c.key, name, value },
                        ])
                        setResponse(null)
                      }}
                    />
                  ))}
                  {chars.flatMap((c, i) =>
                    definitions(c.key)
                      .filter((d) => !conditionalTypeGroup(d))
                      .map((def) => (
                        <div key={`${i}:${def.name}`}>
                          <p className="text-xs text-giao-text-muted mb-1">
                            {cn(i)}
                            {def.minConstellation ? ` · C${def.minConstellation}` : ''}
                          </p>
                          <BuffToggleCard
                            def={def}
                            locale={locale}
                            compact
                            value={conditions?.find((x) => x.src === String(i) && x.sheet === c.key && x.name === def.name)?.value}
                            onChange={(value) => {
                              setConditions((cs) => [
                                ...(cs ?? []).filter((x) => !(x.src === String(i) && x.sheet === c.key && x.name === def.name)),
                                { src: String(i) as '0' | '1' | '2' | '3', sheet: c.key, name: def.name, value },
                              ])
                              setResponse(null)
                            }}
                          />
                        </div>
                      ))
                  )}
                </div>
              </details>
            )}
          </fieldset>
          </details>

          {countError && <p role="alert" className="text-xs text-giao-negative">{localizeRuntimeError(countError, locale)}</p>}
          {mode === 'budget' && count === 0 && !countError && (
            <p role="status" className="text-sm text-giao-warning px-3 py-2 rounded-xl border border-giao-warning/35 bg-giao-warning/10">
              {budget === 0
                ? t.noZeroCostPlans
                : t.cannotReachBudget(budget)}
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-giao-negative px-3 py-2 rounded-xl border border-giao-negative/40 bg-giao-negative/10">
              {localizeRuntimeError(error, locale)}
            </p>
          )}

          {/* Results Area */}
          <div ref={resultAnchorRef} className="investment-results space-y-4">
            {mode === 'quick' && response && (
              <p role="note" aria-label={locale === 'chs' ? '命座收益参考说明' : 'Constellation comparison scope'} className="flex items-start gap-2 rounded-lg border border-giao-warning/25 bg-giao-warning/5 px-3 py-2.5 text-xs leading-relaxed text-giao-warning">
                <TriangleAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{locale === 'chs'
                  ? '结果仅供参考：本表仅反映所选模拟项目、攻击次数与触发条件下的伤害提升。体力消耗变化（如胡桃一命）、攻击频率、概率触发及次数限制等机制可能未完整体现，实际收益会随输出循环与实战条件变化。'
                  : 'For reference: this table shows damage gains for the selected targets, attack counts and trigger conditions. Stamina changes (such as Hu Tao C1), attack frequency, chance-based effects and trigger limits may not be fully reflected. Actual gains depend on your rotation and combat conditions.'}</span>
              </p>
            )}
            {response && !busy && mode === 'budget' && (() => {
              const best = orderedRows.find(row => row.value !== null)
              if (!best) return null
              const gain = calcDeltaPct(best.value)
              return <div className="investment-conclusion flex flex-wrap items-end justify-between gap-4 py-4 border-b border-giao-hairline">
                <div><h3 className="text-sm font-medium text-giao-text-secondary mb-2">{t.budgetBestHeading}</h3><div className="flex items-baseline gap-3"><strong className="giao-num tabular-nums text-2xl font-medium text-giao-text">{Math.round(best.value!).toLocaleString()}</strong><span className={`giao-num text-sm ${deltaToneClass(gain)}`}>{formatDeltaPct(gain)}</span></div></div>
                <p className="text-[13px] text-giao-text-muted leading-relaxed">{t.budgetBestCostMeta(best.cost)}<span className="block mt-1">{t.budgetBestSeeTable}</span></p>
              </div>
            })()}
            {baseline && resultRequest && (
              <InvestmentConditionsSummary key={`${resultRequest.mode}:${generation.current}`} request={resultRequest} value={baseline.value} gameNames={gameNames} catalog={condCatalog} locale={locale} />
            )}

            {/* Replacement Mode Results: Single 1v1 Card, Multi-Constellation Ladder, OR Multi-Candidate Ranking */}
            {response && mode === 'replace' && (() => {
              const isCombination = replacementScope === 'auto' || replacementScope === 'two' || replacementScope === 'all' && team.length > 2 || replacementScope === 'one' && !replacementSlots.length && team.length > 2
              if (isCombination) {
                type ComboEntry =
                  | { kind: 'baseline'; id: 'baseline'; value: number | null; row: InvestmentRow }
                  | { kind: 'row'; id: string; value: number | null; row: InvestmentRow }
                const combinedEntries: ComboEntry[] = [
                  ...(baseline ? [{ kind: 'baseline' as const, id: 'baseline' as const, value: baseline.value, row: baseline }] : []),
                  ...orderedRows.map((row) => ({ kind: 'row' as const, id: row.id, value: row.value, row })),
                ].sort((a, b) => {
                  const diff = (b.value ?? -Infinity) - (a.value ?? -Infinity)
                  if (diff !== 0) return diff
                  if (a.kind !== b.kind) return a.kind === 'baseline' ? -1 : 1
                  return a.id.localeCompare(b.id)
                })
                const origRankIdx = baseline ? combinedEntries.findIndex((e) => e.kind === 'baseline') : -1
                return <section aria-label={t.comboResultsAria} className="space-y-3">
                <div className="flex flex-wrap justify-between items-center gap-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2 text-giao-text-secondary">
                    <span>{t.origBaselineLabel}</span>
                    <strong className="giao-num text-giao-silver">{baseline?.value == null ? t.noConstrainedBuild : Math.round(baseline.value).toLocaleString()}</strong>
                    {baseline && (
                      <span className={`px-2 py-0.5 rounded-md text-xs font-medium giao-num tabular-nums border ${
                        origRankIdx === 0 && baseline.value != null
                          ? 'amg-selected-chip'
                          : 'bg-giao-input border-giao-hairline-strong text-giao-text-secondary'
                      }`}>
                        {baseline.value == null ? t.origFailedConstraints : t.currentRank(origRankIdx + 1, combinedEntries.length)}
                      </span>
                    )}
                    {baseline?.build && (
                      <button
                        type="button"
                        onClick={() => setDetail(detail === 'replace-base' ? null : 'replace-base')}
                        className="text-xs text-giao-accent hover:underline cursor-pointer"
                      >
                        {detail === 'replace-base' ? t.hideOrigBuild : t.viewOrigBuild}
                      </button>
                    )}
                  </div>
                  <span className="text-xs text-giao-text-muted">{t.comboCountSummary(response.rows.length, combinedEntries.length)}</span>
                </div>
                {detail === 'replace-base' && baseline?.build && (
                  <section className="p-3.5 rounded-xl border border-giao-hairline bg-giao-panel/80">
                    {renderArtifactCards(baseline.build, t.origOptimalBuildTitle)}
                  </section>
                )}
                <div className="overflow-x-auto border border-giao-hairline rounded-xl bg-giao-card">
                  <table className="w-full text-xs">
                    <thead className="bg-giao-panel/90 text-[#aab5c0] border-b border-giao-primary/35"><tr><th className="text-left px-3 whitespace-nowrap">{t.colRank}</th><th className="text-left px-3">{t.colFinalTeamPlan}</th><th className="text-right px-3 whitespace-nowrap">{t.colTargetDmg}</th><th className="text-right px-3 whitespace-nowrap">{t.colVsOriginal}</th><th className="text-right px-3 whitespace-nowrap">{t.colDetails}</th></tr></thead>
                    <tbody className="divide-y divide-giao-hairline">
                      {combinedEntries.slice(0, 10).map((entry, rankIdx) => {
                        const isBest = rankIdx === 0 && entry.value != null
                        if (entry.kind === 'baseline') {
                          const isBaseOpen = detail === 'replace-base-row'
                          return <React.Fragment key="baseline">
                            <tr className={`transition-colors ${isBaseOpen ? 'bg-giao-primary/8' : isBest ? 'bg-giao-primary/[0.06] hover:bg-giao-primary/[0.11]' : 'hover:bg-giao-card-hover'}`}>
                              <td className="px-3 giao-num tabular-nums">
                                <span className={`inline-flex items-center justify-center px-1.5 py-0.5 rounded text-xs font-medium ${isBest ? 'amg-selected-chip border' : 'bg-giao-input text-giao-text-secondary'}`}>
                                  #{rankIdx + 1}
                                </span>
                              </td>
                              <td className="px-3">
                                <div className="flex flex-wrap gap-3 mb-1.5">{team.map((m, i) => <span key={`${m.character.key}-${i}`} className="inline-flex items-center gap-1.5"><img src={safeCharIcon(m.character.key)} alt="" className="w-5 h-5 rounded-full" />{gameNames?.characters[m.character.key]?.[locale] ?? m.character.key}<span className="giao-num text-giao-text-muted">C{m.character.constellation}</span></span>)}</div>
                                <div className="flex items-center gap-1.5"><span className="px-1.5 py-0.5 rounded bg-giao-input border border-giao-hairline text-xs font-medium text-giao-silver">{t.originalTeamShort}</span><span className="text-giao-text-secondary">{t.origCurrentSetupDesc}</span></div>
                              </td>
                              <td className={`px-3 text-right giao-num font-medium ${isBest ? 'text-giao-primary' : 'text-giao-silver'}`}>{entry.value == null ? t.noConstrainedBuild : Math.round(entry.value).toLocaleString()}</td>
                              <td className="px-3 text-right giao-num text-giao-text-secondary">{t.baselineBadge}</td>
                              <td className="px-3 text-right">{entry.row.build ? <button type="button" className={button} onClick={() => setDetail(isBaseOpen ? null : 'replace-base-row')}>{isBaseOpen ? t.collapse : t.expand}</button> : <span className="text-giao-text-muted">—</span>}</td>
                            </tr>
                            {isBaseOpen && entry.row.build && <tr><td colSpan={5} className="p-3 bg-giao-panel space-y-3">{renderArtifactCards(entry.row.build, t.origOptimalBuildTitle)}</td></tr>}
                          </React.Fragment>
                        }
                        const row = entry.row
                        const isOpen = detail === row.id
                        return <React.Fragment key={row.id}>
                          <tr className={`transition-colors ${isOpen ? 'bg-giao-primary/8' : isBest ? 'bg-giao-primary/[0.06] hover:bg-giao-primary/[0.11]' : 'hover:bg-giao-card-hover'}`}>
                            <td className="px-3 giao-num tabular-nums">
                              <span className={`inline-flex items-center justify-center px-1.5 py-0.5 rounded text-xs font-medium ${isBest ? 'amg-selected-chip border' : 'bg-giao-input text-giao-text-secondary'}`}>
                                #{rankIdx + 1}
                              </span>
                            </td>
                            <td className="px-3"><div className="flex flex-wrap gap-3 mb-1.5">{budgetTeamFor(row).map(m => <span key={m.character.key} className="inline-flex items-center gap-1.5"><img src={safeCharIcon(m.character.key)} alt="" className="w-5 h-5 rounded-full" />{gameNames?.characters[m.character.key]?.[locale] ?? m.character.key}<span className="giao-num text-giao-text-muted">C{m.character.constellation}</span></span>)}</div><span className="text-giao-text-secondary">{label(row)}</span></td>
                            <td className={`px-3 text-right giao-num font-medium ${isBest ? 'text-giao-primary' : 'text-giao-silver'}`}>{row.value == null ? t.noConstrainedBuild : Math.round(row.value).toLocaleString()}</td>
                            <td className={`px-3 text-right giao-num ${deltaToneClass(calcDeltaPct(row.value))}`}>{percent(row.value)}</td>
                            <td className="px-3 text-right"><button type="button" className={button} onClick={() => setDetail(isOpen ? null : row.id)}>{isOpen ? t.collapse : t.expand}</button></td>
                          </tr>
                          {isOpen && <tr><td colSpan={5} className="p-3 bg-giao-panel space-y-3">{renderStatsDeltaStrip(baseline?.stats, row.stats, t.mainStatsTitle)}{renderArtifactCards(row.build)}</td></tr>}
                        </React.Fragment>
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
              }
              const isMultiCandidate = validReplacements.length > 1

              if (isMultiCandidate) {
                const rankedRows = [...response.rows].sort(
                  (a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity) || a.id.localeCompare(b.id)
                )
                const origHigherCount =
                  baseline?.value != null
                    ? rankedRows.filter((r) => r.value !== null && r.value > baseline.value!).length
                    : -1
                const bestVal = rankedRows[0]?.value ?? null
                const uniqueSlots = new Set(validReplacements.map((r) => r.slotIndex))
                const sharedOldMate = uniqueSlots.size === 1 ? team[validReplacements[0]!.slotIndex] : undefined
                const sharedOldSet = formatTeammateSet(sharedOldMate)
                const sharedOldRef = sharedOldMate ? formatMateShortRef(sharedOldMate) : ''
                const activeDetailRow = rankedRows.find((r) => r.id === detail)
                const activeDetailRep = activeDetailRow
                  ? validReplacements[activeDetailRow.replacementIndex ?? 0]
                  : undefined
                const activeDetailOld = activeDetailRep ? team[activeDetailRep.slotIndex] : sharedOldMate

                return (
                  <section aria-label={t.replaceResultsAria} className="space-y-3">
                    {/* Fixed Original Baseline Spec Bar */}
                    <div className="p-3.5 rounded-xl border border-giao-hairline bg-giao-panel flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-giao-panel-elevated border border-giao-hairline-strong text-giao-silver font-medium">
                            {t.fixedBaselineBanner}
                          </span>
                          {baseline && (
                            <span
                              className={`px-2 py-0.5 rounded font-medium giao-num tabular-nums border ${
                                origHigherCount === 0 && baseline.value != null
                                  ? 'amg-selected-chip'
                                  : 'bg-giao-input border-giao-hairline-strong text-giao-text-secondary'
                              }`}
                            >
                              {baseline.value == null
                                ? t.origFailedConstraints
                                : t.origTeamRank(origHigherCount + 1, rankedRows.length + 1)}
                            </span>
                          )}
                          <span className="text-giao-text-muted">
                            {t.multiCandidateSummary(validReplacements.length, rankedRows.length)}
                          </span>
                        </div>
                        {sharedOldMate ? (
                          <div className="flex flex-wrap items-center gap-2 text-giao-text-secondary pt-0.5">
                            <img src={safeCharIcon(sharedOldMate.character.key)} alt="" className="w-6 h-6 rounded-full border border-giao-hairline-strong" />
                            <strong className="text-sm font-medium text-giao-text">
                              {gameNames?.characters[sharedOldMate.character.key]?.[locale] ?? sharedOldMate.character.key} C{sharedOldMate.character.constellation}
                            </strong>
                            <span className="text-giao-text-muted giao-num tabular-nums">Lv.{sharedOldMate.character.level}</span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-giao-input border border-giao-hairline text-giao-text-secondary">
                              <img src={safeWeaponIcon(sharedOldMate.weapon.key)} alt="" className="w-4 h-4 object-contain" />
                              <span>{wn(sharedOldMate.weapon.key)} R{sharedOldMate.weapon.refinement} · Lv.{sharedOldMate.weapon.level}</span>
                            </span>
                            {sharedOldSet && (
                              <span className="px-2 py-0.5 rounded bg-giao-input border border-giao-hairline text-giao-text-secondary">{sharedOldSet}</span>
                            )}
                          </div>
                        ) : (
                          <div className="text-giao-text-secondary">{t.multiSlotNotice}</div>
                        )}
                      </div>
                      <div className="text-right shrink-0 space-y-1">
                        <div className="text-giao-text-muted">{reoptimize ? t.origReoptBaseline : t.origCurrentBaseline}</div>
                        <div className="text-xl giao-num font-semibold tabular-nums text-giao-silver">
                          {baseline?.value === null || baseline?.value === undefined
                            ? t.noBuildShort
                            : Math.round(baseline.value).toLocaleString()}
                        </div>
                        {baseline?.build && (
                          <button
                            type="button"
                            onClick={() => setDetail(detail === 'replace-base' ? null : 'replace-base')}
                            className="text-xs text-giao-accent hover:underline cursor-pointer"
                          >
                            {detail === 'replace-base' ? t.hideOrigBuild : t.viewOrigBuild}
                          </button>
                        )}
                      </div>
                    </div>

                    {detail === 'replace-base' && baseline?.build && (
                      <section className="p-3.5 rounded-xl border border-giao-hairline bg-giao-panel/80">
                        {renderArtifactCards(baseline.build, t.origOptimalBuildTitle)}
                      </section>
                    )}

                    <div className="overflow-x-auto rounded-xl border border-giao-hairline bg-giao-card">
                      <table className="w-full text-xs">
                        <thead className="text-xs font-medium text-[#aab5c0] bg-giao-panel/90 border-b border-giao-primary/35">
                          <tr>
                            <th className="px-3 py-2.5 text-left whitespace-nowrap">{t.colRank}</th>
                            <th className="px-3 py-2.5 text-left">{t.colReplacePlanSpec}</th>
                            <th className="px-3 py-2.5 text-right whitespace-nowrap">{t.colTargetDmg}</th>
                            <th className="px-3 py-2.5 text-right whitespace-nowrap">
                              <div>{t.colVsOriginal}</div>
                              <div className="text-xs font-normal text-giao-text-muted">
                                {sharedOldRef ? t.vsRef(sharedOldRef) : t.vsOrigBaseline}
                              </div>
                            </th>
                            <th className="px-3 py-2.5 text-right whitespace-nowrap">{t.colVsFirstRank}</th>
                            <th className="px-3 py-2.5 text-right whitespace-nowrap">{t.colMainAtkCrit}</th>
                            <th className="px-3 py-2.5 text-right whitespace-nowrap">{t.colDetails}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-giao-hairline">
                          {rankedRows.map((row, rankIdx) => {
                            const repCfg = validReplacements[row.replacementIndex ?? 0]
                            const rowSlot = row.replacedSlot ?? repCfg?.slotIndex ?? 1
                            const rowOld = team[rowSlot]
                            const rowMate = repCfg?.teammate
                            const cLevel = row.constellations[rowSlot] ?? rowMate?.character.constellation ?? 0
                            const repName = rowMate
                              ? (gameNames?.characters[rowMate.character.key]?.[locale] ?? rowMate.character.key)
                              : row.id
                            const setLabel = formatTeammateSet(rowMate)
                            const ovLabel = formatOverridesShort(rowMate?.statOverrides)
                            const vsOrigPct = calcDeltaPct(row.value)
                            const vsBestPct = calcDeltaPct(row.value, bestVal)
                            const isOpen = detail === row.id
                            return (
                              <tr
                                key={row.id}
                                className={`transition-colors ${
                                  isOpen ? 'bg-giao-primary/8' : rankIdx === 0 ? 'bg-giao-primary/[0.06] hover:bg-giao-primary/[0.11]' : 'hover:bg-giao-card-hover'
                                }`}
                              >
                                <td className="px-3 py-2.5 giao-num tabular-nums">
                                  <span
                                    className={`inline-flex items-center justify-center px-1.5 py-0.5 rounded text-xs font-medium ${
                                      rankIdx === 0
                                        ? 'amg-selected-chip border'
                                        : 'bg-giao-input text-giao-text-secondary'
                                    }`}
                                  >
                                    #{rankIdx + 1}
                                  </span>
                                </td>
                                <td className="p-2.5">
                                  {rowMate ? (
                                    <div className="flex items-center gap-2.5">
                                      <img
                                        src={safeCharIcon(rowMate.character.key)}
                                        alt=""
                                        className="w-8 h-8 rounded-full object-cover border border-giao-primary/60 shrink-0"
                                      />
                                      <div className="min-w-0 space-y-0.5">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          {!sharedOldMate && rowOld && (
                                            <span className="text-xs text-giao-text-muted">
                                              {t.replacingPrefix(formatMateShortRef(rowOld))}
                                            </span>
                                          )}
                                          <strong className="text-giao-text">
                                            {repName} · C{cLevel}
                                          </strong>
                                          <span className="text-xs text-giao-text-muted giao-num">
                                            {(() => {
                                              const eff = getEffectiveRosterTalents(
                                                rowMate.character.key,
                                                cLevel,
                                                rowMate.character.talent,
                                                gameNames
                                              )
                                              return `Lv.${rowMate.character.level} (${eff.auto}/${eff.skill}/${eff.burst})`
                                            })()}
                                          </span>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-giao-text-secondary">
                                          <span className="inline-flex items-center gap-1">
                                            <img src={safeWeaponIcon(rowMate.weapon.key)} alt="" className="w-3.5 h-3.5 object-contain" />
                                            {wn(rowMate.weapon.key)} R{rowMate.weapon.refinement} · Lv.{rowMate.weapon.level}
                                          </span>
                                          {setLabel && <span className="px-1.5 py-0.5 rounded bg-giao-input text-giao-text-secondary">{setLabel}</span>}
                                          {ovLabel && <span className="px-1.5 py-0.5 rounded bg-giao-positive/15 text-giao-positive giao-num">{ovLabel}</span>}
                                        </div>
                                      </div>
                                    </div>
                                  ) : (
                                    <span>{row.id}</span>
                                  )}
                                </td>
                                <td className={`p-2.5 text-right giao-num font-semibold whitespace-nowrap ${rankIdx === 0 ? 'text-giao-primary' : 'text-giao-silver'}`}>
                                  {row.value === null ? t.noBuildShort : Math.round(row.value).toLocaleString()}
                                </td>
                                <td className={`p-2.5 text-right giao-num font-semibold whitespace-nowrap ${deltaToneClass(vsOrigPct)}`}>
                                  {formatDeltaPct(vsOrigPct)}
                                </td>
                                <td className={`p-2.5 text-right giao-num text-xs whitespace-nowrap ${rankIdx === 0 ? 'text-giao-primary font-medium' : deltaToneClass(vsBestPct)}`}>
                                  {rankIdx === 0 ? t.bestBadge : formatDeltaPct(vsBestPct)}
                                </td>
                                <td className="p-2.5 text-right giao-num text-xs text-giao-text-secondary whitespace-nowrap">
                                  {row.stats
                                    ? `${Math.round(row.stats.atk)} / ${((row.stats.uncappedCritRate_ ?? row.stats.critRate_) * 100).toFixed(1)}% · ${(row.stats.critDMG_ * 100).toFixed(1)}%`
                                    : '—'}
                                </td>
                                <td className="p-2.5 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => setDetail(isOpen ? null : row.id)}
                                    className="text-xs text-giao-accent hover:underline cursor-pointer"
                                  >
                                    {isOpen ? t.collapse : row.build ? t.statsAndBuild : t.statsCompare}
                                  </button>
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>

                    {activeDetailRow && activeDetailRep && (() => {
                      const dSlot = activeDetailRow.replacedSlot ?? activeDetailRep.slotIndex
                      const dConst = activeDetailRow.constellations[dSlot] ?? activeDetailRep.teammate.character.constellation
                      const dName = gameNames?.characters[activeDetailRep.teammate.character.key]?.[locale] ?? activeDetailRep.teammate.character.key
                      const dWep = `${wn(activeDetailRep.teammate.weapon.key)} R${activeDetailRep.teammate.weapon.refinement}`
                      const oldRef = formatMateShortRef(activeDetailOld)
                      return (
                        <div className="space-y-3">
                          {renderStatsDeltaStrip(
                            baseline?.stats,
                            activeDetailRow.stats,
                            t.multiDetailStatsTitle(dName, dConst, dWep, oldRef, cn(0))
                          )}
                          {activeDetailRow.build && (
                            <section className="p-3.5 rounded-xl border border-giao-primary/35 bg-giao-panel/80">
                              {renderArtifactCards(
                                activeDetailRow.build,
                                t.multiDetailBuildTitle(dName, dConst, dWep)
                              )}
                            </section>
                          )}
                        </div>
                      )
                    })()}
                  </section>
                )
              }

              const singleRep = validReplacements[0]
              const oldMate = singleRep ? team[singleRep.slotIndex] : undefined
              const repMate = singleRep?.teammate
              const slotIdx = singleRep?.slotIndex ?? 1
              const oldRef = formatMateShortRef(oldMate)
              const oldSetLabel = formatTeammateSet(oldMate)
              const repSetLabel = formatTeammateSet(repMate)
              const repOvLabel = formatOverridesShort(repMate?.statOverrides)
              const repRows = [...response.rows].sort(
                (a, b) => (a.constellations[slotIdx] ?? 0) - (b.constellations[slotIdx] ?? 0)
              )
              const isLadder = repRows.length > 1 || (singleRep?.constellations?.length ?? 0) > 1

              if (!isLadder) {
                const repRow = repRows[0]
                const displayConst =
                  repRow?.constellations[slotIdx] ??
                  singleRep?.constellations?.[0] ??
                  repMate?.character.constellation ??
                  0
                const deltaPct = repRow ? calcDeltaPct(repRow.value) : null
                const deltaAbs =
                  repRow && repRow.value !== null && baseline?.value !== null && baseline?.value !== undefined
                    ? repRow.value - baseline.value
                    : null
                const tone = deltaToneClass(deltaPct)
                return (
                  <section aria-label={t.replaceResultsAria} className="space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="p-4 rounded-xl border border-giao-hairline bg-giao-panel space-y-2.5">
                        <div className="flex items-center justify-between text-xs text-giao-text-muted">
                          <span>{reoptimize ? t.origCardTitleReopt : t.origCardTitleDirect}</span>
                          <span className="px-2 py-0.5 rounded bg-giao-input border border-giao-hairline text-giao-text-secondary">{t.baselineBadge}</span>
                        </div>
                        {oldMate && (
                          <div className="flex items-center gap-2.5">
                            <img
                              src={safeCharIcon(oldMate.character.key)}
                              alt=""
                              className="w-9 h-9 rounded-full object-cover border border-giao-hairline-strong"
                            />
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-giao-text truncate">
                                {gameNames?.characters[oldMate.character.key]?.[locale] ?? oldMate.character.key} · C
                                {oldMate.character.constellation} · Lv.{oldMate.character.level}
                              </div>
                              <div className="text-xs text-giao-text-muted flex flex-wrap items-center gap-1.5 mt-0.5">
                                <span className="inline-flex items-center gap-1">
                                  <img src={safeWeaponIcon(oldMate.weapon.key)} alt="" className="w-3.5 h-3.5 object-contain" />
                                  {wn(oldMate.weapon.key)} R{oldMate.weapon.refinement} · Lv.{oldMate.weapon.level}
                                </span>
                                {oldSetLabel && <span className="px-1.5 rounded bg-giao-input border border-giao-hairline text-giao-text-secondary">{oldSetLabel}</span>}
                              </div>
                            </div>
                          </div>
                        )}
                        <div className="text-2xl giao-num font-semibold tabular-nums tracking-tight text-giao-silver">
                          {baseline?.value === null || baseline?.value === undefined
                            ? t.noConstrainedBuild
                            : Math.round(baseline.value).toLocaleString()}
                        </div>
                        {baseline?.build && (
                          <button
                            type="button"
                            onClick={() => setDetail(detail === 'replace-base' ? null : 'replace-base')}
                            className="text-xs text-giao-accent hover:underline cursor-pointer"
                          >
                            {detail === 'replace-base' ? t.hideOrigBuild : t.viewOrigBuild}
                          </button>
                        )}
                      </div>

                      <div className="p-4 rounded-xl border border-giao-primary/45 bg-giao-primary/8 space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-giao-primary font-medium">{t.swappedCardTitle(oldRef)}</span>
                          {deltaPct !== null && (
                            <span
                              className={`px-2 py-0.5 rounded-md giao-num font-medium tabular-nums ${
                                Math.abs(deltaPct) < 0.05
                                  ? 'bg-giao-input text-giao-text-secondary'
                                  : deltaPct > 0
                                    ? 'bg-giao-positive/15 text-giao-positive border border-giao-positive/30'
                                    : 'bg-giao-negative/15 text-giao-negative border border-giao-negative/30'
                              }`}
                            >
                              {formatDeltaPct(deltaPct)}
                              {deltaAbs !== null ? ` (${deltaAbs >= 0 ? '+' : ''}${Math.round(deltaAbs).toLocaleString()})` : ''}
                            </span>
                          )}
                        </div>
                        {oldMate && repMate && (
                          <div className="flex items-center gap-2">
                            <img src={safeCharIcon(oldMate.character.key)} alt="" className="w-7 h-7 rounded-full object-cover opacity-65" />
                            <ArrowRight className="w-4 h-4 text-giao-primary shrink-0" />
                            <img src={safeCharIcon(repMate.character.key)} alt="" className="w-9 h-9 rounded-full object-cover border border-giao-primary/70" />
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-giao-text truncate">
                                {gameNames?.characters[repMate.character.key]?.[locale] ?? repMate.character.key} · C
                                {displayConst} · Lv.{repMate.character.level}
                              </div>
                              <div className="text-xs text-giao-text-muted flex flex-wrap items-center gap-1.5 mt-0.5">
                                {(() => {
                                  const eff = getEffectiveRosterTalents(
                                    repMate.character.key,
                                    displayConst,
                                    repMate.character.talent,
                                    gameNames
                                  )
                                  return <span className="giao-num tabular-nums">{eff.auto}/{eff.skill}/{eff.burst}</span>
                                })()}
                                <span className="inline-flex items-center gap-1">
                                  <img src={safeWeaponIcon(repMate.weapon.key)} alt="" className="w-3.5 h-3.5 object-contain" />
                                  {wn(repMate.weapon.key)} R{repMate.weapon.refinement} · Lv.{repMate.weapon.level}
                                </span>
                                {repSetLabel && <span className="px-1.5 rounded bg-giao-input border border-giao-hairline text-giao-text-secondary">{repSetLabel}</span>}
                                {repOvLabel && <span className="px-1.5 rounded bg-giao-positive/15 text-giao-positive giao-num tabular-nums">{repOvLabel}</span>}
                              </div>
                            </div>
                          </div>
                        )}
                        <div className={`text-2xl giao-num font-semibold tabular-nums tracking-tight ${tone}`}>
                          {!repRow
                            ? busy
                              ? t.computingEllipsis
                              : '—'
                            : repRow.value === null
                              ? t.noConstrainedBuild
                              : Math.round(repRow.value).toLocaleString()}
                        </div>
                        {repRow?.build && (
                          <button
                            type="button"
                            onClick={() => setDetail(detail === 'replace-next' ? null : 'replace-next')}
                            className="text-xs text-giao-accent hover:underline cursor-pointer"
                          >
                            {detail === 'replace-next' ? t.hideSwappedBuild : t.viewSwappedBuild}
                          </button>
                        )}
                      </div>
                    </div>

                    {renderStatsDeltaStrip(
                      baseline?.stats,
                      repRow?.stats,
                      t.singleDetailStatsTitle(cn(0), oldRef)
                    )}

                    {detail === 'replace-base' && baseline?.build && (
                      <section className="p-3.5 rounded-xl border border-giao-hairline bg-giao-panel/80">
                        {renderArtifactCards(baseline.build, t.origOptimalBuildTitle)}
                      </section>
                    )}
                    {detail === 'replace-next' && repRow?.build && (
                      <section className="p-3.5 rounded-xl border border-giao-primary/35 bg-giao-panel/80">
                        {renderArtifactCards(repRow.build, t.swappedOptimalBuildTitle)}
                      </section>
                    )}
                  </section>
                )
              }

              // Single-candidate multi-constellation replacement ladder table
              const firstRepValue = repRows[0]?.value ?? null
              const firstRepConst = repRows[0]?.constellations[slotIdx] ?? singleRep?.constellations?.[0] ?? 0
              const repCharName = repMate
                ? (gameNames?.characters[repMate.character.key]?.[locale] ?? repMate.character.key)
                : t.replacementFallbackName
              const activeDetailRow = repRows.find((r) => r.id === detail)
              return (
                <section aria-label={t.replaceResultsAria} className="space-y-3">
                  {/* Two-column comparison spec banner so baseline (e.g. 6+5) and replacement build are unmistakable */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="p-3.5 rounded-xl border border-giao-hairline-strong bg-giao-panel flex items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="text-xs font-medium text-giao-silver">
                          {t.fixedBaselineBanner}
                        </div>
                        {oldMate && (
                          <div className="flex items-center gap-2">
                            <img src={safeCharIcon(oldMate.character.key)} alt="" className="w-8 h-8 rounded-full border border-giao-hairline-strong shrink-0" />
                            <div className="min-w-0">
                              <div className="font-medium text-giao-text truncate">
                                {gameNames?.characters[oldMate.character.key]?.[locale] ?? oldMate.character.key} · C{oldMate.character.constellation} · Lv.{oldMate.character.level}
                              </div>
                              <div className="text-xs text-giao-text-secondary flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex items-center gap-1">
                                  <img src={safeWeaponIcon(oldMate.weapon.key)} alt="" className="w-3.5 h-3.5 object-contain" />
                                  {wn(oldMate.weapon.key)} R{oldMate.weapon.refinement} · Lv.{oldMate.weapon.level}
                                </span>
                                {oldSetLabel && <span className="px-1.5 rounded bg-giao-input border border-giao-hairline text-giao-text-secondary">{oldSetLabel}</span>}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="text-right shrink-0 space-y-1">
                        <div className="text-lg giao-num font-semibold tabular-nums text-giao-silver">
                          {baseline?.value === null || baseline?.value === undefined
                            ? t.noBuildShort
                            : Math.round(baseline.value).toLocaleString()}
                        </div>
                        {baseline?.build && (
                          <button
                            type="button"
                            onClick={() => setDetail(detail === 'replace-base' ? null : 'replace-base')}
                            className="text-xs text-giao-accent hover:underline cursor-pointer"
                          >
                            {detail === 'replace-base' ? t.hideOrigBuildShort : t.viewOrigBuildShort}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl border border-giao-primary/35 bg-giao-primary/8 space-y-1">
                      <div className="text-xs font-medium text-giao-primary">
                        {t.ladderBannerTitle}
                      </div>
                      {repMate && (
                        <div className="flex items-center gap-2">
                          <img src={safeCharIcon(repMate.character.key)} alt="" className="w-8 h-8 rounded-full border border-giao-primary/60 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-medium text-giao-text truncate">
                              {t.ladderTalentLine(repCharName, repMate.character.level, repMate.character.talent.auto, repMate.character.talent.skill, repMate.character.talent.burst)}
                            </div>
                            <div className="text-xs text-giao-text-secondary flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1">
                                <img src={safeWeaponIcon(repMate.weapon.key)} alt="" className="w-3.5 h-3.5 object-contain" />
                                {wn(repMate.weapon.key)} R{repMate.weapon.refinement} · Lv.{repMate.weapon.level}
                              </span>
                              {repSetLabel && <span className="px-1.5 rounded bg-giao-input border border-giao-hairline text-giao-text-secondary">{repSetLabel}</span>}
                              {repOvLabel && <span className="px-1.5 rounded bg-giao-positive/15 text-giao-positive giao-num tabular-nums">{repOvLabel}</span>}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {detail === 'replace-base' && baseline?.build && (
                    <section className="p-3.5 rounded-xl border border-giao-hairline bg-giao-panel/80">
                      {renderArtifactCards(baseline.build, t.origOptimalBuildTitle)}
                    </section>
                  )}

                  <div className="overflow-x-auto rounded-xl border border-giao-hairline bg-giao-card">
                    <table className="w-full text-xs">
                      <thead className="text-xs font-medium text-[#aab5c0] bg-giao-panel/90 border-b border-giao-primary/35">
                        <tr>
                          <th className="px-3 py-2.5 text-left">{t.ladderConCol(repCharName)}</th>
                          <th className="px-3 py-2.5 text-right">{t.colTargetDmg}</th>
                          <th className="px-3 py-2.5 text-right">
                            <div>{t.colVsOriginal}</div>
                            <div className="text-xs font-normal text-giao-text-muted">{t.vsRef(oldRef)}</div>
                          </th>
                          <th className="px-3 py-2.5 text-right">{t.vsCon(firstRepConst)}</th>
                          <th className="px-3 py-2.5 text-right">{t.colMainAtkCrit}</th>
                          <th className="px-3 py-2.5 text-right">{t.colDetails}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-giao-hairline">
                        {repRows.map((row) => {
                          const cLevel = row.constellations[slotIdx] ?? 0
                          const vsOrigPct = calcDeltaPct(row.value)
                          const vsFirstPct = calcDeltaPct(row.value, firstRepValue)
                          const isOpen = detail === row.id
                          return (
                            <tr
                              key={row.id}
                              className={`transition-colors ${isOpen ? 'bg-giao-primary/8' : 'hover:bg-giao-card-hover'}`}
                            >
                              <td className="px-3 py-2.5 font-medium giao-num tabular-nums text-giao-primary">C{cLevel}</td>
                              <td className="px-3 py-2.5 text-right giao-num font-medium tabular-nums text-giao-silver">
                                {row.value === null ? t.noBuildShort : Math.round(row.value).toLocaleString()}
                              </td>
                              <td className={`px-3 py-2.5 text-right giao-num font-medium tabular-nums ${deltaToneClass(vsOrigPct)}`}>
                                {formatDeltaPct(vsOrigPct)}
                              </td>
                              <td className={`px-3 py-2.5 text-right giao-num tabular-nums ${deltaToneClass(vsFirstPct)}`}>
                                {row.id === repRows[0]?.id ? t.startBadge : formatDeltaPct(vsFirstPct)}
                              </td>
                              <td className="px-3 py-2.5 text-right giao-num tabular-nums text-giao-text-secondary whitespace-nowrap">
                                {row.stats
                                  ? `${Math.round(row.stats.atk)} / ${((row.stats.uncappedCritRate_ ?? row.stats.critRate_) * 100).toFixed(1)}% · ${(row.stats.critDMG_ * 100).toFixed(1)}%`
                                  : '—'}
                              </td>
                              <td className="px-3 py-2.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => setDetail(isOpen ? null : row.id)}
                                  className="text-xs text-giao-accent hover:underline cursor-pointer"
                                >
                                  {isOpen ? t.collapse : row.build ? t.statsAndBuild : t.statsCompare}
                                </button>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>

                  {activeDetailRow && (
                    <div className="space-y-3">
                      {renderStatsDeltaStrip(
                        baseline?.stats,
                        activeDetailRow.stats,
                        t.ladderDetailStatsTitle(activeDetailRow.constellations[slotIdx] ?? 0, oldRef, cn(0))
                      )}
                      {activeDetailRow.build && (
                        <section className="p-3.5 rounded-xl border border-giao-primary/35 bg-giao-panel/80">
                          {renderArtifactCards(
                            activeDetailRow.build,
                            t.ladderDetailBuildTitle(activeDetailRow.constellations[slotIdx] ?? 0)
                          )}
                        </section>
                      )}
                    </div>
                  )}
                </section>
              )
            })()}

            {/* Constellation Ladder Matrix */}
            {response && mode === 'quick' && (
              <div className="overflow-x-auto rounded-xl border border-giao-hairline bg-giao-card">
                <table className="w-full min-w-[920px] table-fixed text-xs">
                  <colgroup><col className="w-[22%]" />{[1,2,3,4,5,6].map(n=><col key={n} className="w-[13%]" />)}</colgroup>
                  <thead className="text-xs font-medium text-[#aab5c0] bg-giao-panel/90 border-b border-giao-primary/35">
                    <tr>
                      <th className="px-3 py-2.5 text-left">{t.colCharacter}</th>
                      {[1, 2, 3, 4, 5, 6].map((n) => (
                        <th key={n} className="px-3 py-2.5 text-center giao-num">
                          {t.toConHeader(n)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-giao-hairline">
                    {chars.map((c, i) => (
                      <tr key={c.key} className="hover:bg-giao-card-hover transition-colors">
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <img src={safeCharIcon(c.key)} alt="" className="w-7 h-7 rounded-full object-cover border border-giao-hairline-strong" />
                            <span className="font-medium text-giao-text">
                              {cn(i)} · <span className="giao-num">C{c.constellation}</span>
                            </span>
                          </div>
                        </td>
                        {[1, 2, 3, 4, 5, 6].map((n) => {
                          const row = response.rows.find(
                            (r) =>
                              r.constellations[i] === n &&
                              r.constellations.every((x, j) => j === i || x === chars[j]!.constellation)
                          )
                          const pct = row ? calcDeltaPct(row.value) : null
                          const gainExplanation = row && baseline && resultRequest ? explainInvestmentGain(resultRequest, baseline, row, i, condCatalog, locale) : null
                          return (
                            <td
                              key={n}
                              className={`px-3 py-2.5 text-center giao-num tabular-nums ${
                                n === c.constellation
                                  ? 'text-giao-text-muted font-sans text-xs'
                                  : row
                                    ? `${deltaToneClass(pct)} font-medium`
                                    : 'text-giao-text-muted text-xs'
                              }`}
                            >
                              {n === c.constellation ? (
                                t.currentCell
                              ) : n < c.constellation ? (
                                ''
                              ) : row ? (
                                <span className="inline-flex items-center justify-center">
                                <button
                                  type="button"
                                  className="px-2 py-1 rounded-lg hover:bg-giao-input cursor-pointer transition-colors"
                                  onClick={() => setDetail(detail === row.id ? null : row.id)}
                                >
                                  {row.value === null ? t.noBuildShort : percent(row.value)}
                                </button>
                                {gainExplanation && resultRequest && <InvestmentGainExplanation key={row.id} explanation={gainExplanation} label={`${cn(i)} C${n}`} locale={locale}
                                  targetLabel={resultRequest.live.frames?.length ? (locale === 'chs' ? '固定次数的加权输出' : 'Fixed-count weighted actions') : getLocalizedFormulaName(String(resultRequest.live.targetTag.sheet), String(resultRequest.live.targetTag.name), locale) ?? String(resultRequest.live.targetTag.name)} />}
                                </span>
                              ) : busy ? (
                                t.computingShort
                              ) : (
                                t.pendingCalc
                              )}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {response && mode === 'quick' && detail && (() => {
              const row = response.rows.find((r) => r.id === detail)
              if (!row) return null
              return (
                <section aria-label={t.constellationBuildDetailsAria} className="border border-giao-hairline bg-giao-panel/80 rounded-xl p-3.5 space-y-3">
                  <strong className="text-sm font-medium text-giao-primary block giao-num tabular-nums">
                    {t.constellationDetailHeading(label(row), row.value === null ? t.noBuildShort : Math.round(row.value).toLocaleString())}
                  </strong>
                  {renderStatsDeltaStrip(baseline?.stats, row.stats)}
                  {renderArtifactCards(row.build)}
                </section>
              )
            })()}

            {/* Budget Allocation Ranking Table */}
            {response && mode === 'budget' && (() => {
              const hasRepRows = orderedRows.some((r) => r.replacedSlot !== undefined || !!r.teamSelections?.length)
              const filteredBudgetRows =
                !hasRepRows || budgetRouteFilter === 'all'
                  ? orderedRows
                  : budgetRouteFilter === 'orig'
                    ? orderedRows.filter((r) => r.replacedSlot === undefined && !r.teamSelections?.length)
                    : orderedRows.filter((r) => r.replacementIndex === budgetRouteFilter || r.teamSelections?.some(s => s.replacementIndex === budgetRouteFilter))
              const budgetVisibleRows = filteredBudgetRows.slice(0, 10)
              const origBest = hasRepRows ? orderedRows.find((r) => r.replacedSlot === undefined && !r.teamSelections?.length) : undefined
              return (
                <div className="space-y-3">
                  {hasRepRows && (
                    <div aria-label={t.routeCompareAria} className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setBudgetRouteFilter(budgetRouteFilter === 'orig' ? 'all' : 'orig')}
                        className={`p-2.5 rounded-xl border text-left transition-colors duration-150 cursor-pointer ${
                          budgetRouteFilter === 'orig'
                            ? 'border-giao-silver/60 bg-giao-panel-elevated'
                            : 'border-giao-hairline bg-giao-panel hover:border-giao-hairline-strong'
                        }`}
                      >
                        <div className="text-xs text-giao-text-muted font-medium">{t.origRouteBest}</div>
                        <div className="text-sm giao-num font-semibold tabular-nums text-giao-silver mt-0.5">
                          {origBest?.value != null ? Math.round(origBest.value).toLocaleString() : t.noBuildShort}
                        </div>
                        <div className={`text-xs giao-num tabular-nums ${deltaToneClass(origBest ? calcDeltaPct(origBest.value) : null)}`}>
                          {origBest ? percent(origBest.value) : '—'}
                        </div>
                      </button>
                      {validBudgetReplacements.map((rep, repIdx) => {
                        const bestRow = orderedRows.find((r) => r.replacementIndex === repIdx || r.teamSelections?.some(s => s.replacementIndex === repIdx))
                        const repName =
                          gameNames?.characters[rep.teammate.character.key]?.[locale] ?? rep.teammate.character.key
                        const active = budgetRouteFilter === repIdx
                        return (
                          <button
                            key={rep.id ?? repIdx}
                            type="button"
                            onClick={() => setBudgetRouteFilter(active ? 'all' : repIdx)}
                            className={`p-2.5 rounded-xl border text-left transition-colors duration-150 cursor-pointer ${
                              active
                                ? 'border-giao-primary/65 bg-giao-primary/12'
                                : 'border-giao-hairline bg-giao-panel hover:border-giao-hairline-strong'
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              <img src={safeCharIcon(rep.teammate.character.key)} alt="" className="w-4 h-4 rounded-full object-cover" />
                              <span className="text-xs font-medium text-giao-silver truncate">{t.repRouteBest(repName, autoTeamSelection)}</span>
                            </div>
                            <div className="text-sm giao-num font-semibold tabular-nums text-giao-primary mt-0.5">
                              {bestRow?.value != null ? Math.round(bestRow.value).toLocaleString() : t.noBuildShort}
                            </div>
                            <div className={`text-xs giao-num tabular-nums ${deltaToneClass(bestRow ? calcDeltaPct(bestRow.value) : null)}`}>
                              {bestRow ? `${percent(bestRow.value)} · C${bestRow.constellations[bestRow.teamSelections?.find(s => s.replacementIndex === repIdx)?.slotIndex ?? rep.slotIndex] ?? 0}` : '—'}
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  )}

                  <div className="overflow-x-auto rounded-xl border border-giao-hairline bg-giao-card">
                    <table className="w-full text-xs">
                      <thead className="text-xs font-medium text-[#aab5c0] bg-giao-panel/90 border-b border-giao-primary/35">
                        <tr>
                          <th className="px-3 py-2.5 text-left">{t.colBudgetPlan}</th>
                          <th className="px-3 py-2.5 text-right whitespace-nowrap">{t.colCost}</th>
                          <th className="px-3 py-2.5 text-right whitespace-nowrap">{t.colTargetDmg}</th>
                          <th className="px-3 py-2.5 text-right whitespace-nowrap">{t.colVsBaseline}</th>
                          <th className="px-3 py-2.5 text-right whitespace-nowrap">{t.colBestSet}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-giao-hairline">
                        {budgetVisibleRows.map((row, idx) => {
                          const pct = calcDeltaPct(row.value)
                          const isRepRow = row.replacedSlot !== undefined || !!row.teamSelections?.length
                          return (
                            <React.Fragment key={row.id}>
                              <tr className={`transition-colors ${idx === 0 ? 'bg-giao-primary/[0.06] hover:bg-giao-primary/[0.11]' : 'hover:bg-giao-card-hover'}`}>
                                <td className="px-3 py-2.5 font-medium text-giao-text">
                                  {hasRepRows && (
                                    <span
                                      className={`mr-1.5 px-1.5 py-0.5 rounded text-xs font-medium align-middle ${
                                        isRepRow
                                          ? 'bg-giao-primary/14 text-giao-primary border border-giao-primary/30'
                                          : 'bg-giao-input text-giao-text-secondary border border-giao-hairline'
                                      }`}
                                    >
                                      {isRepRow ? t.badgeSwap : t.badgeOrig}
                                    </span>
                                  )}
                                  {row.teamSelections !== undefined && <div className="flex flex-wrap gap-x-3 gap-y-1 mb-1.5">
                                    {budgetTeamFor(row).map(m => <span key={m.character.key} className="inline-flex items-center gap-1.5 text-xs text-giao-text">
                                      <img src={safeCharIcon(m.character.key)} alt="" className="w-5 h-5 rounded-full object-cover" />
                                      {gameNames?.characters[m.character.key]?.[locale] ?? m.character.key}<span className="giao-num text-giao-text-muted">C{m.character.constellation}</span>
                                    </span>)}
                                  </div>}
                                  <span className={row.teamSelections !== undefined ? 'text-giao-text-secondary' : undefined}>{label(row)}</span>
                                </td>
                                <td className="px-3 py-2.5 text-right giao-num tabular-nums text-giao-text-secondary">{row.cost}</td>
                                <td className={`px-3 py-2.5 text-right giao-num font-medium tabular-nums whitespace-nowrap ${idx === 0 ? 'text-giao-primary' : 'text-giao-silver'}`}>
                                  {row.value === null ? t.noMatchingBuild : Math.round(row.value).toLocaleString()}
                                </td>
                                <td className={`px-3 py-2.5 text-right giao-num font-medium tabular-nums whitespace-nowrap ${deltaToneClass(pct)}`}>{percent(row.value)}</td>
                                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    className="px-2 h-7 rounded-md text-xs text-giao-accent hover:bg-giao-primary/12 hover:text-giao-primary transition-colors cursor-pointer"
                                    onClick={() => setDetail(detail === row.id ? null : row.id)}
                                  >
                                    {row.build
                                      ? Object.entries(row.build.setCounts)
                                          .map(([k, n]) => `${n}×${gameNames?.artifactSets[k]?.[locale] ?? k}`)
                                          .join(' / ')
                                      : row.stats
                                        ? t.statsCompare
                                        : '—'}
                                  </button>
                                </td>
                              </tr>
                              {detail === row.id && (row.build || row.stats) && (
                                <tr>
                                  <td colSpan={5} className="p-3.5 bg-giao-canvas/70 space-y-3">
                                    {renderStatsDeltaStrip(
                                      baseline?.stats,
                                      row.stats,
                                      t.budgetDetailStatsTitle(label(row), cn(0))
                                    )}
                                    {renderArtifactCards(row.build)}
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-xs text-giao-text-muted">
                    {t.budgetCompletedFooter(filteredBudgetRows.length)}
                    {hasRepRows && budgetRouteFilter !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setBudgetRouteFilter('all')}
                        className="ml-2 text-giao-accent hover:underline cursor-pointer"
                      >
                        {t.showAllRoutes(orderedRows.length)}
                      </button>
                    )}
                  </p>
                </div>
              )
            })()}
          </div>
        </div>

        {/* Sticky Footer Action Bar */}
        <footer className="shrink-0 px-6 py-3.5 max-[1200px]:px-4 [&>div:first-child]:flex-[1_1_440px] [&>div:first-child]:min-w-0 [&>div:last-child]:shrink-0 [&>div:last-child]:ml-auto [&_button]:text-[13px] [&_button]:h-9 border-t border-giao-hairline bg-giao-panel flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="flex flex-wrap items-center gap-4">
            {mode !== 'budget' && (
              <label className="flex items-center gap-2 text-xs font-medium text-giao-text-secondary cursor-pointer">
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={reoptimize}
                  onChange={(e) => {
                    setReoptimize(e.target.checked)
                    setResponse(null)
                    setDetail(null)
                  }}
                />
                <span>{t.reoptimizeToggle}</span>
              </label>
            )}
            <div className="flex items-center gap-2.5 text-xs text-giao-text-muted giao-num tabular-nums">
              <span className="font-sans">
                {mode === 'replace' || mode === 'budget' ? t.footerTeamsPrefix(countCache.current!.teams) : ''}{t.footerPlanCount(request.mode === 'quick' || request.mode === 'replace', count + 1)}
                {response ? t.footerCompleted(completedCount, response.total) : ''}
                {response?.metrics && request.mode !== 'quick' && request.mode !== 'replace'
                  ? t.footerSearches(response.metrics.searches, response.metrics.reusedSearches)
                  : ''}
                {response?.cancelled ? t.footerCancelled : ''}
              </span>
              {busy && response?.total ? (
                <div className="w-24 h-1.5 rounded-full bg-giao-input overflow-hidden">
                  <div
                    className="h-full w-full origin-left bg-giao-primary transition-transform duration-150 ease-linear"
                    style={{ transform: `scaleX(${Math.max(0, Math.min(1, progressPct / 100))})` }}
                  />
                </div>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {busy && (
              <button
                type="button"
                className="px-3 h-8 rounded-lg border border-giao-negative/45 bg-giao-negative/12 hover:bg-giao-negative/22 text-giao-negative text-xs font-medium transition-colors cursor-pointer"
                onClick={() => void window.giao.cancelInvestmentComparison()}
              >
                {t.cancelCalc}
              </button>
            )}
            <button
              type="button"
              disabled={busy || !count}
              className="amg-primary-btn px-4 h-9 rounded-lg cursor-pointer disabled:opacity-40"
              onClick={() => void run()}
            >
              {request.mode === 'quick'
                ? t.ctaQuick
                : request.mode === 'replace'
                  ? t.ctaReplace
                  : request.mode === 'replace_opt'
                    ? t.ctaReplaceOpt
                    : t.ctaBudget}
            </button>
          </div>
        </footer>

        {pickerIndex !== null && team[pickerIndex] && (
          <WeaponPickerModal
            open
            locale={locale}
            condCatalog={condCatalog}
            getConditions={(key) =>
              members[pickerIndex]?.candidate?.weapon.key === key
                ? members[pickerIndex]!.candidate!.conditionals
                : (conditions ?? []).filter((c) => c.src === String(pickerIndex) && c.sheet === key)
            }
            gameNames={gameNames}
            onlyRarity={5}
            weaponType={gameNames?.characters[team[pickerIndex]!.character.key]?.weaponType ?? 'sword'}
            selectedKey={members[pickerIndex]?.candidate?.weapon.key ?? team[pickerIndex]!.weapon.key}
            onSelect={(key, selectedConditions) => {
              choose(pickerIndex, key, selectedConditions)
              setPickerIndex(null)
            }}
            onClose={() => setPickerIndex(null)}
          />
        )}
      </section>
    </div>
  )
}

