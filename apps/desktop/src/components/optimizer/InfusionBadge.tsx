import { Droplets, Flame, Leaf, Mountain, Snowflake, Wind, Zap, type LucideIcon } from 'lucide-react'
import type { ElementKey, UiLocale } from '@giao/go-bridge'
import { ELEMENT_META } from '../pickers/CharacterPickerModal'

const INFUSION_ICON: Record<ElementKey, LucideIcon> = {
  pyro: Flame,
  hydro: Droplets,
  electro: Zap,
  cryo: Snowflake,
  anemo: Wind,
  geo: Mountain,
  dendro: Leaf,
}

interface InfusionBadgeProps {
  element: ElementKey
  locale: UiLocale
  /** Override default "火附魔 / Pyro Infusion" label */
  label?: string
  className?: string
}

/** Compact infusion chip colored by ELEMENT_META badge tokens. */
export function InfusionBadge({ element, locale, label, className = '' }: InfusionBadgeProps) {
  const meta = ELEMENT_META[element]
  const Icon = INFUSION_ICON[element]
  const text =
    label ??
    (locale === 'chs'
      ? `${meta?.chs ?? element}附魔`
      : `${meta?.en ?? element} Infusion`)

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-xs font-medium ${meta?.badge ?? 'bg-giao-input text-giao-text-secondary border-giao-hairline'} ${className}`}
    >
      <Icon className="h-3 w-3 shrink-0" />
      {text}
    </span>
  )
}
