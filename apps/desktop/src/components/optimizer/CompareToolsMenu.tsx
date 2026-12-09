import React, { useEffect, useId, useRef, useState } from 'react'
import { ArrowLeftRight, ChevronDown, ChevronRight, Coins, Info, SlidersHorizontal, Swords } from 'lucide-react'
import { AnchoredPopover } from '../common/AnchoredPopover'

/** A disclosure menu closes on outside pointer, Escape and a successful choice. */
export function CompareToolsMenu({ label, caption, children }: { label: string; /** e.g. 基于方案 #1: which build every tool starts from */ caption?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null), id = useId()
  const keyboardOpen = useRef(false)
  useEffect(() => {
    if (!open) return
    const frame = requestAnimationFrame(() => document.getElementById(id)?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus())
    return () => cancelAnimationFrame(frame)
  }, [open, id])
  return <div className="relative">
    <button ref={trigger} type="button" aria-expanded={open} aria-haspopup="dialog" aria-controls={open ? id : undefined} onKeyDown={event => { if (['ArrowDown', 'Enter', ' '].includes(event.key)) { keyboardOpen.current = true; if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true) } } }} onClick={event => { if (event.detail > 0) keyboardOpen.current = false; setOpen(v => !v) }} className="giao-compare-trigger giao-press cursor-pointer rounded-lg border border-giao-hairline-strong px-3 py-2 text-[13px] text-giao-text-secondary hover:bg-giao-card-hover"><SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />{label}<ChevronDown className="w-3.5 h-3.5" aria-hidden="true" /></button>
    <AnchoredPopover open={open} anchorRef={trigger} onClose={() => setOpen(false)} label={label} width={280} id={id} instant={keyboardOpen.current} className="giao-compare-popover"><div onKeyDown={event => {
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
      const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
      if (!buttons.length) return
      event.preventDefault()
      const current = buttons.indexOf(document.activeElement as HTMLButtonElement)
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
      buttons[next]?.focus()
    }} onClick={event => {
      const button = (event.target as Element).closest('button')
      if (button && !button.disabled) setOpen(false)
    }} className="result-compare-tools">{caption && <div className="giao-toolbar-heading"><span>{caption}</span></div>}{children}</div></AnchoredPopover>
  </div>
}

export function CompareToolItem({ kind, label, description, onClick, disabled }: { kind: 'sets' | 'conditions' | 'investment' | 'mainStats' | 'weapon'; label: string; description: string; onClick: () => void; disabled?: boolean }) {
  const Icon = { sets: ArrowLeftRight, conditions: Info, investment: Coins, mainStats: SlidersHorizontal, weapon: Swords }[kind]
  const id = useId()
  return <button type="button" className="giao-compare-item" aria-label={label} aria-describedby={id} onClick={onClick} disabled={disabled}>
    <Icon className="w-4 h-4 text-giao-text-muted shrink-0" aria-hidden="true" />
    <span className="min-w-0"><span className="block text-[13px] font-medium text-giao-text">{label}</span><span id={id} className="block mt-0.5 text-xs text-giao-text-muted leading-relaxed">{description}</span></span>
    <ChevronRight className="w-3 h-3 text-giao-text-muted ml-auto shrink-0" aria-hidden="true" />
  </button>
}
