// GO sheets/Reaction.tsx: polestarStacks, explicitly selected for the active character.
export const STELLAR_FIELD_PROVIDERS = new Set<string>([
  'Alyosha', 'Beidou', 'Cyno', 'Diona', 'Mitya', 'Odette', 'Qiqi',
  'Sandrone', 'TravelerCryo', 'Valeriy', 'Wriothesley', 'YaeMiko', 'Danica', 'Anastasya',
])
export type StellarFieldMemberInput = string | { key: string; ascension?: number }

function memberKey(m: StellarFieldMemberInput): string {
  return typeof m === 'string' ? m : m.key
}

export function hasStellarFieldProvider(members: readonly StellarFieldMemberInput[]): boolean {
  return members.some(m => STELLAR_FIELD_PROVIDERS.has(memberKey(m)))
}

export function hasAnastasyaStellarFieldBonus(members: readonly StellarFieldMemberInput[]): boolean {
  return members.some(m =>
    typeof m === 'string'
      ? m === 'Anastasya'
      : m.key === 'Anastasya' && (m.ascension ?? 6) >= 4
  )
}

export function resolveStellarField(members: readonly StellarFieldMemberInput[], conditions: readonly {
  src: string; sheet: string; name: string; value: number | string
}[] = []) {
  const get = (name: string) => conditions.find(c => c.src === 'all' && c.sheet === 'reaction' && c.name === name)?.value
  const active = hasStellarFieldProvider(members) && ['1', 'on', 'true'].includes(String(get('polestarActive')))
  const raw = Number(get('polestarStacks') ?? 0)
  const stacks = Math.max(0, Math.min(12, Math.floor(Number.isFinite(raw) ? raw : 0)))
  const bonusStacks = hasAnastasyaStellarFieldBonus(members) ? 1 : 0
  const effectiveStacks = active ? Math.min(12, stacks + bonusStacks) : stacks
  return {
    active,
    stacks,
    bonusStacks,
    effectiveStacks,
    multiplier: active && effectiveStacks > 0 ? .4 + .05 * effectiveStacks : 0,
    elementalBonus: active ? effectiveStacks === 0 ? .2 : .28 + .01 * effectiveStacks : 0,
  }
}
