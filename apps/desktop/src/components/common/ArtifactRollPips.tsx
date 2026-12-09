import React from 'react'

export interface ArtifactRollPipsProps {
  /** Total roll count including initial roll (typically 1–6). */
  rolls: number
  /** Whether this substat counts toward the active useful RV set. */
  useful?: boolean
  /** Maximum slots shown in the calibrated pip track (default 6). */
  maxSlots?: number
  className?: string
  /** Hover text; defaults to the bare count. Pass "" for a decorative sample (legend). */
  title?: string
}

/**
 * Zero-animation calibrated roll-pip gauge for high-density artifact grids.
 * Renders a 6-slot micro-bar track (lit bars = actual roll count) paired with
 * a compact tabular count so god-rolls read instantly at 60fps.
 */
export const ArtifactRollPips: React.FC<ArtifactRollPipsProps> = ({
  rolls,
  useful = false,
  maxSlots = 6,
  className = '',
  title,
}) => {
  const count = Math.max(0, Math.min(maxSlots, Math.round(rolls)))
  if (count <= 0) return null

  return (
    <span
      data-roll-pips={count}
      data-useful={useful ? 'true' : 'false'}
      aria-label={title === '' ? undefined : title ?? `${count} rolls`}
      aria-hidden={title === '' ? true : undefined}
      title={title === '' ? undefined : title ?? `${count} / ${maxSlots}`}
      className={`inline-flex items-center gap-1.5 shrink-0 ${className}`}
    >
      <span aria-hidden="true" className="inline-flex items-center gap-[1.5px]">
        {Array.from({ length: maxSlots }, (_, idx) => {
          const active = idx < count
          return (
            <span
              key={idx}
              className={
                active
                  ? useful
                    ? 'w-[2.5px] h-[9px] rounded-[1px] bg-giao-primary'
                    : 'w-[2.5px] h-[8px] rounded-[1px] bg-giao-silver/55'
                  : 'w-[2.5px] h-[4px] rounded-[1px] bg-giao-hairline'
              }
            />
          )
        })}
      </span>
      <span
        className={`giao-num text-[11px] leading-none ${
          useful ? 'text-giao-primary font-semibold' : 'text-giao-text-muted'
        }`}
      >
        {count}
      </span>
    </span>
  )
}
