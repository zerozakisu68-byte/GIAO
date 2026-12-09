import { useEffect, useRef } from 'react'

const escapeStack: Array<() => void> = []
let listenerAttached = false

function onGlobalKeyDown(e: KeyboardEvent) {
  if (e.key !== 'Escape' || escapeStack.length === 0) return
  const top = escapeStack[escapeStack.length - 1]
  if (top) {
    e.preventDefault()
    top()
  }
}

function attachIfNeeded() {
  if (!listenerAttached && typeof window !== 'undefined') {
    window.addEventListener('keydown', onGlobalKeyDown)
    listenerAttached = true
  }
}

function detachIfEmpty() {
  if (listenerAttached && escapeStack.length === 0 && typeof window !== 'undefined') {
    window.removeEventListener('keydown', onGlobalKeyDown)
    listenerAttached = false
  }
}

/**
 * Registers a modal/drawer close handler on a LIFO Escape stack so pressing Escape
 * always dismisses only the topmost open overlay.
 */
export function useEscapeClose(enabled: boolean, onClose: () => void): void {
  const latestClose = useRef(onClose)
  latestClose.current = onClose

  useEffect(() => {
    if (!enabled) return
    const handler = () => latestClose.current()
    escapeStack.push(handler)
    attachIfNeeded()
    return () => {
      const idx = escapeStack.lastIndexOf(handler)
      if (idx >= 0) escapeStack.splice(idx, 1)
      detachIfEmpty()
    }
  }, [enabled])
}
