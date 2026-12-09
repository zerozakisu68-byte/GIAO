import React from 'react'
import type { UiLocale } from '@giao/go-bridge'

export class PageLoadBoundary extends React.Component<{
  children: React.ReactNode; locale: UiLocale; onReload?: () => void
}, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    const chs = this.props.locale === 'chs'
    return <div role="alert" className="p-6 space-y-3 text-sm text-giao-text-secondary">
      <p>{chs ? '页面加载失败，请重新加载程序。' : 'The page could not load. Reload the app to try again.'}</p>
      <button type="button" className="px-3 py-1.5 rounded-lg border border-giao-hairline-strong text-giao-accent cursor-pointer"
        onClick={this.props.onReload ?? (() => window.location.reload())}>{chs ? '重新加载' : 'Reload'}</button>
    </div>
  }
}
