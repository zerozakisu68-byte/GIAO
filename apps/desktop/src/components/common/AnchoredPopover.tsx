import React, { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useEscapeClose } from '../../utils/useEscapeClose'

interface Props {
  open: boolean
  anchorRef: React.RefObject<HTMLElement | null>
  onClose: () => void
  label: string
  width?: number
  className?: string
  children: React.ReactNode
  id?: string
  instant?: boolean
  /** Which anchor edge the panel lines up with (default: right). */
  align?: 'left' | 'right'
}

/** Fixed portal coordinates are divided by the root CSS zoom used by AppShell. */
export function AnchoredPopover({ open, anchorRef, onClose, label, width = 300, className = '', children, id, instant = false, align = 'right' }: Props) {
  const root = useRef<HTMLDivElement>(null), close = useRef(onClose)
  close.current = onClose
  const [position, setPosition] = useState<React.CSSProperties>({ visibility: 'hidden' })
  useEscapeClose(open, () => { close.current(); anchorRef.current?.focus() })
  useLayoutEffect(() => {
    if (!open) return
    const token = {}
    const anotherOpened = (event: Event) => { if ((event as CustomEvent).detail !== token) close.current() }
    document.dispatchEvent(new CustomEvent('giao:popover-open', { detail: token }))
    document.addEventListener('giao:popover-open', anotherOpened)
    const place = () => {
      const anchor = anchorRef.current, panel = root.current
      if (!anchor || !panel) return
      const zoomText = getComputedStyle(document.documentElement).getPropertyValue('zoom') || document.documentElement.style.zoom || '1'
      const zoom = (Number.parseFloat(zoomText) / (zoomText.endsWith('%') ? 100 : 1)) || 1
      const rect = anchor.getBoundingClientRect(), gap = 8 * zoom, margin = 10
      const availableWidth = Math.max(1, (window.innerWidth - margin * 2) / zoom)
      const panelWidth = Math.min(width, availableWidth)
      const maxHeight = Math.max(1, (window.innerHeight - margin * 2) / zoom)
      const height = Math.min(panel.scrollHeight || 240, maxHeight) * zoom
      const above = window.innerHeight - rect.bottom < height + gap && rect.top > window.innerHeight - rect.bottom
      const top = above ? Math.max(margin, rect.top - gap - height) : Math.min(rect.bottom + gap, Math.max(margin, window.innerHeight - margin - height))
      const preferred = align === 'left' ? rect.left : rect.right - panelWidth * zoom
      const left = Math.max(margin, Math.min(preferred, window.innerWidth - margin - panelWidth * zoom))
      setPosition({ left: left / zoom, top: top / zoom, width: panelWidth, maxHeight, visibility: 'visible', transformOrigin: `${above ? 'bottom' : 'top'} ${align}` })
    }
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node) && !anchorRef.current?.contains(event.target as Node)) close.current()
    }
    place()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(place) : null
    if (root.current) observer?.observe(root.current)
    if (anchorRef.current) observer?.observe(anchorRef.current)
    const zoomObserver = new MutationObserver(place)
    zoomObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] })
    document.addEventListener('pointerdown', outside, true)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    const frame = requestAnimationFrame(() => {
      if (root.current && !root.current.contains(document.activeElement)) {
        root.current.focus({ preventScroll: true })
      }
    })
    return () => { cancelAnimationFrame(frame); document.removeEventListener('giao:popover-open', anotherOpened); observer?.disconnect(); zoomObserver.disconnect(); document.removeEventListener('pointerdown', outside, true); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [open, width, anchorRef, align])
  if (!open) return null
  return createPortal(<div ref={root} id={id} tabIndex={-1} role="dialog" aria-label={label} data-instant={instant} className={`giao-anchored-popover outline-none ${className}`} style={position}>{children}</div>, document.body)
}
