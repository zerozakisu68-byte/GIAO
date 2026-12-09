import React, { useEffect, useRef, useState } from 'react'

export interface RollingNumberProps {
  value: number | null | undefined
  format?: (value: number) => string
  fallback?: string
  className?: string
}

const defaultFormat = (v: number): string => Math.round(v).toLocaleString()

export const RollingNumber: React.FC<RollingNumberProps> = ({
  value,
  format = defaultFormat,
  fallback = '—',
  className = '',
}) => {
  const prevRef = useRef<number | null | undefined>(value)
  const mountedRef = useRef(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [rollState, setRollState] = useState<{
    dir: 'up' | 'down' | null
    tick: 'a' | 'b'
  }>({ dir: null, tick: 'a' })

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true
      prevRef.current = value
      return
    }
    const prev = prevRef.current
    prevRef.current = value

    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      typeof prev !== 'number' ||
      !Number.isFinite(prev) ||
      value === prev
    ) {
      return
    }

    const dir = value > prev ? 'up' : 'down'
    setRollState((s) => ({ dir, tick: s.tick === 'a' ? 'b' : 'a' }))
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      setRollState((s) => ({ ...s, dir: null }))
    }, 200)
  }, [value])

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  const display =
    typeof value === 'number' && Number.isFinite(value) ? format(value) : fallback

  return (
    <span
      className={`giao-num giao-rolling-num ${className}`.trim()}
      data-rolling={rollState.dir ?? undefined}
      data-rolling-tick={rollState.dir ? rollState.tick : undefined}
    >
      {display}
    </span>
  )
}
