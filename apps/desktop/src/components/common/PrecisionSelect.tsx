import React from 'react'
import { ChevronDown } from 'lucide-react'

export type PrecisionSelectVariant = 'cell' | 'well' | 'toolbar'

export interface PrecisionSelectProps
  extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'prefix'> {
  variant?: PrecisionSelectVariant
  /** Optional short label prefix inside machined cell/well controls (e.g. "A", "E", "Q", "R"). */
  prefix?: React.ReactNode
  /** Highlights an active filter / non-default selection in Petronas teal. */
  accent?: boolean
  wrapperClassName?: string
}

const WRAPPER_BASE =
  'relative inline-flex items-center min-w-0 transition-colors duration-100'

const WRAPPER_VARIANT: Record<PrecisionSelectVariant, string> = {
  cell: 'bg-transparent hover:bg-giao-card-hover/55 focus-within:bg-giao-card-hover/65',
  well:
    'rounded-md border border-giao-hairline bg-giao-input hover:border-giao-hairline-strong focus-within:border-giao-primary/70',
  toolbar:
    'rounded-lg border border-giao-hairline bg-giao-input/90 hover:border-giao-hairline-strong focus-within:border-giao-primary/70',
}

const SELECT_VARIANT: Record<PrecisionSelectVariant, string> = {
  cell: 'h-7 w-full min-w-0 appearance-none bg-transparent pr-5 text-xs font-medium text-giao-text giao-num cursor-pointer focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed',
  well: 'h-7 w-full min-w-0 appearance-none bg-transparent pr-6 text-xs font-medium text-giao-text giao-num cursor-pointer focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed',
  toolbar:
    'h-8 w-full min-w-0 appearance-none bg-transparent pr-6 text-xs font-medium text-giao-text cursor-pointer focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed',
}

/**
 * Native <select> machined to AMG / Apple Pro standards:
 * - Zero OS white/gray default chevron (`appearance-none`) + crisp 11px micro-caret.
 * - Preserves native keyboard navigation, ARIA roles, `aria-label`, `title`, and `change` events.
 */
export const PrecisionSelect = React.forwardRef<HTMLSelectElement, PrecisionSelectProps>(
  function PrecisionSelect(
    {
      variant = 'well',
      prefix,
      accent = false,
      wrapperClassName = '',
      className = '',
      children,
      disabled,
      ...rest
    },
    ref
  ) {
    const accentClasses = accent
      ? variant === 'cell'
        ? 'bg-giao-primary/10'
        : 'border-giao-primary/45 bg-giao-primary/10'
      : ''

    const leftPad = prefix ? 'pl-1' : variant === 'cell' ? 'pl-2' : 'pl-2.5'

    return (
      <span
        data-precision-select={variant}
        data-accent={accent ? 'true' : 'false'}
        className={`${WRAPPER_BASE} ${WRAPPER_VARIANT[variant]} ${accentClasses} ${wrapperClassName}`}
      >
        {prefix != null && (
          <span
            aria-hidden="true"
            className="pl-2 pr-0.5 text-[11px] font-medium text-giao-text-muted select-none shrink-0 pointer-events-none"
          >
            {prefix}
          </span>
        )}
        <select
          ref={ref}
          disabled={disabled}
          className={`${SELECT_VARIANT[variant]} ${leftPad} ${
            accent ? 'text-giao-text' : ''
          } ${className}`}
          {...rest}
        >
          {children}
        </select>
        <ChevronDown
          aria-hidden="true"
          className={`w-3 h-3 shrink-0 pointer-events-none absolute right-1.5 transition-colors ${
            accent ? 'text-giao-primary' : 'text-giao-text-muted'
          } ${disabled ? 'opacity-40' : ''}`}
        />
      </span>
    )
  }
)
