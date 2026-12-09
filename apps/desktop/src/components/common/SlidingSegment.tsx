import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

export interface SlidingSegmentItem<T extends string = string> {
  id: T
  label: React.ReactNode
  badge?: React.ReactNode
  disabled?: boolean
  title?: string
  ariaLabel?: string
}

export interface SlidingSegmentProps<T extends string = string> {
  items: readonly SlidingSegmentItem<T>[]
  value: T
  onChange: (value: T) => void
  role?: 'tablist' | 'radiogroup' | 'group'
  ariaLabel?: string
  tone?: 'chrome' | 'teal'
  size?: 'sm' | 'md'
  fullWidth?: boolean
  className?: string
  itemClassName?: string
}

export function SlidingSegment<T extends string = string>({
  items,
  value,
  onChange,
  role = 'tablist',
  ariaLabel,
  tone = 'chrome',
  size = 'md',
  fullWidth = false,
  className = '',
  itemClassName = '',
}: SlidingSegmentProps<T>) {
  const trackRef = useRef<HTMLDivElement>(null)
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [geom, setGeom] = useState<{ left: number; width: number; measured: boolean; ready: boolean }>({
    left: 0,
    width: 0,
    measured: false,
    ready: false,
  })

  const measure = useCallback(() => {
    const track = trackRef.current
    const activeEl = buttonRefs.current[value]
    if (!track || !activeEl) return
    const width = activeEl.offsetWidth
    const left = activeEl.offsetLeft
    if (width <= 0) {
      setGeom((g) => (g.measured ? { ...g, measured: false } : g))
      return
    }
    setGeom((g) => {
      if (g.measured && g.left === left && g.width === width) return g
      return { left, width, measured: true, ready: g.measured ? true : g.ready }
    })
  }, [value])

  useLayoutEffect(() => {
    measure()
  }, [measure, items])

  useEffect(() => {
    if (!geom.measured || geom.ready) return
    const id = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame(() => setGeom((g) => ({ ...g, ready: true })))
      : setTimeout(() => setGeom((g) => ({ ...g, ready: true })), 0)
    return () => {
      if (typeof cancelAnimationFrame === 'function' && typeof id === 'number') {
        cancelAnimationFrame(id)
      } else {
        clearTimeout(id as ReturnType<typeof setTimeout>)
      }
    }
  }, [geom.measured, geom.ready])

  useEffect(() => {
    const track = trackRef.current
    if (!track || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => measure())
    ro.observe(track)
    Object.values(buttonRefs.current).forEach((el) => {
      if (el) ro.observe(el)
    })
    return () => ro.disconnect()
  }, [measure, items])

  const padCls =
    size === 'sm'
      ? 'min-h-[26px] px-2.5 py-1 text-xs'
      : 'min-h-[30px] px-3 py-1 text-xs'

  return (
    <div
      ref={trackRef}
      role={role}
      aria-label={ariaLabel}
      data-measured={geom.measured ? 'true' : 'false'}
      data-ready={geom.ready ? 'true' : 'false'}
      className={`giao-sliding-track ${fullWidth ? 'w-full' : ''} ${className}`.trim()}
    >
      <span
        aria-hidden="true"
        data-tone={tone}
        className="giao-sliding-thumb"
        style={{
          width: geom.width > 0 ? `${geom.width}px` : '0px',
          transform: `translate3d(${geom.left}px, 0, 0)`,
        }}
      />
      {items.map((item) => {
        const active = item.id === value
        const itemRole = role === 'tablist' ? 'tab' : role === 'radiogroup' ? 'radio' : undefined
        const ariaSelection =
          role === 'tablist'
            ? { 'aria-selected': active }
            : role === 'radiogroup'
              ? { 'aria-checked': active }
              : { 'aria-pressed': active }

        return (
          <button
            key={item.id}
            ref={(el) => {
              buttonRefs.current[item.id] = el
            }}
            type="button"
            role={itemRole}
            disabled={item.disabled}
            title={item.title}
            aria-label={item.ariaLabel}
            data-active={active ? 'true' : 'false'}
            data-tone={tone}
            onClick={() => {
              if (!item.disabled) onChange(item.id)
            }}
            className={`giao-sliding-item giao-press ${padCls} ${fullWidth ? 'flex-1' : ''} ${item.disabled ? 'opacity-45 cursor-not-allowed' : ''} ${itemClassName}`.trim()}
            {...ariaSelection}
          >
            {item.label}
            {item.badge}
          </button>
        )
      })}
    </div>
  )
}
