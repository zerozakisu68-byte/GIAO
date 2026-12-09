import type { Tag } from '@genshin-optimizer/gi/formula'
import { entries } from '../../../../vendor/genshin-optimizer/libs/gi/formula/src/data'

/** Listing visibility and numerical formulas are separate upstream. Only project
 * character unlock requirements here: a selectable elemental/trigger variant is
 * still evaluated as that variant, without treating every UI visibility toggle
 * as an additional damage switch. Keep this before special-reaction dispatch. */
interface Node {
  op: string
  ex?: unknown
  tag?: { qt?: string; q?: string; sheet?: string; name?: string; et?: string }
  x?: readonly Node[]
  br?: readonly Node[]
}
const listings = new Map<string, Node[]>()
function hasUnlock(node: Node): boolean {
  return (node.op === 'read' && node.tag?.qt === 'char' &&
    (node.tag.q === 'constellation' || node.tag.q === 'ascension')) ||
    [...node.x ?? [], ...node.br ?? []].some(hasUnlock)
}
for (const entry of entries) {
  const node = entry.value as Node
  if (entry.tag.et !== 'own' || entry.tag.qt !== 'listing' || !['dmg','heal','shield'].includes(node.tag?.q ?? '') || !node.tag?.name || !hasUnlock(node)) continue
  const key = `${entry.tag.sheet}:${node.tag.name}:${node.tag.q}`
  listings.set(key, [...listings.get(key) ?? [], node])
}

/** Unknown inputs are deliberate: Buff/element/contact controls are not unlocks.
 * Preserve known zero products, nested gates and inverse gates (Yae tier 1),
 * instead of guessing minimum constellation from a formula's name. */
function numeric(node: Node | undefined, constellation: number, ascension: number): number | undefined {
  if (!node) return undefined
  if (node.op === 'const') return typeof node.ex === 'number' ? node.ex : undefined
  if (node.op === 'read') return node.tag?.qt === 'char'
    ? node.tag.q === 'constellation' ? constellation : node.tag.q === 'ascension' ? ascension : undefined
    : undefined
  if (node.op === 'tag') return numeric(node.x?.[0], constellation, ascension)
  if (node.op === 'thres') {
    const [a, b] = (node.br ?? []).map(n => numeric(n, constellation, ascension))
    if (a !== undefined && b !== undefined) return numeric(node.x?.[a >= b ? 0 : 1], constellation, ascension)
    const [yes, no] = (node.x ?? []).map(n => numeric(n, constellation, ascension))
    return yes === no ? yes : undefined
  }
  if (node.op === 'subscript') {
    const i = numeric(node.br?.[0], constellation, ascension)
    const value = i !== undefined && Array.isArray(node.ex) ? node.ex[i] : undefined
    return typeof value === 'number' ? value : undefined
  }
  const values = (node.x ?? []).map(n => numeric(n, constellation, ascension))
  if (node.op === 'prod' && values.includes(0)) return 0
  if (values.some(n => n === undefined)) return undefined
  if (node.op === 'prod') return (values as number[]).reduce((a, b) => a * b, 1)
  if (node.op === 'sum') return (values as number[]).reduce((a, b) => a + b, 0)
  return undefined
}
function visible(node: Node, constellation: number, ascension: number): boolean {
  if (node.op === 'tag') return node.x?.[0] ? visible(node.x[0], constellation, ascension) : true
  if (node.op === 'const') return Boolean(node.ex)
  if (node.op === 'thres') {
    const [a, b] = (node.br ?? []).map(n => numeric(n, constellation, ascension))
    if (a !== undefined && b !== undefined) return node.x?.[a >= b ? 0 : 1] ? visible(node.x[a >= b ? 0 : 1]!, constellation, ascension) : false
    return (node.x ?? []).some(n => visible(n, constellation, ascension))
  }
  const n = numeric(node, constellation, ascension)
  return n === undefined || n !== 0
}

// Existing attack variants keep their base attack below the upgrade. Independent
// follow-up attacks never use this fallback. The fallback tag comes from the
// caller, retaining element, amplification and per-frame preset context.
const baseVariants: Record<string, string> = {
  'Mualani:c1': 'skill_surgingDmg',
  'Diluc:c4_second': 'skill_second', 'Diluc:c4_third': 'skill_third',
  'Amber:c2': 'skill', 'Klee:a1_charged': 'charged',
  'Wriothesley:charged_rebuke': 'charged',
}
export function resolveUnlockedFormulaTarget(target: Tag, constellation: number, ascension: number): Tag | null {
  if (target.qt !== 'formula' || !['dmg','heal','shield'].includes(target.q ?? '') || !target.name || !target.sheet) return target
  const key = `${target.sheet}:${target.name}`, conditions = listings.get(`${key}:${target.q}`)
  if (!conditions || conditions.some(node => visible(node, constellation, ascension))) return target
  const fallback = baseVariants[key] ?? (target.sheet === 'Varka' && /^c1_(fourWind|azure)/.test(target.name)
    ? target.name.replace(/^c1_/, 'skill_') : undefined)
  return fallback ? { ...target, name: fallback as Tag['name'] } : null
}
