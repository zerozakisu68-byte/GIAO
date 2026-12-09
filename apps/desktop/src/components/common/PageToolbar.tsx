import React, { createContext, useContext } from 'react'
import { createPortal } from 'react-dom'

/** AppShell's top-bar slot. Pages that own a toolbar write into it (098). */
export const PageToolbarContext = createContext<HTMLElement | null>(null)

/**
 * Renders the page toolbar into the AppShell top bar. Without a host (a page rendered on
 * its own, e.g. in tests) it falls back to an inline bar so every control stays reachable.
 */
export function PageToolbar({ children, label }: { children: React.ReactNode; label: string }) {
  const host = useContext(PageToolbarContext)
  const bar = (
    <div role="toolbar" aria-label={label} className="giao-page-toolbar">
      {children}
    </div>
  )
  if (host) return createPortal(bar, host)
  return <div className="giao-page-toolbar-inline">{bar}</div>
}
