import type { LocalizedConditionalDef } from './CondCatalog'

export interface ConditionalOwner { key: string; constellation: number; ascension: number }
// Bounds taken from GO character sheets and skillParam, kept browser-safe.
export function conditionalMaximum(sheet: string, name: string, owner: ConditionalOwner): number | undefined {
  if (sheet !== owner.key) return undefined
  const c = owner.constellation, a = owner.ascension
  switch (`${sheet}:${name}`) {
    case 'Alyosha:skillPrecision': return c >= 6 ? 2 : 1
    case 'Yanfei:p1Seals': return c >= 6 ? 4 : 3
    case 'KamisatoAyato:skillStacks': return c >= 2 ? 5 : 4
    case 'Nefer:burstVeilsAbsorbed':
    case 'Nefer:a1VeilStacks': return c >= 2 ? 5 : 3
    case 'Mitya:skillDetonation':
    case 'Mitya:a1Beacons': return c >= 1 ? 5 : 4
    case 'Odette:a1TeamSplendor': return a < 1 ? 0 : c >= 1 ? 6 : 4
    case 'Furina:burstFanfare': return c >= 1 ? 400 : 300
    case 'Ifa:a1Essentials': return a < 1 ? 0 : c >= 2 ? 200 : 150
    case 'Linnea:c1LumiStacks': return c < 1 ? 0 : c >= 6 ? 10 : 5
    case 'Lohen:willConsumed': return c >= 1 ? 300 : 100
    case 'Mika:a1DetectorStacks': return a < 1 ? 0 : 3 + Number(a >= 4) + Number(c >= 6)
    case 'Skirk:burstSerpentOver': return c >= 2 ? 22 : 12
    case 'Valeriy:a4Momentum': return a < 4 ? 0 : c >= 4 ? 130 : 100
    default: return undefined
  }
}

export function clampConditionalValue(sheet: string, name: string, value: number | string, owner: ConditionalOwner): number | string {
  const max = conditionalMaximum(sheet, name, owner)
  const numeric = Number(value)
  if (max === undefined || !Number.isFinite(numeric) || value === '') return value
  const clamped = Math.max(0, Math.min(max, Math.floor(numeric)))
  return clamped === numeric ? value : typeof value === 'string' ? String(clamped) : clamped
}

export function limitConditionalDef(def: LocalizedConditionalDef, owner?: ConditionalOwner): LocalizedConditionalDef {
  if (!owner) return def
  const max = conditionalMaximum(def.sheet, def.name, owner)
  if (max === undefined) return def
  return { ...def, max, ...(def.type === 'list' ? { list: def.list?.filter(v => !Number.isFinite(Number(v)) || Number(v) <= max) } : {}) }
}

export function normalizeConditionalInputs<T extends { src: string; sheet: string; name: string; value: number | string }>(
  conditions: readonly T[], owners: readonly ConditionalOwner[]
): T[] {
  return conditions.map(cond => {
    const owner = cond.src === 'all' ? undefined : owners[Number(cond.src)]
    return owner ? { ...cond, value: clampConditionalValue(cond.sheet, cond.name, cond.value, owner) } : cond
  })
}
