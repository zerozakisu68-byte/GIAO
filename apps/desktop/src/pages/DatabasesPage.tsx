import React, { useState } from 'react'
import {
  CheckCircle2,
  Database,
  Download,
  HardDrive,
  History,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react'
import { getUiStrings } from '../i18n/uiStrings'
import { localizeRuntimeError } from '../i18n/runtimeMessages'
import { useAppStore } from '../stores/appStore'
import { formatBytes, formatSlotDisplayName } from '../utils/gameDisplay'
import { ConfirmDialog } from '../components/common/ConfirmDialog'
import { SpotlightSurface } from '../components/common/SpotlightSurface'
import { SlotRecoveryNotice } from '../components/recovery/SlotRecovery'

export function DatabasesPage() {
  const {
    locale,
    appInfo,
    activeSlotId,
    slots,
    snapshots,
    createSlot,
    deleteSlot,
    switchSlot,
    createSnapshot,
    restoreSnapshot,
    importGoodToNewSlot,
    exportGoodFile,
    slotDamage,
  } = useAppStore()
  // 086: while the inventory file is unreadable, a new snapshot would only push an older good one out.
  const snapshotsPaused = slotDamage !== null
  const t = getUiStrings(locale)

  const [newSlotName, setNewSlotName] = useState('')
  const [snapLabel, setSnapLabel] = useState('')
  const [confirmDeleteSlotId, setConfirmDeleteSlotId] = useState<string | null>(null)
  const [confirmRestoreSnapId, setConfirmRestoreSnapId] = useState<string | null>(null)

  const inputClass =
    'bg-giao-input border border-giao-hairline-strong text-giao-text rounded-lg outline-none focus:border-giao-primary'
  const secondaryBtn =
    'px-3 h-8 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary hover:text-giao-text text-xs font-medium flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer'

  return (
    <div className="h-full overflow-y-auto bg-giao-canvas flex flex-col">
      {/* Full-Bleed Architectural Header & Slot Creation Strip */}
      <header className="px-6 pt-5 pb-4 border-b border-giao-hairline bg-giao-panel/45 space-y-3.5 shrink-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-base font-medium flex items-center gap-2 text-giao-text tracking-[-0.015em]">
              <Database className="w-4 h-4 text-giao-primary" />
              {t.databases.title}
            </h1>
            <p className="text-xs text-giao-text-muted mt-0.5">{t.databases.subtitle}</p>
          </div>
          {appInfo?.dataDir && (
            <div className="inline-flex items-center gap-1.5 px-2.5 h-7 rounded-md bg-giao-input border border-giao-hairline text-xs giao-num text-giao-positive select-text">
              <HardDrive className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate max-w-[420px]">{appInfo.dataDir}</span>
            </div>
          )}
        </div>

        {appInfo?.betaWarning && (
          <div className="px-3.5 py-2 rounded-lg bg-giao-warning/10 border border-giao-warning/30 text-giao-warning text-xs">
            {localizeRuntimeError(appInfo.betaWarning, locale)}
          </div>
        )}

        {/* Create New Slot Toolbar (De-boxed hairline band) */}
        <div className="pt-3 border-t border-giao-hairline flex flex-wrap items-center gap-2.5">
          <input
            type="text"
            value={newSlotName}
            onChange={(e) => setNewSlotName(e.target.value)}
            placeholder={t.databases.createSlotPlaceholder}
            className={`flex-1 min-w-[220px] px-3 h-8 text-xs ${inputClass}`}
          />
          <button
            type="button"
            onClick={() => {
              const name =
                newSlotName.trim() ||
                (locale === 'chs' ? `存档 ${slots.length + 1}` : `Slot ${slots.length + 1}`)
              void createSlot(name)
              setNewSlotName('')
            }}
            className="amg-primary-btn px-3.5 h-8 rounded-lg text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {t.databases.createSlot}
          </button>
          <button
            type="button"
            onClick={() => void importGoodToNewSlot()}
            className={secondaryBtn}
          >
            <Upload className="w-3.5 h-3.5 text-giao-positive" />
            {locale === 'chs' ? '从 GOOD 导入新建存档' : 'Import GOOD as New Slot'}
          </button>
          <button
            type="button"
            onClick={() => void exportGoodFile()}
            className={secondaryBtn}
          >
            <Download className="w-3.5 h-3.5 text-giao-accent" />
            {t.topBar.exportGood}
          </button>
        </div>
      </header>

      {/* Band 1: Unlimited Slots Grid */}
      <section className="px-6 py-5 border-b border-giao-hairline">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {slots.map((slot) => {
            const isActive = slot.id === activeSlotId
            return (
              <SpotlightSurface
                key={slot.id}
                tone={isActive ? 'teal' : 'silver'}
                style={
                  isActive
                    ? {
                        backgroundImage:
                          'linear-gradient(180deg, rgb(0 210 190 / 0.075) 0%, transparent 64px)',
                      }
                    : undefined
                }
                className={`amg-surface rounded-xl border overflow-hidden flex flex-col ${
                  isActive
                    ? 'border-giao-primary/60'
                    : 'border-giao-hairline hover:border-giao-hairline-strong'
                }`}
              >
                <div className="p-4 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-[13.5px] flex items-center gap-2">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          isActive ? 'bg-giao-primary' : 'bg-giao-hairline-strong'
                        }`}
                      />
                      <span className="truncate text-giao-text">{formatSlotDisplayName(slot.name, locale)}</span>
                      {isActive && (
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-giao-primary/14 border border-giao-primary/35 text-giao-primary shrink-0 font-medium">
                          {t.databases.activeBadge}
                        </span>
                      )}
                    </div>
                    <div className="text-xs giao-num text-giao-text-muted mt-1">
                      {formatBytes(slot.sizeBytes)} · {new Date(slot.updatedAt).toLocaleString(locale === 'chs' ? 'zh-CN' : 'en-US')}
                    </div>
                  </div>
                  {slots.length > 1 && (
                    confirmDeleteSlotId === slot.id ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            void deleteSlot(slot.id)
                            setConfirmDeleteSlotId(null)
                          }}
                          className="px-2 h-7 rounded-lg bg-giao-negative hover:bg-giao-negative-hover text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {locale === 'chs' ? '确认删除' : 'Delete'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSlotId(null)}
                          className="px-2 h-7 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary text-xs transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {locale === 'chs' ? '取消' : 'Cancel'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-label={
                          locale === 'chs'
                            ? `删除存档 ${slot.name}`
                            : `Delete slot ${formatSlotDisplayName(slot.name, locale)}`
                        }
                        title={locale === 'chs' ? '删除存档槽位' : 'Delete slot'}
                        onClick={() => setConfirmDeleteSlotId(slot.id)}
                        className="p-1.5 rounded-lg text-giao-text-muted hover:text-giao-negative hover:bg-giao-negative/12 transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )
                  )}
                </div>

                <div className="grid grid-cols-3 divide-x divide-giao-hairline border-t border-giao-hairline py-3 text-center bg-giao-panel/45">
                  <div className="px-2">
                    <div className="text-giao-text-muted text-[11px]">
                      {locale === 'chs' ? '圣遗物' : 'Artifacts'}
                    </div>
                    <div className="giao-num text-[17px] font-medium text-giao-primary mt-0.5 tabular-nums">
                      {slot.artifactCount}
                    </div>
                  </div>
                  <div className="px-2">
                    <div className="text-giao-text-muted text-[11px]">
                      {locale === 'chs' ? '角色' : 'Chars'}
                    </div>
                    <div className="giao-num text-[17px] font-medium text-giao-silver mt-0.5 tabular-nums">
                      {slot.characterCount}
                    </div>
                  </div>
                  <div className="px-2">
                    <div className="text-giao-text-muted text-[11px]">
                      {locale === 'chs' ? '武器' : 'Weapons'}
                    </div>
                    <div className="giao-num text-[17px] font-medium text-giao-silver mt-0.5 tabular-nums">
                      {slot.weaponCount}
                    </div>
                  </div>
                </div>

                {isActive ? (
                  <div className="mt-auto h-9 border-t border-giao-primary/25 bg-giao-primary/[0.08] text-giao-primary text-xs font-medium flex items-center justify-center gap-1.5 select-none">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {locale === 'chs' ? '当前正在使用' : 'Currently active'}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void switchSlot(slot.id)}
                    className="mt-auto w-full h-9 border-t border-giao-hairline bg-giao-panel/70 hover:bg-giao-card-hover text-giao-text-secondary hover:text-giao-text text-xs font-medium flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-giao-positive" />
                    {t.databases.switchTo}
                  </button>
                )}
              </SpotlightSurface>
            )
          })}
        </div>
      </section>

      {/* Band 2: Full-Bleed Snapshot Timeline */}
      <section className="px-6 py-5 flex-1 space-y-3.5">
        <SlotRecoveryNotice />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[13px] font-medium flex items-center gap-1.5 text-giao-text">
            <History className="w-4 h-4 text-giao-primary" />
            {t.databases.snapshotsTitle}
          </h2>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={snapLabel}
              onChange={(e) => setSnapLabel(e.target.value)}
              placeholder={t.databases.snapshotPlaceholder}
              disabled={snapshotsPaused}
              className={`w-64 sm:w-72 px-2.5 h-8 text-xs ${inputClass} disabled:opacity-40`}
            />
            <button
              type="button"
              disabled={snapshotsPaused}
              title={snapshotsPaused ? (locale === 'chs' ? '库存文件恢复前暂停创建快照' : 'Paused until the inventory file is restored') : undefined}
              onClick={() => {
                void createSnapshot(snapLabel.trim() || 'manual')
                setSnapLabel('')
              }}
              className="px-3 h-8 rounded-lg border border-giao-primary/45 bg-giao-primary/14 hover:bg-giao-primary/22 text-giao-primary font-medium text-xs transition-colors duration-150 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-giao-primary/14"
            >
              {t.databases.createSnapshot}
            </button>
          </div>
        </div>

        {snapshots.length === 0 ? (
          <div className="text-xs text-giao-text-muted py-10 text-center border-t border-giao-hairline">
            {t.databases.noSnapshots}
          </div>
        ) : (
          <div className="divide-y divide-giao-hairline border-y border-giao-hairline">
            {snapshots.map((snap) => (
              <div
                key={snap.id}
                className="py-3 hover:bg-giao-panel/60 px-2 -mx-2 rounded-lg flex flex-wrap items-center justify-between gap-3 text-xs transition-colors duration-150"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-giao-primary shrink-0" />
                  <div className="min-w-0">
                    <div className="font-medium flex items-center gap-2.5">
                      <span className="giao-num text-giao-primary">{snap.reason}</span>
                      <span className="text-xs giao-num text-giao-text-muted">
                        {new Date(snap.createdAt).toLocaleString(locale === 'chs' ? 'zh-CN' : 'en-US')}
                      </span>
                    </div>
                    <div className="text-xs text-giao-text-muted mt-0.5 giao-num">
                      {snap.artifactCount}{' '}
                      {locale === 'chs' ? '件圣遗物' : snap.artifactCount === 1 ? 'artifact' : 'artifacts'} ·{' '}
                      {snap.characterCount}{' '}
                      {locale === 'chs' ? '名角色' : snap.characterCount === 1 ? 'char' : 'chars'} ·{' '}
                      {formatBytes(snap.sizeBytes)} (.json.gz)
                    </div>
                  </div>
                </div>
                {confirmRestoreSnapId === snap.id ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        void restoreSnapshot(snap.id)
                        setConfirmRestoreSnapId(null)
                      }}
                      className="px-2.5 h-7 rounded-lg bg-giao-warning hover:brightness-110 text-giao-primary-ink text-xs font-medium flex items-center gap-1 transition-[filter] cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {locale === 'chs' ? '确认回滚' : 'Confirm Restore'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRestoreSnapId(null)}
                      className="px-2.5 h-7 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary text-xs transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {locale === 'chs' ? '取消' : 'Cancel'}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmRestoreSnapId(snap.id)}
                    className="px-2.5 h-7 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary hover:text-giao-text text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-giao-warning" />
                    {t.databases.restore}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
