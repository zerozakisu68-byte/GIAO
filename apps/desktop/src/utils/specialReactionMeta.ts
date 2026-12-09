import type { FormulaTargetOption, UiLocale } from '@giao/go-bridge'

export type SpecialReactionKind =
  | 'lunarcharged'
  | 'lunarbloom'
  | 'lunarcrystallize'
  | 'stellarconduct'
  | 'stellarswirl'

export interface SpecialReactionDisplayMeta {
  variant: SpecialReactionKind
  chsBadge: string
  enBadge: string
  chsHint: string
  enHint: string
  /** In-game reaction colors */
  cardClass: string
  badgeClass: string
  textClass: string
}

const META_BY_VARIANT: Record<SpecialReactionKind, SpecialReactionDisplayMeta> = {
  lunarcharged: {
    variant: 'lunarcharged',
    chsBadge: '月感电',
    enBadge: 'Lunar-Charged',
    chsHint: '不吃元素伤 · 无视防御',
    enHint: 'Ignores DMG% & DEF',
    cardClass: 'border-giao-react-lunar-charged/50 bg-giao-react-lunar-charged-wash/10 hover:border-giao-react-lunar-charged-soft',
    badgeClass: 'bg-giao-react-lunar-charged-wash/25 text-giao-react-lunar-charged-soft border-giao-react-lunar-charged/50',
    textClass: 'text-giao-react-lunar-charged-soft',
  },
  lunarbloom: {
    variant: 'lunarbloom',
    chsBadge: '月绽放',
    enBadge: 'Lunar-Bloom',
    chsHint: '不吃元素伤 · 无视防御',
    enHint: 'Ignores DMG% & DEF',
    cardClass: 'border-giao-react-lunar-bloom/50 bg-giao-react-lunar-bloom-wash/10 hover:border-giao-react-lunar-bloom-soft',
    badgeClass: 'bg-giao-react-lunar-bloom-wash/20 text-giao-react-lunar-bloom-soft border-giao-react-lunar-bloom/50',
    textClass: 'text-giao-react-lunar-bloom-soft',
  },
  lunarcrystallize: {
    variant: 'lunarcrystallize',
    chsBadge: '月结晶',
    enBadge: 'Lunar-Crystallize',
    chsHint: '不吃岩伤杯 · 无视防御',
    enHint: 'Ignores Geo% & DEF',
    cardClass: 'border-giao-text/55 bg-giao-text/10 hover:border-white',
    badgeClass: 'bg-giao-text/20 text-white border-giao-text/50',
    textClass: 'text-white',
  },
  stellarconduct: {
    variant: 'stellarconduct',
    chsBadge: '星超导',
    enBadge: 'Stellar-Conduct',
    chsHint: '无视防御 · 吃星烁加成',
    enHint: 'Ignores DEF',
    cardClass: 'border-giao-react-stellar-conduct/50 bg-giao-react-stellar-conduct-wash/10 hover:border-giao-react-stellar-conduct-soft',
    badgeClass: 'bg-giao-react-stellar-conduct-wash/25 text-giao-react-stellar-conduct-soft border-giao-react-stellar-conduct/50',
    textClass: 'text-giao-react-stellar-conduct-soft',
  },
  stellarswirl: {
    variant: 'stellarswirl',
    chsBadge: '星扩散',
    enBadge: 'Stellar-Swirl',
    chsHint: '无视防御 · 吃星烁加成',
    enHint: 'Ignores DEF',
    cardClass: 'border-giao-react-stellar-swirl/50 bg-giao-react-stellar-swirl-wash/10 hover:border-giao-react-stellar-swirl-soft',
    badgeClass: 'bg-giao-react-stellar-swirl-wash/20 text-giao-react-stellar-swirl-soft border-giao-react-stellar-swirl/50',
    textClass: 'text-giao-react-stellar-swirl-soft',
  },
}

export function getSpecialReactionDisplayMeta(
  metadata: FormulaTargetOption['specialReaction'],
  constellation = Infinity
): SpecialReactionDisplayMeta | null {
  if (!metadata || constellation < (metadata.minConstellation ?? 0)) return null
  return META_BY_VARIANT[metadata.variant]
}

export function formatSpecialReactionBadgeText(
  meta: SpecialReactionDisplayMeta,
  locale: UiLocale,
  withHint = false
): string {
  if (locale === 'chs') {
    return withHint ? `${meta.chsBadge} · ${meta.chsHint}` : meta.chsBadge
  }
  return withHint ? `${meta.enBadge} · ${meta.enHint}` : meta.enBadge
}
