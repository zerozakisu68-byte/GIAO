import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, LoaderCircle, RotateCcw } from 'lucide-react'

interface Props extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'children'> {
  action: () => unknown | Promise<unknown>
  labels: { idle: string; pending: string; success: string; error: string }
  icon: React.ReactNode
  resetKey?: string
  onError?: (error: unknown) => void
}

export function FeedbackButton({ action, labels, icon, resetKey, onError, disabled, className = '', ...props }: Props) {
  const [state, setState] = useState<keyof Props['labels']>('idle')
  const sequence = useRef(0), locked = useRef(false), mounted = useRef(false)
  useLayoutEffect(() => {
    mounted.current = true
    sequence.current++
    locked.current = false
    setState('idle')
    return () => { mounted.current = false; sequence.current++ }
  }, [resetKey])
  useEffect(() => {
    if (state !== 'success') return
    const timer = setTimeout(() => setState('idle'), 2400)
    return () => clearTimeout(timer)
  }, [state])

  async function run() {
    if (disabled || locked.current) return
    locked.current = true
    const id = ++sequence.current
    setState('pending')
    try {
      const result = await action()
      if (mounted.current && id === sequence.current) setState(result === false ? 'error' : 'success')
    } catch (error) {
      if (mounted.current && id === sequence.current) { setState('error'); onError?.(error) }
    } finally { if (id === sequence.current) locked.current = false }
  }

  return <button {...props} type="button" className={`giao-feedback-button giao-press ${className}`} data-feedback-state={state}
    disabled={disabled || state === 'pending'} aria-busy={state === 'pending'} aria-label={labels[state]} onClick={() => void run()}>
    <span className="giao-feedback-icon" aria-hidden="true">{state === 'pending' ? <LoaderCircle className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" /> : state === 'success' ? <Check className="w-3.5 h-3.5" /> : state === 'error' ? <RotateCcw className="w-3.5 h-3.5" /> : icon}</span>
    <span className="giao-feedback-labels" aria-live="polite">{(Object.keys(labels) as Array<keyof Props['labels']>).map(key =>
      <span key={key} aria-hidden={state !== key} style={{ visibility: state === key ? 'visible' : 'hidden' }}>{labels[key]}</span>)}</span>
  </button>
}
