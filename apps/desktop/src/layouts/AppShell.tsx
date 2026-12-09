import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Bug,
  Camera,
  Copy,
  Database,
  Download,
  HardDrive,
  Languages,
  LayoutDashboard,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  Swords,
  Users,
  X,
  ZoomIn,
} from 'lucide-react'
import { getUiStrings } from '../i18n/uiStrings'
import { localizeRuntimeError } from '../i18n/runtimeMessages'
import { type NavTab, useAppStore } from '../stores/appStore'
import { formatBytes, formatSlotDisplayName } from '../utils/gameDisplay'
import { FeedbackButton } from '../components/common/FeedbackButton'
import { SlotDamageBanner } from '../components/recovery/SlotRecovery'
import { PageToolbarContext } from '../components/common/PageToolbar'
import { ToolbarMenu, ToolbarMenuHeading, ToolbarMenuItem, ToolbarMenuSeparator } from '../components/common/ToolbarMenu'

interface AppShellProps {
  children: React.ReactNode
}

export function AppShell({ children }: AppShellProps) {
  const {
    activeTab,
    setActiveTab,
    locale,
    toggleLocale,
    appInfo,
    activeSlotId,
    slots,
    switchSlot,
    artifacts,
    pendingDiff,
    exportGoodFile,
    exportDiagnostics,
    copyGoodClipboard,
    toasts,
    dismissToast,
  } = useAppStore()

  const t = getUiStrings(locale)
  const activeSlot = slots.find((s) => s.id === activeSlotId)
  // 098: the optimizer owns a page toolbar; the global keys fold into a single "⋯" menu there.
  const compactChrome = activeTab === 'optimizer'
  const [toolbarHost, setToolbarHost] = useState<HTMLElement | null>(null)

  // 098: with the Windows title bar merged, keep the caption buttons' corner clear.
  const windowControlsOverlay = Boolean(
    (navigator as Navigator & { windowControlsOverlay?: { visible: boolean } }).windowControlsOverlay?.visible
  )
  const [zoomPref, setZoomPref] = useState<string>(() => {
    try {
      return localStorage.getItem('giao_ui_zoom') || 'auto'
    } catch {
      return 'auto'
    }
  })

  const [navExpanded, setNavExpanded] = useState<boolean>(() => {
    try {
      return localStorage.getItem('giao_nav_expanded') === '1'
    } catch {
      return false
    }
  })

  const navRef = useRef<HTMLElement>(null)
  const navBtnRefs = useRef<Partial<Record<NavTab, HTMLButtonElement | null>>>({})
  const [navIndicator, setNavIndicator] = useState<{ y: number; ready: boolean }>({
    y: 0,
    ready: false,
  })

  const measureNavIndicator = useCallback(() => {
    const navEl = navRef.current
    const activeBtn = navBtnRefs.current[activeTab]
    if (!navEl || !activeBtn) return
    const h = activeBtn.offsetHeight
    if (h <= 0) {
      setNavIndicator((prev) => (prev.ready ? { y: 0, ready: false } : prev))
      return
    }
    const y = Math.round(activeBtn.offsetTop + (h - 20) / 2)
    setNavIndicator((prev) => (prev.ready && prev.y === y ? prev : { y, ready: true }))
  }, [activeTab])

  useLayoutEffect(() => {
    measureNavIndicator()
  }, [measureNavIndicator, navExpanded, artifacts.length, pendingDiff])

  useEffect(() => {
    const navEl = navRef.current
    if (!navEl || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => measureNavIndicator())
    ro.observe(navEl)
    return () => ro.disconnect()
  }, [measureNavIndicator])

  const toggleNavExpanded = () => {
    setNavExpanded((prev) => {
      const next = !prev
      try {
        localStorage.setItem('giao_nav_expanded', next ? '1' : '0')
      } catch {
        // ignore
      }
      return next
    })
  }

  useEffect(() => {
    const applyZoom = () => {
      const z = zoomPref === 'auto' ? 1 : Number(zoomPref) || 1
      document.documentElement.style.zoom = String(z)
      window.giao?.setTitleBarZoom?.(z)
    }
    applyZoom()
    try {
      localStorage.setItem('giao_ui_zoom', zoomPref)
    } catch {
      // ignore storage errors
    }
    if (zoomPref === 'auto') {
      window.addEventListener('resize', applyZoom)
      return () => window.removeEventListener('resize', applyZoom)
    }
  }, [zoomPref])

  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'dashboard', label: t.nav.dashboard, icon: <LayoutDashboard className="w-4 h-4" /> },
    {
      id: 'artifacts',
      label: t.nav.artifacts,
      icon: <Sparkles className="w-4 h-4" />,
      badge: artifacts.length,
    },
    { id: 'roster', label: t.nav.roster, icon: <Users className="w-4 h-4" /> },
    { id: 'optimizer', label: t.nav.optimizer, icon: <Swords className="w-4 h-4" /> },
    {
      id: 'scanner',
      label: t.nav.scanner,
      icon: <Camera className="w-4 h-4" />,
      badge: pendingDiff
        ? pendingDiff.addedCount + pendingDiff.upgradedCount + pendingDiff.stateChangedCount
        : undefined,
    },
    { id: 'databases', label: t.nav.databases, icon: <Database className="w-4 h-4" /> },
  ]

  return (
    <div className="h-full w-full flex min-h-0 overflow-hidden bg-giao-canvas text-giao-text">
      {/* Expandable Frosted Navigation Rail (60px compact / 204px with labels) */}
      <aside
        data-indicator-ready={navIndicator.ready ? 'true' : 'false'}
        className={`giao-chrome-sidebar ${navExpanded ? 'w-[204px]' : 'w-[60px]'} shrink-0 flex flex-col border-r border-giao-hairline bg-giao-sidebar relative z-30 transition-[width] duration-150 ease-[var(--ease-out)]`}
      >
        {/* Brand Header */}
        <div
          className={`w-full h-12 flex items-center ${navExpanded ? 'px-3 justify-between' : 'justify-center'} border-b border-giao-hairline group relative shrink-0`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="./app-icon.png"
              alt={t.appTitle}
              className="w-7 h-7 object-contain shrink-0"
            />
            {navExpanded && (
              <span className="font-semibold text-sm tracking-tight text-giao-text truncate">
                {t.appTitle}
              </span>
            )}
          </div>
          {!navExpanded && (
            <div className="pointer-events-none giao-rail-tip absolute left-full top-1/2 ml-2.5 z-50 whitespace-nowrap px-2.5 py-1.5 rounded-lg border border-giao-hairline-strong bg-giao-card text-xs font-semibold text-giao-text shadow-lg">
              {t.appTitle} · {t.appSubtitle}
            </div>
          )}
        </div>

        {/* Navigation Items */}
        <nav
          ref={navRef}
          className={`relative flex-1 w-full p-2 space-y-1 flex flex-col ${navExpanded ? 'items-stretch' : 'items-center'}`}
        >
          {navIndicator.ready && (
            <span
              aria-hidden="true"
              className="giao-sidebar-indicator"
              style={{ '--nav-indicator-y': `${navIndicator.y}px` } as React.CSSProperties}
            />
          )}
          {navItems.map((item) => {
            const active = activeTab === item.id
            return (
              <button
                key={item.id}
                ref={(el) => {
                  navBtnRefs.current[item.id] = el
                }}
                type="button"
                data-nav-item={item.id}
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveTab(item.id)}
                className={`group relative ${
                  navExpanded ? 'w-full px-2.5 h-9 justify-between' : 'w-10 h-9 justify-center'
                } flex items-center rounded-lg border transition-colors duration-[var(--dur-hover)] cursor-pointer ${
                  active
                    ? 'amg-selected-chip font-medium'
                    : 'border-transparent text-giao-text-muted hover:bg-giao-card hover:text-giao-text'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`shrink-0 ${
                      active
                        ? 'text-giao-primary'
                        : 'text-giao-silver/80 group-hover:text-giao-text'
                    }`}
                  >
                    {item.icon}
                  </span>
                  {navExpanded && <span className="text-xs truncate">{item.label}</span>}
                </span>
                {item.badge !== undefined && item.badge > 0 && (navExpanded || item.id === 'scanner') && (
                  <span
                    className={
                      navExpanded
                        ? `px-1.5 py-0.5 rounded-md text-xs font-medium giao-num shrink-0 ${
                            item.id === 'scanner'
                              ? 'bg-giao-positive/16 text-giao-positive border border-giao-positive/40'
                              : 'bg-giao-input text-giao-text-secondary border border-giao-hairline'
                          }`
                        : `absolute top-0 right-0 min-w-[16px] h-4 px-1 rounded-full text-xs font-semibold giao-num flex items-center justify-center ${
                            item.id === 'scanner'
                              ? 'bg-giao-positive text-giao-primary-ink'
                              : 'bg-giao-card text-giao-text-secondary border border-giao-hairline-strong'
                          }`
                    }
                  >
                    {navExpanded ? (item.badge > 999 ? '999+' : item.badge) : item.badge > 9 ? '9+' : item.badge}
                  </span>
                )}
                {!navExpanded && (
                  <div className="pointer-events-none giao-rail-tip absolute left-full top-1/2 ml-2.5 z-50 whitespace-nowrap px-2.5 py-1.5 rounded-lg border border-giao-hairline-strong bg-giao-card text-xs font-medium text-giao-text shadow-lg flex items-center gap-2">
                    <span>{item.label}</span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span className="text-xs giao-num text-giao-primary">{item.badge}</span>
                    )}
                  </div>
                )}
              </button>
            )
          })}
        </nav>

        {/* Expand/Collapse Nav + Engine Info */}
        <div
          className={`p-2 w-full flex flex-col gap-1 border-t border-giao-hairline ${navExpanded ? 'items-stretch' : 'items-center'}`}
        >
          <button
            type="button"
            onClick={() => void exportDiagnostics()}
            title={locale === 'chs' ? '导出诊断包：反馈 bug 时附上（已去除用户名与账号标识）' : 'Export a diagnostic bundle to attach to bug reports (user name and account IDs removed)'}
            className={`${
              navExpanded ? 'w-full px-2.5 h-8 justify-start gap-2.5' : 'w-10 h-8 justify-center'
            } rounded-lg flex items-center text-xs cursor-pointer transition-colors duration-[var(--dur-hover)] text-giao-text-muted hover:bg-giao-card hover:text-giao-text`}
          >
            <Bug className="w-4 h-4 shrink-0" aria-hidden="true" />
            {navExpanded ? (
              <span className="truncate">{locale === 'chs' ? '导出诊断包' : 'Diagnostics'}</span>
            ) : (
              <span className="sr-only">{locale === 'chs' ? '导出诊断包' : 'Export diagnostics'}</span>
            )}
          </button>
          <button
            type="button"
            onClick={toggleNavExpanded}
            title={
              navExpanded
                ? locale === 'chs'
                  ? '收起侧栏文字'
                  : 'Collapse sidebar'
                : locale === 'chs'
                  ? '展开侧栏文字'
                  : 'Expand sidebar'
            }
            className={`${
              navExpanded ? 'w-full px-2.5 h-8 justify-start gap-2.5' : 'w-10 h-8 justify-center'
            } rounded-lg flex items-center text-xs cursor-pointer transition-colors duration-[var(--dur-hover)] text-giao-text-muted hover:bg-giao-card hover:text-giao-text`}
          >
            {navExpanded ? <PanelLeftClose className="w-4 h-4 shrink-0" /> : <PanelLeftOpen className="w-4 h-4 shrink-0" />}
            {navExpanded && (
              <span className="truncate">{locale === 'chs' ? '收起导航' : 'Collapse'}</span>
            )}
          </button>

          <div className="group relative flex justify-center">
            <div
              className={`${
                navExpanded ? 'w-full px-2.5 h-8 justify-start gap-2.5' : 'w-10 h-8 justify-center'
              } rounded-lg flex items-center text-giao-positive`}
            >
              <HardDrive className="w-4 h-4 shrink-0" />
              {navExpanded && (
                <span className="text-xs giao-num truncate text-giao-text-muted">
                  GO v{appInfo?.goVersion ?? '10.40.0'}
                </span>
              )}
            </div>
            <div className="pointer-events-none giao-rail-tip-bottom absolute left-full bottom-1 ml-2.5 z-50 whitespace-nowrap p-2.5 rounded-lg border border-giao-hairline-strong bg-giao-card text-xs text-giao-text-secondary shadow-lg space-y-1">
              <div className="font-semibold text-giao-positive">{t.topBar.localUnlimited}</div>
              <div className="flex items-center justify-between gap-4 text-xs">
                <span className="text-giao-text-muted">{locale === 'chs' ? '计算引擎' : 'GO Engine'}</span>
                <span className="giao-num text-giao-text">v{appInfo?.goVersion ?? '10.40.0'}</span>
              </div>
              {activeSlot && (
                <div className="flex items-center justify-between gap-4 text-xs">
                  <span className="text-giao-text-muted">{locale === 'chs' ? '存档大小' : 'Slot Size'}</span>
                  <span className="giao-num text-giao-silver">{formatBytes(activeSlot.sizeBytes)}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Compact Frosted Top Bar + Signature Cyan-to-Silver Hairline Blade */}
        <header
          data-wco={windowControlsOverlay ? 'true' : undefined}
          data-compact={compactChrome ? 'true' : undefined}
          className="giao-chrome-topbar h-12 shrink-0 px-4 flex items-center justify-between gap-2 border-b border-giao-hairline bg-giao-sidebar"
        >
          <div className={`flex items-center gap-2.5 min-w-0 ${compactChrome ? 'shrink-0' : 'flex-1'}`}>
            <span className="giao-chrome-title text-sm font-semibold tracking-tight text-giao-text whitespace-nowrap shrink-0">
              {navItems.find((n) => n.id === activeTab)?.label ?? ''}
            </span>
            <span className="giao-chrome-title-rule h-3.5 w-px bg-giao-hairline-strong hidden md:inline-block shrink-0" />
            <span className={`text-xs text-giao-text-muted hidden shrink-0 whitespace-nowrap ${compactChrome ? '' : 'lg:inline'}`}>
              {t.topBar.slotLabel}
            </span>
            <select
              aria-label={t.topBar.slotLabel}
              value={activeSlotId}
              onChange={(e) => void switchSlot(e.target.value)}
              className={`amg-well h-8 min-w-0 ${compactChrome ? 'giao-chrome-slot max-w-[180px]' : 'max-w-[220px] xl:max-w-[320px]'} truncate text-xs font-medium rounded-lg px-2.5 border border-giao-hairline-strong text-giao-text outline-none focus:border-giao-primary`}
            >
              {slots.map((slot) => (
                <option key={slot.id} value={slot.id}>
                  {formatSlotDisplayName(slot.name, locale)} ({slot.artifactCount})
                </option>
              ))}
            </select>
          </div>

          <div ref={setToolbarHost} className={compactChrome ? 'flex-1 min-w-0 flex items-center' : 'hidden'} />

          {compactChrome ? (
            <ToolbarMenu
              label={locale === 'chs' ? '更多' : 'More'}
              trigger={<MoreHorizontal className="w-4 h-4" aria-hidden="true" />}
              showChevron={false}
              triggerClassName="giao-toolbar-icon shrink-0"
              width={240}
            >
              <ToolbarMenuItem
                icon={Copy}
                label={t.topBar.copyGood}
                onClick={() =>
                  void copyGoodClipboard().catch((error) =>
                    useAppStore.getState().pushToast('error', error instanceof Error ? error.message : String(error))
                  )
                }
              />
              <ToolbarMenuItem icon={Download} label={t.topBar.exportGood} onClick={() => void exportGoodFile()} />
              <ToolbarMenuSeparator />
              <ToolbarMenuHeading>{locale === 'chs' ? '界面缩放' : 'UI Zoom'}</ToolbarMenuHeading>
              {[
                ['auto', locale === 'chs' ? '自动' : 'Auto'],
                ['0.9', '90%'],
                ['1', '100%'],
                ['1.1', '110%'],
                ['1.25', '125%'],
                ...(['1.08', '1.15', '1.22', '1.3'].includes(zoomPref) ? [[zoomPref, `${Math.round(Number(zoomPref) * 100)}%`]] : []),
              ].map(([value, label]) => (
                <ToolbarMenuItem key={value} label={label} checked={zoomPref === value} onClick={() => setZoomPref(value)} />
              ))}
              <ToolbarMenuSeparator />
              <ToolbarMenuItem
                icon={Languages}
                label={locale === 'chs' ? '切换到 English' : 'Switch to Chinese'}
                onClick={toggleLocale}
              />
            </ToolbarMenu>
          ) : (
          <div className="flex items-center gap-1.5 shrink-0">
            <FeedbackButton
              action={() => copyGoodClipboard({ quietSuccess: true })}
              resetKey={activeSlotId}
              onError={(error) =>
                useAppStore
                  .getState()
                  .pushToast('error', error instanceof Error ? error.message : String(error))
              }
              labels={
                locale === 'chs'
                  ? {
                      idle: t.topBar.copyGood,
                      pending: '正在复制…',
                      success: '已复制 GOOD',
                      error: '重试复制',
                    }
                  : {
                      idle: t.topBar.copyGood,
                      pending: 'Copying…',
                      success: 'Copied GOOD',
                      error: 'Retry copy',
                    }
              }
              icon={<Copy className="w-3.5 h-3.5 text-giao-silver shrink-0" />}
              className="giao-ghost-key h-8 flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 giao-press cursor-pointer"
            />
            <button
              type="button"
              onClick={() => void exportGoodFile()}
              className="giao-ghost-key h-8 flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 giao-press cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-giao-silver shrink-0" />
              {t.topBar.exportGood}
            </button>

            <div className="h-4 w-px bg-giao-hairline-strong mx-1 shrink-0" />

            <div
              className="giao-ghost-key h-8 flex items-center gap-1 px-2 rounded-lg text-xs whitespace-nowrap shrink-0"
              title={locale === 'chs' ? '界面缩放比例（自动为 100%）' : 'UI Zoom Scale'}
            >
              <ZoomIn className="w-3.5 h-3.5 text-giao-silver shrink-0" />
              <select
                aria-label={locale === 'chs' ? '界面缩放' : 'UI Zoom'}
                value={zoomPref}
                onChange={(e) => setZoomPref(e.target.value)}
                className="bg-transparent outline-none cursor-pointer giao-num text-xs"
              >
                <option value="auto">{locale === 'chs' ? '自动缩放' : 'Auto'}</option>
                <option value="0.9">90%</option>
                <option value="1">100%</option>
                <option value="1.1">110%</option>
                <option value="1.25">125%</option>
                {['1.08', '1.15', '1.22', '1.3'].includes(zoomPref) && (
                  <option value={zoomPref}>{Math.round(Number(zoomPref) * 100)}%</option>
                )}
              </select>
            </div>

            <button
              type="button"
              onClick={toggleLocale}
              title="切换语言 / Switch Language"
              className="giao-ghost-key h-8 flex items-center gap-1 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 giao-press cursor-pointer"
            >
              <Languages className="w-3.5 h-3.5 text-giao-accent shrink-0" />
              {locale === 'chs' ? '简体中文' : 'EN'}
            </button>
          </div>
          )}
        </header>

        {appInfo?.betaWarning && (
          <div
            role="status"
            className="shrink-0 px-4 py-2 text-xs text-giao-warning bg-giao-warning/10 border-b border-giao-warning/35"
          >
            {localizeRuntimeError(appInfo.betaWarning, locale)}
          </div>
        )}
        <SlotDamageBanner />
        {/* Active Workspace Page */}
        <main
          data-page={activeTab}
          className={`flex-1 min-h-0 overflow-hidden relative ${activeTab === 'dashboard' ? '' : 'giao-material'}`}
        >
          <PageToolbarContext.Provider value={compactChrome ? toolbarHost : null}>{children}</PageToolbarContext.Provider>
        </main>
      </div>

      {/* AMG Telemetry Toast Stack */}
      <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-sm">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`giao-toast flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl border border-giao-hairline-strong bg-giao-card shadow-xl text-xs font-medium border-l-2 ${
              toast.kind === 'error'
                ? 'border-l-giao-negative text-giao-text'
                : toast.kind === 'success'
                  ? 'border-l-giao-positive text-giao-text'
                  : 'border-l-giao-primary text-giao-text'
            }`}
          >
            <div className="flex-1 leading-relaxed">
              {toast.text}
              {toast.details && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-giao-text-muted">
                    {locale === 'chs' ? '诊断详情' : 'Diagnostic details'}
                  </summary>
                  <pre className="whitespace-pre-wrap break-all text-xs text-giao-text-secondary">
                    {toast.details}
                  </pre>
                </details>
              )}
            </div>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action?.run()
                  dismissToast(toast.id)
                }}
                className="-my-0.5 shrink-0 rounded-md border border-giao-hairline-strong px-2 py-0.5 text-xs font-semibold text-giao-text hover:bg-giao-card-hover hover:border-giao-silver/50 transition-colors cursor-pointer"
              >
                {toast.action.label}
              </button>
            )}
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label={locale === 'chs' ? '关闭提示' : 'Dismiss'}
              className="text-giao-text-muted hover:text-giao-text cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}
