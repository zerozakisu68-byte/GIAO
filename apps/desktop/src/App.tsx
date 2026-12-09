import React, { lazy, Suspense, useEffect } from 'react'
import { AppShell } from './layouts/AppShell'
import { DashboardPage } from './pages/DashboardPage'
import { PageLoadBoundary } from './components/PageLoadBoundary'
import { useAppStore } from './stores/appStore'
import { SlotRecoveryCard } from './components/recovery/SlotRecovery'

const ArtifactsPage = lazy(() => import('./pages/ArtifactsPage').then(m => ({ default: m.ArtifactsPage })))
const DatabasesPage = lazy(() => import('./pages/DatabasesPage').then(m => ({ default: m.DatabasesPage })))
const OptimizerPage = lazy(() => import('./pages/OptimizerPage').then(m => ({ default: m.OptimizerPage })))
const RosterPage = lazy(() => import('./pages/RosterPage').then(m => ({ default: m.RosterPage })))
const ScannerPage = lazy(() => import('./pages/ScannerPage').then(m => ({ default: m.ScannerPage })))

export function App() {
  const { activeTab, activeSlotId, optimizerEpoch, bootstrap, locale, slotDamage } = useAppStore()
  // A damaged slot has an empty inventory on screen; the pages that read it are replaced by the recovery card
  // so none of them renders "no artifacts yet" or saves anything into the slot.
  const showRecovery = slotDamage !== null && activeTab !== 'databases'

  useEffect(() => {
    void bootstrap()
  }, [bootstrap])

  return (
    <AppShell>
      <PageLoadBoundary key={activeTab} locale={locale}>
      <Suspense fallback={<div role="status" className="p-6 text-sm text-giao-text-muted">{locale === 'chs' ? '正在加载页面…' : 'Loading page…'}</div>}>
      {showRecovery && <SlotRecoveryCard />}
      {!showRecovery && activeTab === 'dashboard' && <DashboardPage />}
      {!showRecovery && activeTab === 'artifacts' && <ArtifactsPage key={activeSlotId} />}
      {!showRecovery && activeTab === 'roster' && <RosterPage key={activeSlotId} />}
      {!showRecovery && activeTab === 'optimizer' && <OptimizerPage key={`${activeSlotId}:${optimizerEpoch}`} />}
      {!showRecovery && activeTab === 'scanner' && <ScannerPage />}
      {activeTab === 'databases' && <DatabasesPage />}
      </Suspense>
      </PageLoadBoundary>
    </AppShell>
  )
}
