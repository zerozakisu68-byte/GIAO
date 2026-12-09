import React from 'react'
import { isDurinReactionConditional, type LocalizedConditionalDef, type UiLocale } from '@giao/go-bridge'

/** Fixed source groups keep controls in place when their values change. */
export function groupCharacterBuffs(defs: LocalizedConditionalDef[], locale: UiLocale) {
  const isConstellation = (def: LocalizedConditionalDef) =>
    !(def.sheet === 'Durin' && isDurinReactionConditional(def.name)) &&
    ((def.minConstellation ?? 0) > 0 || def.section.startsWith('constellation'))
  return [
    { key: 'talents', title: locale === 'chs' ? '天赋与技能' : 'Talents & Skills', defs: defs.filter(d => !isConstellation(d)) },
    { key: 'constellations', title: locale === 'chs' ? '命座' : 'Constellations', defs: defs.filter(isConstellation) },
  ].filter(group => group.defs.length > 0)
}

export function BuffConditionSection({ title, children, className = '' }: {
  title: string
  children: React.ReactNode
  className?: string
}) {
  return <section aria-label={title} className={`buff-condition-section mt-4 first:mt-0 space-y-2 ${className}`}>
    <h3 className="mb-2 text-xs font-medium text-giao-text-secondary flex items-center gap-2">
      <span>{title}</span><span className="flex-1 border-t border-giao-hairline" aria-hidden="true" />
    </h3>
    {children}
  </section>
}
