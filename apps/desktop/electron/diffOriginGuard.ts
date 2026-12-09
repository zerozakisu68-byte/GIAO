import type { ArtifactDiffSummary, DiffInventoryDomain } from '@giao/go-bridge'
export interface DiffOrigin {
  sourceSlotId: string
  sourceEpoch: number
  sourceInventoryEpochs: Record<DiffInventoryDomain, number>
  sourceDomains: DiffInventoryDomain[]
}
const allDomains: DiffInventoryDomain[] = ['artifacts', 'characters', 'weapons']
export function diffDomainsForImport(good: { characters?: readonly unknown[]; weapons?: readonly unknown[] }): DiffInventoryDomain[] {
  return ['artifacts', ...(good.characters?.length ? ['characters' as const] : []), ...(good.weapons?.length ? ['weapons' as const] : [])]
}
export function inventoryDomainsForChannel(channel: string): DiffInventoryDomain[] {
  if (channel === 'art:applyBuild' || channel === 'db:clearBeta') return [...allDomains]
  if (channel.startsWith('art:')) return ['artifacts']
  if (channel.startsWith('char:')) return ['characters']
  if (channel.startsWith('wep:')) return ['weapons']
  throw new Error(`Unknown inventory write channel: ${channel}`)
}

/** A -> B -> A also invalidates earlier scan/import replies. */
export class DiffOriginGuard {
  private epoch = 0
  private inventoryEpochs: Record<DiffInventoryDomain, number> = { artifacts: 0, characters: 0, weapons: 0 }
  constructor(private activeSlot: () => string) {}
  capture(domains: readonly DiffInventoryDomain[] = ['artifacts']): DiffOrigin {
    return { sourceSlotId: this.activeSlot(), sourceEpoch: this.epoch, sourceInventoryEpochs: { ...this.inventoryEpochs }, sourceDomains: [...domains] }
  }
  invalidate(domains?: readonly DiffInventoryDomain[]) {
    if (!domains) this.epoch++
    else for (const domain of new Set(domains)) this.inventoryEpochs[domain]++
  }
  assert(origin: Partial<DiffOrigin>, domains: readonly DiffInventoryDomain[] | undefined = origin.sourceDomains) {
    if (origin.sourceSlotId !== this.activeSlot() || origin.sourceEpoch !== this.epoch ||
        !domains?.length || domains.some(domain => !allDomains.includes(domain) || origin.sourceInventoryEpochs?.[domain] !== this.inventoryEpochs[domain])) {
      throw new Error('扫描或导入结果所属存档或库存已变化，请重新扫描或导入生成预览后再合并。')
    }
  }
  bind(diff: ArtifactDiffSummary, origin: DiffOrigin, domains = origin.sourceDomains): ArtifactDiffSummary {
    this.assert(origin, domains)
    return { ...diff, ...origin, sourceDomains: [...domains] }
  }
  /** Consume before the first merge write, including a partially failed merge. */
  consume(origin: Partial<DiffOrigin>, domains: readonly DiffInventoryDomain[] | undefined = origin.sourceDomains) { this.assert(origin, domains); this.invalidate() }
}

/** Fail closed even if an inventory write throws after partially changing data. */
export function guardInventoryMutation<T extends unknown[], R>(guard: DiffOriginGuard, mutate: (...args: T) => R, domains: readonly DiffInventoryDomain[] = ['artifacts']) {
  return (...args: T): R => { guard.invalidate(domains); return mutate(...args) }
}
