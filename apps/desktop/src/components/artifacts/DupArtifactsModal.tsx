import React, { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Lock, ShieldCheck, Trash2, X } from 'lucide-react'
import {
  findDuplicateAndUpgradedArtifacts,
  type ArtifactDupGroup,
  type GameNamesBundle,
  type ICachedArtifact,
  type UiLocale,
} from '@giao/go-bridge'
import {
  formatStatValue,
  getCharName,
  getSetName,
  getStatName,
  safeArtifactIcon,
} from '../../utils/gameDisplay'
import { useEscapeClose } from '../../utils/useEscapeClose'
import { strictDupGroups } from '../../utils/artifactUpgradeCheck'
import { ConfirmDialog } from '../common/ConfirmDialog'

interface DupArtifactsModalProps {
  open: boolean
  locale: UiLocale
  gameNames: GameNamesBundle | null
  artifacts: readonly ICachedArtifact[]
  onDeleteIds: (ids: string[]) => Promise<void>
  onClose: () => void
}

export function DupArtifactsModal({
  open,
  locale,
  gameNames,
  artifacts,
  onDeleteIds,
  onClose,
}: DupArtifactsModalProps) {
  const [busy, setBusy] = useState(false)
  const [filterKind, setFilterKind] = useState<'all' | 'duplicate' | 'upgraded'>('all')
  // Nothing is deleted straight from a button: every delete lists the exact pieces and waits for a confirm.
  const [pendingDelete, setPendingDelete] = useState<{ ids: string[]; hasUpgradeGuess: boolean } | null>(null)

  const groups = useMemo<ArtifactDupGroup[]>(
    () => (open ? strictDupGroups(findDuplicateAndUpgradedArtifacts(artifacts)) : []),
    [open, artifacts]
  )

  const filteredGroups = useMemo(
    () => (filterKind === 'all' ? groups : groups.filter((g) => g.kind === filterKind)),
    [groups, filterKind]
  )

  const safeCleanIds = useMemo(() => {
    const byId = new Map(artifacts.map((a) => [a.id, a]))
    const ids = new Set<string>()
    for (const g of filteredGroups) {
      // A suspected upgrade is still a guess, so bulk clean-up only takes exact duplicates.
      if (g.kind !== 'duplicate') continue
      for (const id of g.dropIds) {
        const a = byId.get(id)
        if (a && !a.lock && !a.location) {
          ids.add(id)
        }
      }
    }
    return Array.from(ids)
  }, [artifacts, filteredGroups])

  // While the confirm is up, Esc belongs to it.
  useEscapeClose(open && !pendingDelete, onClose)

  if (!open) return null

  const cardBg = 'bg-giao-canvas border-giao-hairline-strong text-giao-text'
  const itemBg = 'bg-giao-card border-giao-hairline'

  const askDelete = (ids: string[]) => {
    if (ids.length === 0 || busy) return
    const upgradeIds = new Set(groups.filter((g) => g.kind === 'upgraded').flatMap((g) => g.dropIds))
    setPendingDelete({ ids, hasUpgradeGuess: ids.some((id) => upgradeIds.has(id)) })
  }
  const confirmDelete = async () => {
    if (!pendingDelete || busy) return
    setBusy(true)
    try {
      await onDeleteIds(pendingDelete.ids)
      setPendingDelete(null)
    } finally {
      setBusy(false)
    }
  }
  const pendingArtifacts = pendingDelete ? artifacts.filter((a) => pendingDelete.ids.includes(a.id)) : []

  return (
    <>
    <div
      className="giao-modal-backdrop fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className={`giao-modal-panel w-full max-w-4xl max-h-[86vh] rounded-xl border shadow-2xl flex flex-col overflow-hidden ${cardBg}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-giao-hairline flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-giao-warning" />
            <h2 className="text-sm font-semibold text-giao-text">
              {locale === 'chs' ? '圣遗物重复 / 强化升级件体检' : 'Duplicate & Upgraded Artifact Detector'}
            </h2>
            <span className="text-xs text-giao-text-muted">
              {locale === 'chs'
                ? `共检出 ${groups.length} 组可疑条目`
                : `${groups.length} group(s) detected`}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={locale === 'chs' ? '关闭' : 'Close'}
            className="p-1.5 rounded-lg hover:bg-giao-card-hover text-giao-text-muted hover:text-giao-text cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-2.5 border-b border-giao-hairline bg-giao-panel flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            {([
              { id: 'all', label: locale === 'chs' ? `全部 (${groups.length})` : `All (${groups.length})` },
              {
                id: 'duplicate',
                label:
                  locale === 'chs'
                    ? `完全重复 (${groups.filter((g) => g.kind === 'duplicate').length})`
                    : `Duplicates (${groups.filter((g) => g.kind === 'duplicate').length})`,
              },
              {
                id: 'upgraded',
                label:
                  locale === 'chs'
                    ? `疑似强化前后 (${groups.filter((g) => g.kind === 'upgraded').length})`
                    : `Upgraded (${groups.filter((g) => g.kind === 'upgraded').length})`,
              },
            ] as const).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterKind(t.id)}
                className={`px-2.5 py-1 rounded-lg border font-medium cursor-pointer transition-colors ${
                  filterKind === t.id
                    ? 'amg-selected-chip'
                    : 'bg-giao-card border-giao-hairline text-giao-text-secondary hover:border-giao-hairline-strong'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={safeCleanIds.length === 0 || busy}
            onClick={() => askDelete(safeCleanIds)}
            title={
              locale === 'chs'
                ? '只清理「完全重复」组里未锁定、未装备的多余件；疑似强化前后的组请逐组确认'
                : 'Only removes unlocked, unequipped extras from exact-duplicate groups; review suspected upgrades group by group'
            }
            className="h-8 px-3 rounded-lg bg-giao-negative/15 border border-giao-negative/40 text-giao-negative-soft hover:bg-giao-negative/25 disabled:opacity-40 font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {locale === 'chs'
              ? `一键清理完全重复件 (${safeCleanIds.length})`
              : `Clean Exact Duplicates (${safeCleanIds.length})`}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {filteredGroups.length === 0 ? (
            <div className="py-12 text-center space-y-2 text-giao-text-muted text-xs">
              <CheckCircle2 className="w-8 h-8 text-giao-positive mx-auto" />
              <div>
                {locale === 'chs'
                  ? '圣遗物库非常干净，没有发现重复或强化前后残留件。'
                  : 'No duplicate or suspected upgraded artifacts detected.'}
              </div>
            </div>
          ) : (
            filteredGroups.map((g) => {
              const unprotectedDrops = g.artifacts
                .filter((a) => g.dropIds.includes(a.id) && !a.lock && !a.location)
                .map((a) => a.id)

              return (
                <div key={g.id} className={`p-3 rounded-xl border space-y-2 ${itemBg}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded font-medium ${
                          g.kind === 'duplicate'
                            ? 'bg-giao-warning/10 text-giao-warning border border-giao-warning/30'
                            : 'bg-giao-silver/7 text-giao-silver border border-giao-hairline-strong'
                        }`}
                      >
                        {locale === 'chs' ? g.reasonChs : g.reasonEn}
                      </span>
                      <span className="text-giao-text-muted">
                        {getSetName(gameNames, g.artifacts[0]!.setKey, locale)} ·{' '}
                        {getStatName(gameNames, g.artifacts[0]!.mainStatKey, locale)}
                      </span>
                    </div>

                    {unprotectedDrops.length > 0 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => askDelete(unprotectedDrops)}
                        className="px-2 py-1 rounded bg-giao-negative/15 border border-giao-negative/30 text-giao-negative-soft hover:bg-giao-negative/25 text-xs cursor-pointer"
                      >
                        {locale === 'chs'
                          ? `删除此组旧件 (${unprotectedDrops.length})`
                          : `Delete Old (${unprotectedDrops.length})`}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {g.artifacts.map((art) => {
                      const isKeep = art.id === g.keepId
                      const isProtected = Boolean(art.lock || art.location)
                      return (
                        <div
                          key={art.id}
                          className={`p-2.5 rounded-lg border text-xs flex items-start justify-between gap-2 ${
                            isKeep
                              ? 'border-giao-hairline-strong bg-giao-silver/4'
                              : 'border-giao-hairline bg-giao-canvas/50'
                          }`}
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            <img
                              src={safeArtifactIcon(art.setKey, art.slotKey)}
                              alt={art.setKey}
                              className="w-8 h-8 rounded bg-giao-panel shrink-0"
                            />
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="giao-num font-semibold text-giao-silver">+{art.level}</span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-xs font-medium ${
                                    isKeep
                                      ? 'bg-giao-positive/12 text-giao-positive'
                                      : 'bg-giao-input text-giao-text-muted'
                                  }`}
                                >
                                  {isKeep
                                    ? locale === 'chs'
                                      ? '建议保留'
                                      : 'Keep'
                                    : locale === 'chs'
                                      ? '可清理旧件'
                                      : 'Drop Candidate'}
                                </span>
                                {art.lock && (
                                  <span className="inline-flex items-center gap-0.5 text-xs text-giao-silver">
                                    <Lock className="w-3 h-3" />
                                    {locale === 'chs' ? '已锁保护' : 'Locked'}
                                  </span>
                                )}
                                {art.location && (
                                  <span className="inline-flex items-center gap-0.5 text-xs text-giao-text-muted">
                                    <ShieldCheck className="w-3 h-3" />
                                    {getCharName(gameNames, art.location, locale)}
                                  </span>
                                )}
                              </div>
                              <div
                                className={`flex flex-wrap gap-x-2.5 gap-y-0.5 text-xs giao-num ${
                                  'text-giao-text-secondary'
                                }`}
                              >
                                {art.substats.map((s, idx) => (
                                  <span key={idx}>
                                    {getStatName(gameNames, s.key, locale)} +{formatStatValue(s.key, s.value)}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>

                          {!isKeep && !isProtected && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => askDelete([art.id])}
                              title={locale === 'chs' ? '删除此件' : 'Delete this artifact'}
                              className="p-1 rounded hover:bg-giao-negative/20 text-giao-text-muted hover:text-giao-negative cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        tone="danger"
        busy={busy}
        title={locale === 'chs' ? `确认删除 ${pendingArtifacts.length} 件圣遗物` : `Delete ${pendingArtifacts.length} artifact(s)?`}
        description={
          locale === 'chs'
            ? `${pendingDelete?.hasUpgradeGuess ? '「疑似强化前后」是按词条推测的，可能是两件不同的圣遗物。' : ''}属性完全相同也不一定是同一件——如果游戏里确实有这几件，请取消。删除前会自动创建快照，可在「存档与快照」中恢复。`
            : `${pendingDelete?.hasUpgradeGuess ? 'Suspected upgrades are inferred from substats and may be different artifacts. ' : ''}Identical stats do not always mean the same item — cancel if you really own these. A snapshot is taken first and can be restored from Saves & Snapshots.`
        }
        confirmLabel={busy ? (locale === 'chs' ? '正在删除…' : 'Deleting…') : locale === 'chs' ? `删除 ${pendingArtifacts.length} 件` : `Delete ${pendingArtifacts.length}`}
        cancelLabel={locale === 'chs' ? '取消' : 'Cancel'}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      >
        <ul className="max-h-56 overflow-y-auto space-y-1.5 rounded-lg border border-giao-hairline bg-giao-canvas/60 p-2" aria-label={locale === 'chs' ? '将删除的圣遗物' : 'Artifacts to delete'}>
          {pendingArtifacts.map((art) => (
            <li key={art.id} className="flex items-start gap-2 text-xs">
              <img src={safeArtifactIcon(art.setKey, art.slotKey)} alt="" className="w-7 h-7 rounded bg-giao-panel shrink-0" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="giao-num font-semibold text-giao-silver">+{art.level}</span>
                  <span className="truncate text-giao-text" title={getSetName(gameNames, art.setKey, locale)}>{getSetName(gameNames, art.setKey, locale)}</span>
                  <span className="text-giao-text-muted shrink-0">· {getStatName(gameNames, art.mainStatKey, locale)}</span>
                </div>
                <div className="flex flex-wrap gap-x-2 text-giao-text-secondary giao-num">
                  {art.substats.filter((s) => s.key).map((s, idx) => (
                    <span key={idx}>{getStatName(gameNames, s.key, locale)} +{formatStatValue(s.key, s.value)}</span>
                  ))}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </ConfirmDialog>
    </>
  )
}
