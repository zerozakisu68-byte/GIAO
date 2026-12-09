import React, { useState } from 'react'
import { AlertTriangle, FolderOpen, RotateCcw } from 'lucide-react'
import type { SlotDamage } from '../../../electron/types'
import { useAppStore } from '../../stores/appStore'
import { formatSlotDisplayName } from '../../utils/gameDisplay'

/**
 * 086: shown only while the active slot's inventory file is corrupt or missing.
 * The pages that read the inventory are replaced by this card, so nothing renders an empty
 * inventory and nothing auto-saves into it. Writes are also refused in the main process.
 */

const ghostBox =
  'h-8 px-3 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary hover:text-giao-text text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:opacity-60'

function fileName(p: string): string {
  return p.split(/[\\/]/).pop() ?? p
}

export function SlotDamageBanner() {
  const { slotDamage, locale, activeTab, setActiveTab } = useAppStore()
  if (!slotDamage) return null
  const isChs = locale === 'chs'
  const text =
    slotDamage.kind === 'corrupt'
      ? isChs
        ? '当前存档的库存文件无法读取（已损坏）。为保护数据，编辑、扫描与导入已暂停，原文件不会被改动。'
        : "This save's inventory file can't be read (it is damaged). Editing, scanning and importing are paused; the file is left untouched."
      : isChs
        ? '当前存档的库存文件不见了。为保护旧快照，编辑、扫描与导入已暂停。'
        : "This save's inventory file is missing. Editing, scanning and importing are paused to protect older snapshots."
  return (
    <div
      role="status"
      className="shrink-0 px-4 py-2 text-xs text-giao-warning bg-giao-warning/10 border-b border-giao-warning/35 flex items-center justify-between gap-3"
    >
      <span className="min-w-0">{text}</span>
      {activeTab !== 'databases' && (
        <button
          type="button"
          onClick={() => setActiveTab('databases')}
          className="giao-ghost-key h-[26px] px-2.5 rounded-lg text-xs font-semibold text-giao-text whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isChs ? '去恢复' : 'Recover'}
        </button>
      )}
    </div>
  )
}

function DamageTag({ damage, isChs }: { damage: SlotDamage; isChs: boolean }) {
  const label = damage.kind === 'corrupt' ? (isChs ? '文件已损坏' : 'File damaged') : isChs ? '文件缺失' : 'File missing'
  return (
    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full text-giao-warning border border-giao-warning/40 bg-giao-warning/10">
      {label}
    </span>
  )
}

function DamageIcon() {
  return (
    <div className="w-9 h-9 rounded-[10px] flex items-center justify-center shrink-0 text-giao-warning bg-giao-warning/12 border border-giao-warning/35">
      <AlertTriangle className="w-[18px] h-[18px]" />
    </div>
  )
}

function ShowFileButton({ isChs }: { isChs: boolean }) {
  return (
    <button type="button" onClick={() => void window.giao.showSlotFile()} className={ghostBox}>
      <FolderOpen className="w-3.5 h-3.5" />
      {isChs ? '在文件夹中显示' : 'Show in folder'}
    </button>
  )
}

/** Full card that stands in for the dashboard, artifacts, roster, optimizer and scanner pages. */
export function SlotRecoveryCard() {
  const { slotDamage, locale, slots, activeSlotId, snapshots, restoreSnapshot, setActiveTab, pushToast } = useAppStore()
  const [confirming, setConfirming] = useState(false)
  const [restoring, setRestoring] = useState(false)
  if (!slotDamage) return null
  const isChs = locale === 'chs'
  const slotName = formatSlotDisplayName(slots.find((s) => s.id === activeSlotId)?.name ?? activeSlotId, locale)
  const latest = snapshots[0]
  const corrupt = slotDamage.kind === 'corrupt'

  const restore = async () => {
    if (!latest) return
    setRestoring(true)
    try {
      await restoreSnapshot(latest.id)
    } catch (error) {
      pushToast('error', error instanceof Error ? error.message : String(error))
    } finally {
      setRestoring(false)
      setConfirming(false)
    }
  }

  const body = corrupt
    ? isChs
      ? `「${slotName}」的圣遗物、角色和武器保存在下面这个文件里，它的内容不完整，读不出来。为保护数据，编辑、扫描合并与导入都已暂停，这个文件不会被改动。队伍与配装方案存放在别的文件里，没有受影响。`
      : `The artifacts, characters and weapons of "${slotName}" are stored in the file below, which is incomplete and can't be read. Editing, scan merging and importing are paused, and the file is left untouched. Teams and builds are stored separately and are not affected.`
    : isChs
      ? `「${slotName}」的圣遗物、角色和武器原本保存在下面这个文件里，但它不见了。为避免在空存档里继续操作、挤掉有数据的旧快照，编辑、扫描合并与导入都已暂停。队伍与配装方案存放在别的文件里，没有受影响。`
      : `The artifacts, characters and weapons of "${slotName}" were stored in the file below, which is now missing. Editing, scan merging and importing are paused so older snapshots with your data are not pushed out. Teams and builds are stored separately and are not affected.`

  const note = corrupt
    ? isChs
      ? `恢复前会把损坏的文件另存为 ${fileName(slotDamage.filePath)}.corrupt-时间.bak，不会删除；也可以先切换到其他存档继续使用。`
      : `Before restoring, the damaged file is kept as ${fileName(slotDamage.filePath)}.corrupt-<time>.bak and never deleted. You can also switch to another save and keep working.`
    : isChs
      ? '恢复会从快照重新写出这个文件；也可以先切换到其他存档继续使用。'
      : 'Restoring writes this file again from the snapshot. You can also switch to another save and keep working.'

  return (
    <div className="absolute inset-0 overflow-auto flex items-start justify-center px-6 py-12">
      <section
        aria-labelledby="slot-recovery-title"
        className="w-full max-w-[720px] rounded-2xl border border-giao-hairline bg-giao-card p-6 text-giao-text shadow-[0_20px_50px_rgb(0_0_0/0.35),inset_0_1px_0_rgb(255_255_255/0.04)]"
      >
        <div className="flex gap-3 items-start">
          <DamageIcon />
          <div className="min-w-0">
            <h2 id="slot-recovery-title" className="text-base font-semibold flex items-center gap-2 flex-wrap">
              {isChs ? '当前存档的库存文件无法读取' : "This save's inventory file can't be read"}
              <DamageTag damage={slotDamage} isChs={isChs} />
            </h2>
            <p className="mt-1.5 text-[12.5px] leading-[1.7] text-giao-text-secondary">{body}</p>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 px-3 py-2.5 rounded-[10px] bg-giao-input border border-giao-hairline text-xs">
          <div className="flex-1 min-w-0">
            <div className="text-[11px] text-giao-text-muted mb-0.5">{isChs ? '库存文件' : 'Inventory file'}</div>
            <code className="block font-mono text-giao-text truncate" title={slotDamage.filePath}>
              {slotDamage.filePath}
            </code>
          </div>
          <ShowFileButton isChs={isChs} />
        </div>

        {latest ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 p-3 rounded-[10px] border border-giao-hairline bg-giao-silver/5">
            <div className="min-w-0">
              <div className="text-[11px] text-giao-text-muted mb-0.5">{isChs ? '最近的快照' : 'Latest snapshot'}</div>
              <div className="text-[13px] font-semibold giao-num">
                {new Date(latest.createdAt).toLocaleString(isChs ? 'zh-CN' : 'en-US')}
              </div>
              <div className="text-xs text-giao-text-muted mt-0.5 giao-num">
                {latest.artifactCount} {isChs ? '件圣遗物' : latest.artifactCount === 1 ? 'artifact' : 'artifacts'} · {latest.characterCount}{' '}
                {isChs ? '名角色' : latest.characterCount === 1 ? 'character' : 'characters'} · {latest.reason}
              </div>
            </div>
            <div className="flex gap-2 shrink-0">
              {confirming ? (
                <>
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => void restore()}
                    className="h-8 px-3 rounded-lg bg-giao-warning hover:brightness-110 text-giao-primary-ink text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {isChs ? '确认回滚' : 'Confirm Restore'}
                  </button>
                  <button type="button" disabled={restoring} onClick={() => setConfirming(false)} className={ghostBox}>
                    {isChs ? '取消' : 'Cancel'}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setConfirming(true)}
                    className="amg-primary-btn h-8 px-3 rounded-lg text-xs flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {isChs ? '恢复此快照' : 'Restore this snapshot'}
                  </button>
                  <button type="button" onClick={() => setActiveTab('databases')} className={ghostBox}>
                    {isChs ? '查看全部快照' : 'All snapshots'}
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-3 p-3 rounded-[10px] border border-giao-hairline text-xs leading-relaxed text-giao-text-secondary">
            {isChs
              ? '这个存档没有可用的快照，无法在应用内恢复。可以用「在文件夹中显示」找到文件自行备份，或切换到其他存档、新建存档继续使用。'
              : 'This save has no snapshots, so it cannot be restored here. Use "Show in folder" to back up the file yourself, or switch to or create another save.'}
          </div>
        )}

        <p className="mt-3.5 text-[11.5px] leading-relaxed text-giao-text-muted">{note}</p>
      </section>
    </div>
  )
}

/** Compact version at the top of the snapshot timeline on the Saves & Snapshots page. */
export function SlotRecoveryNotice() {
  const { slotDamage, locale, snapshots } = useAppStore()
  if (!slotDamage) return null
  const isChs = locale === 'chs'
  const body =
    snapshots.length > 0
      ? isChs
        ? `从下面的快照时间轴选一张回滚即可恢复${slotDamage.kind === 'corrupt' ? '；回滚前损坏的文件会另存为 .bak' : ''}。修好之前「创建快照」暂停，避免挤掉有数据的旧快照。`
        : `Pick a snapshot below and restore it${slotDamage.kind === 'corrupt' ? '; the damaged file is kept as a .bak first' : ''}. Creating snapshots is paused until then so older snapshots with your data are not pushed out.`
      : isChs
        ? '这个存档没有可用的快照，无法在应用内恢复。可以找到文件自行备份，或切换到其他存档、新建存档继续使用。'
        : 'This save has no snapshots, so it cannot be restored here. Back up the file yourself, or switch to or create another save.'
  return (
    <div
      role="alert"
      className="rounded-2xl border border-giao-hairline bg-giao-card px-[18px] py-4 text-giao-text shadow-[inset_0_1px_0_rgb(255_255_255/0.04)] flex gap-3 items-start"
    >
      <DamageIcon />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold flex items-center gap-2 flex-wrap">
          {isChs ? '当前存档的库存文件无法读取' : "This save's inventory file can't be read"}
          <DamageTag damage={slotDamage} isChs={isChs} />
        </div>
        <p className="mt-1.5 text-[12.5px] leading-[1.7] text-giao-text-secondary">{body}</p>
      </div>
      <ShowFileButton isChs={isChs} />
    </div>
  )
}
