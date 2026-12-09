import {
  calculation,
  compile,
  constant,
  detach,
  read,
  type AnyTagFree,
  type NumNode,
  type NumTagFree,
} from '@genshin-optimizer/pando/engine'
import type { Tag, TagMapNodeEntries } from '@genshin-optimizer/gi/formula'
import { fastCompatibleCalculatorWithEntries } from './FormulaCompatibility'

/**
 * Parametric team preparation (prototype).
 *
 * A team calculator is a pure function of its tag-map entries. Budget investment scenarios of one
 * team formation differ mostly in each member's constellation and weapon refinement, which enter
 * the calculator only as constant entries (`own.char.constellation`, `own.weapon.refinement`).
 * Those constants are replaced by variable reads (`$c<src>`, `$r<src>`), the graph is detached once
 * per fingerprint, and each scenario substitutes its own numbers and folds with the same rules as
 * Pando's `detach`. Everything else the JS layer produced (constellation-gated overlay entries,
 * override deltas, target nodes) is part of the fingerprint, so two scenarios share a graph only
 * when their inputs are identical apart from those constants.
 */
interface ParametricGroup {
  id: number
  nodes: NumTagFree[]
  /** The `$` parameters this graph actually reads; others cannot change the folded result. */
  params: string[]
}

export interface ParametricFold {
  nodes: readonly NumTagFree[]
  /** Canonical structural key of `nodes`: equal keys exactly when the node graphs are JSON-equal. */
  key: string
}

export interface ParametricPrepCache {
  groups: Map<string, ParametricGroup | null>
  /** (group, relevant parameter values) -> fold; structurally equal folds share one object. */
  folds: Map<string, ParametricFold>
  canonical: Map<string, ParametricFold>
  /** Hash-consing table: structural node key -> id, and node object -> id. */
  intern: { keys: Map<string, number>; ids: WeakMap<object, number> }
  /** Search plans keyed by the folded detached problem (plus inventory, weapon candidate and prefs). */
  plans: Map<string, Record<string, unknown>>
  stats: { scenarios: number; groupHits: number; groupsBuilt: number; fallbacks: number; planHits: number }
}

export function createParametricPrepCache(): ParametricPrepCache {
  return { groups: new Map(), folds: new Map(), canonical: new Map(), intern: { keys: new Map(), ids: new WeakMap() }, plans: new Map(), stats: { scenarios: 0, groupHits: 0, groupsBuilt: 0, fallbacks: 0, planHits: 0 } }
}


const PARAM_PREFIX = '$'

function paramName(tag: Tag): string | undefined {
  const src = tag['src']
  if (src === undefined) return undefined
  if (tag['qt'] === 'char' && tag['q'] === 'constellation') return `${PARAM_PREFIX}c${src}`
  if (tag['qt'] === 'weapon' && tag['q'] === 'refinement') return `${PARAM_PREFIX}r${src}`
  return undefined
}

export function jsonKey(value: unknown): string {
  return JSON.stringify(value, (_key, v) => (typeof v === 'number' && !Number.isFinite(v) ? { nonFiniteNumber: String(v) } : v))
}

/**
 * Returns the detached nodes for this scenario (identical to a direct `detach`), or undefined when
 * the parametric path cannot prove equivalence and the caller must detach directly. The result is
 * shared and must not be mutated.
 */
export function parametricDetach(
  entries: TagMapNodeEntries,
  undetached: NumNode[],
  dynTag: (tag: Tag) => Tag | undefined,
  cache: ParametricPrepCache
): ParametricFold | undefined {
  cache.stats.scenarios++
  const consts = new Map<string, number>()
  let unsupported = false
  const masked = entries.map((entry) => {
    const name = paramName(entry.tag as Tag)
    if (!name) return entry
    const v = entry.value as { op?: string; ex?: unknown }
    if (v.op !== 'const' || typeof v.ex !== 'number' || consts.has(name)) {
      unsupported = true
      return entry
    }
    consts.set(name, v.ex)
    return { ...entry, value: read({ q: name }, undefined) }
  }) as TagMapNodeEntries
  if (unsupported) {
    cache.stats.fallbacks++
    return undefined
  }
  const fingerprint = jsonKey([masked, undetached])
  let group = cache.groups.get(fingerprint)
  if (group === undefined) {
    cache.stats.groupsBuilt++
    try {
      const calc = fastCompatibleCalculatorWithEntries(masked).withTag({ src: '0' })
      const nodes = detach(undetached, calc, (tag: Tag) => {
        const q = tag['q']
        if (typeof q === 'string' && q.startsWith(PARAM_PREFIX)) return { q } as Tag
        return dynTag(tag)
      })
      group = { id: cache.groups.size, nodes, params: [...readParams(nodes)].sort() }
    } catch {
      group = null
    }
    cache.groups.set(fingerprint, group)
  } else cache.stats.groupHits++
  if (!group) {
    cache.stats.fallbacks++
    return undefined
  }
  for (const p of group.params) if (!consts.has(p)) {
    cache.stats.fallbacks++
    return undefined
  }
  const foldId = `${group.id}:${group.params.map((p) => consts.get(p)).join(',')}`
  let fold = cache.folds.get(foldId)
  if (!fold) {
    const nodes = foldParams(group.nodes, consts)
    const key = 'I' + nodes.map((n) => nodeId(cache.intern, n as AnyTagFree)).join(',')
    fold = cache.canonical.get(key)
    if (!fold) cache.canonical.set(key, (fold = { nodes, key }))
    cache.folds.set(foldId, fold)
  }
  return fold
}

/** Hash-consed id; nodes shared with the group graph are keyed once per group, not per scenario. */
function nodeId(intern: ParametricPrepCache['intern'], n: AnyTagFree): number {
  const known = intern.ids.get(n)
  if (known !== undefined) return known
  const tag = (n as { tag?: unknown }).tag
  const key = [
    n.op,
    n.ex === undefined ? '' : jsonKey(n.ex),
    tag === undefined ? '' : jsonKey(tag),
    n.x.map((c) => nodeId(intern, c as AnyTagFree)).join(','),
    n.br.map((c) => nodeId(intern, c as AnyTagFree)).join(','),
  ].join('')
  let id = intern.keys.get(key)
  if (id === undefined) intern.keys.set(key, (id = intern.keys.size))
  intern.ids.set(n, id)
  return id
}

function readParams(nodes: readonly NumTagFree[]): Set<string> {
  const out = new Set<string>()
  const seen = new Set<AnyTagFree>()
  const visit = (n: AnyTagFree) => {
    if (seen.has(n)) return
    seen.add(n)
    if (n.op === 'read') {
      const q = n.tag['q']
      if (typeof q === 'string' && q.startsWith(PARAM_PREFIX)) out.add(q)
    }
    n.x.forEach((c) => visit(c as AnyTagFree))
    n.br.forEach((c) => visit(c as AnyTagFree))
  }
  nodes.forEach((n) => visit(n as AnyTagFree))
  return out
}

/** Substitute `$` parameters and fold exactly as Pando `detach` folds constant subtrees. */
export function foldParams(nodes: readonly NumTagFree[], consts: ReadonlyMap<string, number>): NumTagFree[] {
  const memo = new Map<AnyTagFree, AnyTagFree>()
  const map = (n: AnyTagFree): AnyTagFree => {
    const hit = memo.get(n)
    if (hit) return hit
    let out: AnyTagFree
    switch (n.op) {
      case 'const':
        out = n
        break
      case 'read': {
        const q = n.tag['q']
        const v = typeof q === 'string' && q.startsWith(PARAM_PREFIX) ? consts.get(q) : undefined
        if (typeof q === 'string' && q.startsWith(PARAM_PREFIX) && v === undefined) throw new Error(`Unbound parameter ${q}`)
        out = v !== undefined ? constant(v) : n
        break
      }
      case 'sum':
      case 'prod':
      case 'min':
      case 'max':
      case 'sumfrac': {
        const x = n.x.map(map) as NumTagFree[]
        out = x.every((c) => c.op === 'const')
          ? constant(calculation.arithmetic[n.op](x.map((c) => (c as { ex: number }).ex)))
          : sameChildren(x, n.x)
            ? n
            : ({ op: n.op, x, br: [] } as unknown as AnyTagFree)
        break
      }
      case 'thres':
      case 'match':
      case 'lookup': {
        const br = n.br.map(map)
        if (br.every((c) => c.op === 'const')) {
          const id = calculation.branching[n.op](br.map((c) => (c as { ex: number | string }).ex), (n as { ex?: unknown }).ex)
          out = map(n.x[id]! as AnyTagFree)
        } else {
          const x = n.x.map(map)
          out = sameChildren(x, n.x) && sameChildren(br, n.br) ? n : ({ ...n, x, br } as AnyTagFree)
        }
        break
      }
      case 'subscript': {
        const index = map(n.br[0]! as AnyTagFree)
        out = index.op === 'const'
          ? constant((n.ex as unknown as (number | string)[])[(index as { ex: number }).ex]!)
          : index === n.br[0]
            ? n
            : ({ ...n, br: [index] } as AnyTagFree)
        break
      }
      case 'custom': {
        const x = n.x.map(map)
        out = sameChildren(x, n.x) ? n : ({ ...n, x } as AnyTagFree)
        break
      }
      default:
        throw new Error(`Unexpected op in detached graph: ${(n as { op: string }).op}`)
    }
    memo.set(n, out)
    return out
  }
  return nodes.map((n) => map(n) as NumTagFree)
}

/**
 * Exact objective value of one build (weapon id, then one artifact id per slot), evaluated on the
 * unnormalized detached target node with the same read semantics as the solver (`compile`).
 * Compiled on first use, so plans that never produce a row cost nothing.
 */
export function makeValueProbe(
  node: NumTagFree,
  candidates: readonly (readonly { id: string }[])[]
): (ids: readonly string[]) => number {
  let fn: ((b: Record<string, number>[]) => number[]) | undefined
  let byId: Map<string, Record<string, number>>[] | undefined
  return (ids) => {
    fn ??= compile([node], 'q', candidates.length)
    byId ??= candidates.map((slot) => new Map(slot.map((c) => [c.id, c as unknown as Record<string, number>])))
    if (ids.length !== byId.length) return Number.NaN
    const picks: Record<string, number>[] = []
    for (let i = 0; i < ids.length; i++) {
      const pick = byId[i]!.get(ids[i]!)
      if (!pick) return Number.NaN
      picks.push(pick)
    }
    return fn(picks)[0]!
  }
}

function sameChildren(a: readonly unknown[], b: readonly unknown[]): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}
