import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Info, X } from 'lucide-react'
import type { UiLocale } from '@giao/go-bridge'
import type { GainExplanation } from '../../utils/investmentExplanation'
import { useEscapeClose } from '../../utils/useEscapeClose'

export function InvestmentGainExplanation({ explanation, label, targetLabel, locale }: {
  explanation: GainExplanation; label: string; targetLabel: string; locale: UiLocale
}) {
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState({ top: 0, left: 0, width: 360 })
  const button = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null), id = useId()
  const chs = locale === 'chs'
  const close = (restore = false) => { setOpen(false); if (restore) button.current?.focus({ preventScroll: true }) }
  useEscapeClose(open, () => close(true))
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const rect = button.current?.getBoundingClientRect()
      if (!rect) return
      const width = Math.min(360, window.innerWidth - 24)
      const height = panel.current?.getBoundingClientRect().height ?? 220
      const top = rect.bottom + 8 + height <= window.innerHeight - 12 ? rect.bottom + 8 : Math.max(12, rect.top - height - 8)
      const left = Math.max(12, Math.min(rect.left - 100, window.innerWidth - width - 12))
      setPosition(previous => previous.width === width && previous.top === top && previous.left === left ? previous : { width, top, left })
    }
    place()
    panel.current?.focus({ preventScroll: true })
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place)
    if (panel.current) observer?.observe(panel.current)
    return () => { observer?.disconnect(); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [open])
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Node && !button.current?.contains(e.target) && !panel.current?.contains(e.target)) close()
    }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [open])
  return <>
    <button ref={button} type="button" className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-giao-text-muted hover:text-giao-accent hover:bg-giao-card-hover focus-visible:outline-2 focus-visible:outline-giao-accent focus-visible:outline-offset-2 cursor-pointer"
      aria-label={chs ? `查看${label}提升原因` : `Explain ${label} gain`} aria-expanded={open} aria-haspopup="dialog" aria-controls={open ? id : undefined}
      onClick={() => setOpen(v => !v)}><Info className="w-3.5 h-3.5" /></button>
    {open && createPortal(<div ref={panel} id={id} role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} tabIndex={-1}
      className="fixed z-[80] max-h-[calc(100vh-24px)] overflow-y-auto rounded-xl border border-giao-hairline-strong bg-giao-card px-3.5 py-3 text-xs leading-relaxed text-giao-text text-left font-sans font-normal shadow-lg focus:outline-none" style={position}>
      <div className="flex items-start gap-3 justify-between mb-2"><strong id={`${id}-title`} className="text-[13px] font-medium">{label} · {chs ? '提升原因' : 'Gain explanation'}</strong>
        <button type="button" className="shrink-0 w-7 h-7 -mr-1 -mt-1 inline-flex items-center justify-center rounded-lg text-giao-text-muted hover:bg-giao-card-hover hover:text-giao-text focus-visible:outline-2 focus-visible:outline-giao-accent cursor-pointer" aria-label={chs ? '关闭提升原因' : 'Close gain explanation'} onClick={() => close(true)}><X className="w-3.5 h-3.5" /></button></div>
      <p className="text-giao-accent mb-2">{explanation.title}</p><p>{explanation.body}</p>
      {explanation.checks?.length ? <ul className="list-disc pl-4 mt-2 space-y-1">{explanation.checks.map((text,i)=><li key={i}>{text}</li>)}</ul> : null}
      <p className="mt-3 pt-2 border-t border-giao-hairline text-giao-text-muted">{chs ? '本次目标：' : 'Target: '}{targetLabel}</p>
    </div>, document.body)}
  </>
}
