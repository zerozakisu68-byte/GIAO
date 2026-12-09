import React, { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'
import { ShieldAlert, AlertTriangle, X } from 'lucide-react'
import { useEscapeClose } from '../../utils/useEscapeClose'

interface ConfirmDialogProps {
  open: boolean
  title: string
  description: string
  confirmLabel: string
  cancelLabel: string
  tone?: 'danger' | 'warning'
  busy?: boolean
  onConfirm: () => void | Promise<void>
  onCancel: () => void
  /** Optional detail shown between the description and the buttons, e.g. the exact items affected. */
  children?: React.ReactNode
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone = 'danger',
  busy = false,
  onConfirm,
  onCancel,
  children,
}: ConfirmDialogProps) {
  const titleId = useId()
  const descId = useId()
  const cancelBtnRef = useRef<HTMLButtonElement>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)

  useEscapeClose(open && !busy, onCancel)

  useEffect(() => {
    if (!open) return
    previousFocusRef.current = document.activeElement as HTMLElement | null
    const frame = requestAnimationFrame(() => {
      cancelBtnRef.current?.focus({ preventScroll: true })
    })
    return () => {
      cancelAnimationFrame(frame)
      previousFocusRef.current?.focus?.()
    }
  }, [open])

  if (!open) return null

  const Icon = tone === 'danger' ? ShieldAlert : AlertTriangle
  const iconColor = tone === 'danger' ? 'text-giao-negative' : 'text-giao-warning'
  const confirmCls =
    tone === 'danger'
      ? 'bg-giao-negative hover:bg-giao-negative-hover text-white font-semibold'
      : 'amg-primary-btn'

  return createPortal(
    <div
      className="giao-modal-backdrop fixed inset-0 z-[80] backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => {
        if (!busy) onCancel()
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        className="giao-modal-panel w-full max-w-md rounded-2xl border border-giao-hairline-strong bg-giao-card p-5 space-y-4 shadow-2xl text-giao-text"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${iconColor}`} aria-hidden="true" />
            <div className="min-w-0">
              <h2 id={titleId} className="text-sm font-semibold text-giao-text">
                {title}
              </h2>
              <p id={descId} className="text-xs text-giao-text-secondary leading-relaxed mt-1.5">
                {description}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            aria-label={cancelLabel}
            onClick={onCancel}
            className="p-1 rounded-lg text-giao-text-muted hover:text-giao-text hover:bg-giao-card-hover transition-colors cursor-pointer disabled:opacity-40 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {children}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-giao-hairline">
          <button
            ref={cancelBtnRef}
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-3.5 h-8 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary hover:text-giao-text text-xs font-medium transition-colors cursor-pointer disabled:opacity-40"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onConfirm()}
            className={`px-3.5 h-8 rounded-lg text-xs font-semibold transition-colors giao-press cursor-pointer disabled:opacity-50 ${confirmCls}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
