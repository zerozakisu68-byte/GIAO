import React, { useLayoutEffect, useRef, useState } from 'react'
import type { UiLocale } from '@giao/go-bridge'

/** Display-only filtering keeps each control mounted and never changes its value. */
export function TeamBuffFilter({ identityKey, locale, children }: { identityKey: string; locale: UiLocale; children: React.ReactNode }) {
  const [activeOnly, setActiveOnly] = useState(false), [counts, setCounts] = useState({ total: 0, active: 0 })
  const body = useRef<HTMLDivElement>(null), chs = locale === 'chs'
  useLayoutEffect(() => {
    setActiveOnly(false)
    const update = () => {
      const items = Array.from(body.current?.querySelectorAll<HTMLElement>('[data-buff-filter-item]') ?? [])
      const next = { total: items.length, active: items.filter(item => item.dataset.buffActive === 'true').length }
      setCounts(previous => previous.total === next.total && previous.active === next.active ? previous : next)
    }
    update()
    const observer = new MutationObserver(update)
    if (body.current) observer.observe(body.current, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-buff-active'] })
    return () => observer.disconnect()
  }, [identityKey])
  return <section className="team-buff-filter" data-buff-view={activeOnly ? 'active' : 'all'} aria-label={chs ? '团队Buff条件' : 'Team buff conditions'}>
    <div className="team-buff-filter-toolbar"><div role="group" aria-label={chs ? '条件显示范围' : 'Visible conditions'}>
      <button type="button" aria-pressed={!activeOnly} onClick={() => { document.dispatchEvent(new CustomEvent('giao:popover-open')); setActiveOnly(false) }}>{chs ? '全部' : 'All'}</button>
      <button type="button" aria-pressed={activeOnly} onClick={() => { document.dispatchEvent(new CustomEvent('giao:popover-open')); setActiveOnly(true) }}>{chs ? '仅已开启' : 'Enabled only'}</button>
    </div><span className="giao-num">{chs ? `已开启 ${counts.active}/${counts.total}` : `Enabled ${counts.active}/${counts.total}`}</span></div>
    <div ref={body} hidden={activeOnly && counts.active === 0} className="team-buff-filter-content">{children}</div>
    {activeOnly && counts.active === 0 && <p role="status" className="team-buff-filter-empty">{chs ? '当前没有已开启的手动条件。切回「全部」可选择触发条件。' : 'No manual conditions enabled. Switch to All to choose conditions.'}</p>}
  </section>
}
