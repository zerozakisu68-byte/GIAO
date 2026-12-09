import type React from 'react'
import type { ElementKey } from '@giao/go-bridge'

/**
 * Desaturated metallic elemental RGB triples tuned for AMG F1 dark charcoal surfaces.
 * Used exclusively for ultra-subtle light refraction washes (5–10% opacity) and 6px indicator dots.
 */
export const ELEMENT_RGB: Record<ElementKey, string> = {
  pyro: '238 96 88',
  hydro: '72 172 238',
  electro: '164 118 242',
  cryo: '104 208 228',
  anemo: '56 212 186',
  geo: '226 178 72',
  dendro: '92 204 110',
}

export function getElementRgb(element?: ElementKey | string | null): string {
  if (!element) return '0 210 190'
  return ELEMENT_RGB[element as ElementKey] ?? '0 210 190'
}

export function elementWashStyle(element?: ElementKey | string | null): React.CSSProperties {
  return { '--el-rgb': getElementRgb(element) } as React.CSSProperties
}

export function elementDotStyle(element?: ElementKey | string | null): React.CSSProperties {
  const rgb = getElementRgb(element)
  return {
    backgroundColor: `rgb(${rgb})`,
    boxShadow: `0 0 0 2px rgb(${rgb} / 0.22)`,
  }
}
