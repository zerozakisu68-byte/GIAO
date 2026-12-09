import React, { useRef } from 'react'

export interface SpotlightSurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  tone?: 'teal' | 'silver'
}

export const SpotlightSurface: React.FC<SpotlightSurfaceProps> = ({
  tone = 'teal',
  className = '',
  onPointerMove,
  children,
  ...rest
}) => {
  const ref = useRef<HTMLDivElement>(null)

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current
    if (el && e.pointerType === 'mouse') {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        el.style.setProperty('--mx', `${Math.round(e.clientX - rect.left)}px`)
        el.style.setProperty('--my', `${Math.round(e.clientY - rect.top)}px`)
      }
    }
    onPointerMove?.(e)
  }

  return (
    <div
      ref={ref}
      data-spotlight-tone={tone}
      onPointerMove={handlePointerMove}
      className={`giao-spotlight ${className}`.trim()}
      {...rest}
    >
      {children}
    </div>
  )
}
