import React, { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { AnchoredPopover } from './AnchoredPopover'

interface ToolbarMenuProps {
  /** Accessible name of the trigger and the popover. */
  label: string
  /** Trigger content; defaults to the label. */
  trigger?: React.ReactNode
  triggerClassName?: string
  title?: string
  align?: 'left' | 'right'
  width?: number
  showChevron?: boolean
  disabled?: boolean
  children: React.ReactNode
}

/**
 * 098 toolbar pull-down: closes on outside pointer, Escape and any menu button
 * (unless it carries data-keep-open). Arrow keys move between enabled buttons.
 */
export function ToolbarMenu({
  label,
  trigger,
  triggerClassName = '',
  title,
  align = 'right',
  width = 280,
  showChevron = true,
  disabled,
  children,
}: ToolbarMenuProps) {
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLButtonElement>(null)
  const keyboardOpen = useRef(false)
  const id = useId()
  useEffect(() => {
    if (!open || !keyboardOpen.current) return
    const frame = requestAnimationFrame(() =>
      document.getElementById(id)?.querySelector<HTMLElement>('button:not(:disabled), input')?.focus()
    )
    return () => cancelAnimationFrame(frame)
  }, [open, id])
  return (
    <>
      <button
        ref={anchor}
        type="button"
        disabled={disabled}
        title={title}
        aria-label={trigger ? label : undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onKeyDown={(event) => {
          if (['ArrowDown', 'Enter', ' '].includes(event.key)) {
            keyboardOpen.current = true
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              setOpen(true)
            }
          }
        }}
        onClick={(event) => {
          if (event.detail > 0) keyboardOpen.current = false
          setOpen((v) => !v)
        }}
        data-open={open ? 'true' : undefined}
        className={`giao-toolbar-trigger giao-press cursor-pointer ${triggerClassName}`}
      >
        {trigger ?? label}
        {showChevron && <ChevronDown className="giao-toolbar-chevron" aria-hidden="true" />}
      </button>
      <AnchoredPopover
        open={open}
        anchorRef={anchor}
        onClose={() => setOpen(false)}
        label={label}
        width={width}
        id={id}
        align={align}
        instant={keyboardOpen.current}
        className="giao-toolbar-popover"
      >
        <div
          className="giao-toolbar-menu"
          onKeyDown={(event) => {
            if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
            if ((event.target as HTMLElement).tagName === 'INPUT' && !['ArrowDown', 'ArrowUp'].includes(event.key)) return
            const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
            if (!buttons.length) return
            event.preventDefault()
            const current = buttons.indexOf(document.activeElement as HTMLButtonElement)
            const next =
              event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? buttons.length - 1
                  : (current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
            buttons[next]?.focus()
          }}
          onClick={(event) => {
            const button = (event.target as Element).closest('button')
            if (button && !button.disabled && !button.closest('[data-keep-open]')) setOpen(false)
          }}
        >
          {children}
        </div>
      </AnchoredPopover>
    </>
  )
}

interface ToolbarMenuItemProps {
  icon?: LucideIcon
  label: React.ReactNode
  hint?: React.ReactNode
  onClick: () => void
  disabled?: boolean
  checked?: boolean
  tone?: 'default' | 'danger'
  ariaLabel?: string
  title?: string
}

export function ToolbarMenuItem({ icon: Icon, label, hint, onClick, disabled, checked, tone = 'default', ariaLabel, title }: ToolbarMenuItemProps) {
  return (
    <button
      type="button"
      className="giao-toolbar-item"
      data-tone={tone}
      role={checked === undefined ? undefined : 'menuitemradio'}
      aria-checked={checked === undefined ? undefined : checked}
      aria-label={ariaLabel}
      title={title}
      disabled={disabled}
      onClick={onClick}
    >
      {checked !== undefined ? (
        <Check className="giao-toolbar-item-icon" data-hidden={checked ? undefined : 'true'} aria-hidden="true" />
      ) : Icon ? (
        <Icon className="giao-toolbar-item-icon" aria-hidden="true" />
      ) : null}
      <span className="giao-toolbar-item-label">{label}</span>
      {hint !== undefined && <span className="giao-toolbar-item-hint">{hint}</span>}
    </button>
  )
}

export function ToolbarMenuSeparator() {
  return <div className="giao-toolbar-separator" role="separator" />
}

export function ToolbarMenuHeading({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="giao-toolbar-heading">
      <span>{children}</span>
      {aside}
    </div>
  )
}
