import React from 'react'
import type { ElementKey, LocalizedConditionalDef, UiLocale } from '@giao/go-bridge'
import { ELEMENT_META } from '../pickers/CharacterPickerModal'

const ELEMENT_ORDER: ElementKey[] = ['pyro', 'hydro', 'electro', 'cryo', 'anemo', 'geo', 'dendro']
const ELEMENT_CHIP_STYLE: Record<ElementKey, string> = {
  pyro: 'bg-giao-pyro/18 border-giao-pyro text-giao-pyro-soft',
  hydro: 'bg-giao-hydro/18 border-giao-hydro text-giao-hydro-soft',
  electro: 'bg-giao-electro/18 border-giao-electro text-giao-electro-soft',
  cryo: 'bg-giao-cryo/18 border-giao-cryo text-giao-cryo-soft',
  anemo: 'bg-giao-anemo/18 border-giao-anemo text-giao-anemo-soft',
  geo: 'bg-giao-geo/18 border-giao-geo text-giao-geo-soft',
  dendro: 'bg-giao-dendro/18 border-giao-dendro text-giao-dendro-soft',
}

export interface ElementCondGroup {
  id: string
  sheet: string
  titleChs: string
  titleEn: string
  primaryByEle: Partial<Record<ElementKey, LocalizedConditionalDef>>
  nightsoulByEle?: Partial<Record<ElementKey, LocalizedConditionalDef>>
  consumedKeys: Set<string>
}

export function groupElementConditionals(defs: LocalizedConditionalDef[]): {
  groups: ElementCondGroup[]
  ungrouped: LocalizedConditionalDef[]
} {
  const bySheet = new Map<string, LocalizedConditionalDef[]>()
  for (const d of defs) {
    const arr = bySheet.get(d.sheet) ?? []
    arr.push(d)
    bySheet.set(d.sheet, arr)
  }

  const groups: ElementCondGroup[] = []
  const consumed = new Set<string>()

  for (const [sheet, sheetDefs] of bySheet.entries()) {
    if (sheet === 'ScrollOfTheHeroOfCinderCity') {
      const reactByEle: Partial<Record<ElementKey, LocalizedConditionalDef>> = {}
      const nightsoulByEle: Partial<Record<ElementKey, LocalizedConditionalDef>> = {}
      const keys = new Set<string>()
      for (const d of sheetDefs) {
        const mReact = d.name.match(/^react_([a-z]+)$/i)
        if (mReact) {
          const ele = mReact[1]!.toLowerCase() as ElementKey
          if (ELEMENT_ORDER.includes(ele)) {
            reactByEle[ele] = d
            keys.add(`${d.sheet}:${d.name}`)
          }
        }
        const mNs = d.name.match(/^nightsoul_([a-z]+)$/i)
        if (mNs) {
          const ele = mNs[1]!.toLowerCase() as ElementKey
          if (ELEMENT_ORDER.includes(ele)) {
            nightsoulByEle[ele] = d
            keys.add(`${d.sheet}:${d.name}`)
          }
        }
      }
      if (Object.keys(reactByEle).length >= 4) {
        for (const k of keys) consumed.add(k)
        groups.push({
          id: `${sheet}:scroll`,
          sheet,
          titleChs: '烬城勇者绘卷 4件套 · 触发对应元素反应 (+12% / 夜魂+28%)',
          titleEn: 'Scroll of Cinder City 4pc · Element Reaction (+12% / Nightsoul +28%)',
          primaryByEle: reactByEle,
          nightsoulByEle,
          consumedKeys: keys,
        })
        continue
      }
    }

    // Generic element-suffixed bool conditionals on the same sheet (>= 4 elements)
    const buckets = new Map<string, Partial<Record<ElementKey, LocalizedConditionalDef>>>()
    for (const d of sheetDefs) {
      if (d.type !== 'bool') continue
      const m = d.name.match(/^(.*?)(?:_|-)?(pyro|hydro|electro|cryo|anemo|geo|dendro)$/i)
      if (!m) continue
      const prefix = m[1] || 'ele'
      const ele = m[2]!.toLowerCase() as ElementKey
      const map = buckets.get(prefix) ?? {}
      map[ele] = d
      buckets.set(prefix, map)
    }

    for (const [prefix, map] of buckets.entries()) {
      const entries = Object.values(map).filter((x): x is LocalizedConditionalDef => Boolean(x))
      if (entries.length >= 4) {
        const keys = new Set(entries.map((e) => `${e.sheet}:${e.name}`))
        for (const k of keys) consumed.add(k)
        const first = entries[0]!
        groups.push({
          id: `${sheet}:${prefix}`,
          sheet,
          titleChs: first.sectionTitle?.chs || '触发对应元素反应效果',
          titleEn: first.sectionTitle?.en || 'Elemental Trigger',
          primaryByEle: map,
          consumedKeys: keys,
        })
      }
    }
  }

  return {
    groups,
    ungrouped: defs.filter((d) => !consumed.has(`${d.sheet}:${d.name}`)),
  }
}

interface ElementCondGroupCardProps {
  group: ElementCondGroup
  locale: UiLocale
  sourceBadge?: string
  getValue: (sheet: string, name: string) => number | string | undefined
  onChange: (sheet: string, name: string, value: number | string | undefined) => void
}

export const ElementCondGroupCard: React.FC<ElementCondGroupCardProps> = ({
  group,
  locale,
  sourceBadge,
  getValue,
  onChange,
}) => {
  const isOn = (def: LocalizedConditionalDef | undefined) =>
    Boolean(def && Number(getValue(def.sheet, def.name) ?? 0) > 0)

  const activePrimaryEles = ELEMENT_ORDER.filter((ele) => isOn(group.primaryByEle[ele]))

  return (
    <div data-buff-filter-item data-buff-active={activePrimaryEles.length > 0}
      className={`rounded-xl border p-2.5 space-y-2 ${
        activePrimaryEles.length > 0
          ? 'border-giao-hairline-strong bg-giao-silver/4'
          : 'border-giao-hairline bg-giao-panel/70'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="text-xs font-medium text-giao-text-secondary leading-snug">
          {locale === 'chs' ? group.titleChs : group.titleEn}
        </div>
        {sourceBadge && (
          <span className="px-1.5 py-0.5 rounded bg-giao-input border border-giao-hairline-strong text-xs text-giao-text-secondary shrink-0">
            {sourceBadge}
          </span>
        )}
      </div>

      <div className="buff-element-options flex flex-wrap gap-1.5">
        {ELEMENT_ORDER.map((ele) => {
          const def = group.primaryByEle[ele]
          if (!def) return null
          const on = isOn(def)
          return (
            <button
              key={ele}
              type="button"
              onClick={() => {
                const next = on ? 0 : 1
                onChange(def.sheet, def.name, next)
                // If turning OFF primary reaction, also clear linked nightsoul toggle
                if (!next && group.nightsoulByEle?.[ele]) {
                  onChange(def.sheet, group.nightsoulByEle[ele]!.name, 0)
                }
              }}
              className={`px-2 py-1 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                on
                  ? ELEMENT_CHIP_STYLE[ele]
                  : 'border-giao-hairline-strong/80 bg-giao-canvas/70 text-giao-text-muted hover:text-giao-text-secondary'
              }`}
            >
              {ELEMENT_META[ele][locale]}
            </button>
          )
        })}
      </div>

      {group.nightsoulByEle && activePrimaryEles.length > 0 && (
        <div className="pt-1.5 border-t border-giao-hairline/80 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-giao-silver font-medium">
            {locale === 'chs' ? '夜魂加持 (+28%):' : 'Nightsoul (+28%):'}
          </span>
          {activePrimaryEles.map((ele) => {
            const nsDef = group.nightsoulByEle?.[ele]
            if (!nsDef) return null
            const nsOn = isOn(nsDef)
            return (
              <button
                key={`ns_${ele}`}
                type="button"
                onClick={() => onChange(nsDef.sheet, nsDef.name, nsOn ? 0 : 1)}
                className={`px-2 py-0.5 rounded-md border text-xs font-medium cursor-pointer transition-colors ${
                  nsOn
                    ? ELEMENT_CHIP_STYLE[ele]
                    : 'border-giao-hairline-strong bg-giao-canvas/80 text-giao-text-muted hover:text-giao-text-secondary'
                }`}
              >
                {ELEMENT_META[ele][locale]} {nsOn ? '✓' : ''}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
