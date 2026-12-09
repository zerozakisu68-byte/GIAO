import React, { useMemo, useState } from 'react'
import {
  ArrowRight,
  BookmarkCheck,
  Camera,
  ChevronRight,
  Clock,
  Database,
  FileUp,
  HardDrive,
  History,
  Lock,
  Sparkles,
  Star,
  Swords,
  Users,
} from 'lucide-react'
import { allArtifactSlotKeys, type ArtifactSetKey, type IArtifact } from '@giao/go-bridge'
import { RollingNumber } from '../components/common/RollingNumber'
import { SpotlightSurface } from '../components/common/SpotlightSurface'
import { getUiStrings } from '../i18n/uiStrings'
import { useAppStore } from '../stores/appStore'
import { elementDotStyle, elementWashStyle } from '../utils/elementAccent'
import {
  formatBytes,
  formatSlotDisplayName,
  getCharName,
  getSetName,
  getShortSlotName,
  safeArtifactIcon,
  safeCharIcon,
} from '../utils/gameDisplay'

const RESIN_TICKS = [0, 60, 120, 180, 200] as const
const ARC_CX = 130
const ARC_CY = 112
const ARC_R = 90
const ARC_LENGTH = Math.PI * ARC_R

function calcSubstatCv(art: Pick<IArtifact, 'substats'>): number {
  let cv = 0
  for (const sub of art.substats) {
    if (sub.key === 'critRate_') cv += sub.value * 2
    else if (sub.key === 'critDMG_') cv += sub.value
  }
  return cv
}

function resinArcPoint(val: number, radius: number): { x: number; y: number } {
  const ratio = Math.max(0, Math.min(1, val / 200))
  const rad = (1 - ratio) * Math.PI
  return {
    x: ARC_CX + radius * Math.cos(rad),
    y: ARC_CY - radius * Math.sin(rad),
  }
}

export function DashboardPage() {
  const {
    locale,
    gameNames,
    artifacts,
    teams,
    builds,
    pendingDiff,
    activeSlotId,
    slots,
    snapshots,
    setActiveTab,
    jumpToOptimizerChar,
    pickGoodFileForDiff,
    createSnapshot,
  } = useAppStore()
  const t = getUiStrings(locale)
  const activeSlot = slots.find((s) => s.id === activeSlotId)

  const [resin, setResin] = useState(120)

  const lastTeam = useMemo(() => {
    if (teams.length === 0) return null
    try {
      const lastId = localStorage.getItem('giao_last_team_id')
      if (lastId) {
        const hit = teams.find((tm) => tm.id === lastId)
        if (hit) return hit
      }
    } catch {
      // ignore
    }
    return teams[0] ?? null
  }, [teams])

  const leadElement = lastTeam ? gameNames?.characters[lastTeam.charKey]?.element : undefined

  const teamMembers = useMemo(() => {
    if (!lastTeam) return []
    const roster = (lastTeam.rosterSlots ?? []).filter(Boolean)
    if (roster.length > 0) {
      return roster.slice(0, 4).map((m) => m!.charKey)
    }
    return [lastTeam.charKey]
  }, [lastTeam])

  const stats = useMemo(() => {
    let fiveStarCount = 0
    let maxedFive = 0
    let locked = 0
    let astral = 0
    let cv50Plus = 0
    let cv40To50 = 0
    let cv30To40 = 0
    let cv20To30 = 0
    let cvUnder20 = 0
    const bySlot: Record<string, number> = {
      flower: 0,
      plume: 0,
      sands: 0,
      goblet: 0,
      circlet: 0,
    }
    const bySet = new Map<string, number>()

    for (const art of artifacts) {
      if (art.rarity === 5) {
        fiveStarCount++
        if (art.level === 20) maxedFive++
        const cv = calcSubstatCv(art)
        if (cv >= 50) cv50Plus++
        else if (cv >= 40) cv40To50++
        else if (cv >= 30) cv30To40++
        else if (cv >= 20) cv20To30++
        else cvUnder20++
      }
      if (art.lock) locked++
      if (art.astralMark) astral++
      bySlot[art.slotKey] = (bySlot[art.slotKey] ?? 0) + 1
      bySet.set(art.setKey, (bySet.get(art.setKey) ?? 0) + 1)
    }

    const topSets = [...bySet.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
    const maxSetCount = topSets[0]?.[1] ?? 1

    return {
      fiveStarCount,
      maxedFive,
      locked,
      astral,
      bySlot,
      topSets,
      maxSetCount,
      quality: { cv50Plus, cv40To50, cv30To40, cv20To30, cvUnder20 },
    }
  }, [artifacts])

  const slotScaleMax = Math.max(
    30,
    ...allArtifactSlotKeys.map((key) =>
      artifacts.length ? ((stats.bySlot[key] ?? 0) / artifacts.length) * 100 : 0,
    ),
  )

  const maxedFivePct = artifacts.length > 0 ? (stats.maxedFive / artifacts.length) * 100 : 0
  const resinMinutesLeft = Math.max(0, (200 - resin) * 8)
  const resinHours = Math.floor(resinMinutesLeft / 60)
  const resinMins = resinMinutesLeft % 60
  const resinRatio = Math.max(0, Math.min(1, resin / 200))
  const resinTip = resinArcPoint(resin, ARC_R)

  const quietActionBtn =
    'px-3 h-8 rounded-lg border border-giao-hairline bg-giao-panel/80 hover:bg-giao-card-hover hover:border-giao-hairline-strong text-giao-text-secondary hover:text-giao-text text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors duration-[var(--dur-hover)] cursor-pointer'

  const qualitySegments = [
    {
      key: 'cv50',
      label: locale === 'chs' ? 'CV ≥ 50' : 'CV 50+',
      count: stats.quality.cv50Plus,
      barClass: 'bg-giao-cv-elite',
      dotClass: 'bg-giao-cv-elite',
      valueClass: 'text-giao-cv-elite',
    },
    {
      key: 'cv40',
      label: '40–50',
      count: stats.quality.cv40To50,
      barClass: 'bg-giao-primary',
      dotClass: 'bg-giao-primary',
      valueClass: 'text-giao-primary',
    },
    {
      key: 'cv30',
      label: '30–40',
      count: stats.quality.cv30To40,
      barClass: 'bg-giao-silver/85',
      dotClass: 'bg-giao-silver/85',
      valueClass: 'text-giao-silver',
    },
    {
      key: 'cv20',
      label: '20–30',
      count: stats.quality.cv20To30,
      barClass: 'bg-giao-text-muted/55',
      dotClass: 'bg-giao-text-muted/55',
      valueClass: 'text-giao-text-secondary',
    },
    {
      key: 'under20',
      label: 'CV < 20',
      count: stats.quality.cvUnder20,
      barClass: 'bg-giao-hairline-strong/60',
      dotClass: 'bg-giao-hairline-strong',
      valueClass: 'text-giao-text-muted',
    },
  ]

  return (
    <div className="h-full overflow-y-auto bg-giao-canvas">
      <div className="min-h-full flex flex-col">
        {/* Band 1: Full-Bleed Architectural Hero Stage (Active Team Cockpit + 180° Resin Arc Gauge) */}
        <section className="grid grid-cols-1 lg:grid-cols-12 border-b border-giao-hairline">
          {/* Left 7 cols (8 at xl): Active Operation Hero with subtle elemental light refraction */}
          <div
            style={elementWashStyle(leadElement)}
            className="lg:col-span-7 xl:col-span-8 studio-element-wash px-6 lg:px-7 py-6 flex flex-col justify-between gap-5"
          >
            <div className="flex flex-col gap-4">
              {lastTeam ? (
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="relative shrink-0">
                      <img
                        src={safeCharIcon(lastTeam.charKey)}
                        alt={lastTeam.charKey}
                        className="w-13 h-13 rounded-xl bg-giao-input border border-giao-hairline-strong object-cover"
                      />
                      {leadElement && (
                        <span
                          aria-hidden="true"
                          style={elementDotStyle(leadElement)}
                          className="absolute -bottom-1 -right-1 w-2.5 h-2.5 rounded-full border border-giao-canvas"
                        />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h1 className="text-[21px] leading-snug font-semibold tracking-tight text-giao-text truncate">
                          {lastTeam.name}
                        </h1>
                        {teams.length > 0 && (
                          <span className="text-xs giao-num text-giao-text-muted">
                            {locale === 'chs'
                              ? `共 ${teams.length} 队`
                              : `${teams.length} ${teams.length === 1 ? 'team' : 'teams'}`}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-giao-text-secondary mt-1 truncate">
                        {teamMembers
                          .map((ck) => getCharName(gameNames, ck, locale))
                          .join(' · ')}
                      </p>
                    </div>
                  </div>

                  {/* Teammate Formation Cluster */}
                  {teamMembers.length > 1 && (
                    <div className="hidden sm:flex items-center gap-1.5 shrink-0 pt-1">
                      {teamMembers.slice(1).map((ck, idx) => {
                        const el = gameNames?.characters[ck]?.element
                        return (
                          <div key={`${ck}-${idx}`} className="relative">
                            <img
                              src={safeCharIcon(ck)}
                              alt={ck}
                              title={getCharName(gameNames, ck, locale)}
                              className="w-8 h-8 rounded-lg bg-giao-input border border-giao-hairline object-cover"
                            />
                            {el && (
                              <span
                                aria-hidden="true"
                                style={elementDotStyle(el)}
                                className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-giao-canvas"
                              />
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-xl bg-giao-panel border border-giao-hairline flex items-center justify-center shrink-0">
                    <Swords className="w-5 h-5 text-giao-silver" />
                  </div>
                  <div className="min-w-0">
                    <h1 className="text-[20px] leading-snug font-semibold tracking-tight text-giao-text">
                      {activeSlot ? formatSlotDisplayName(activeSlot.name, locale) : 'Default'}
                    </h1>
                    <p className="text-xs text-giao-text-muted mt-0.5">
                      {locale === 'chs'
                        ? '暂无已保存队伍，进入优化器配置第一支队伍'
                        : 'No saved team yet — open Optimizer to configure your first team'}
                    </p>
                  </div>
                </div>
              )}

              {/* Pending Scan Diff inline callout */}
              {pendingDiff && (
                <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-lg border border-giao-positive/35 bg-giao-positive/10">
                  <div className="flex items-center gap-2 min-w-0">
                    <Camera className="w-4 h-4 text-giao-positive shrink-0" />
                    <span className="text-xs font-medium text-giao-text">
                      {locale === 'chs' ? '有待核对合并的扫描数据' : 'Pending Scan Diff'}
                    </span>
                    <span className="text-xs giao-num text-giao-positive">
                      {locale === 'chs'
                        ? `新增 ${pendingDiff.addedCount} · 升级 ${pendingDiff.upgradedCount} · 变更 ${pendingDiff.stateChangedCount}`
                        : `+${pendingDiff.addedCount} · ↑${pendingDiff.upgradedCount} · Δ${pendingDiff.stateChangedCount}`}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('scanner')}
                    className="px-3 h-7 rounded-md border border-giao-positive/45 bg-giao-positive/15 hover:bg-giao-positive/25 text-giao-positive text-xs font-semibold shrink-0 transition-colors cursor-pointer"
                  >
                    {locale === 'chs' ? '去核对合并' : 'Review Diff'}
                  </button>
                </div>
              )}
            </div>

            {/* Action Command Strip: 1 Solid Petronas CTA + quiet secondary sync operations */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {lastTeam ? (
                <button
                  type="button"
                  onClick={() => setActiveTab('optimizer')}
                  className="amg-primary-btn px-4 h-8 rounded-lg text-xs inline-flex items-center gap-1.5 shrink-0 giao-press cursor-pointer"
                >
                  <span>{locale === 'chs' ? '继续配装' : 'Resume'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveTab('optimizer')}
                  className={
                    artifacts.length === 0
                      ? `${quietActionBtn} shrink-0`
                      : 'amg-primary-btn px-4 h-8 rounded-lg text-xs inline-flex items-center gap-1.5 shrink-0 giao-press cursor-pointer'
                  }
                >
                  <span>{locale === 'chs' ? '进入优化器' : 'Open Optimizer'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}

              <span aria-hidden="true" className="hidden sm:inline-block w-px h-4 bg-giao-hairline mx-0.5" />

              <button
                type="button"
                onClick={() => setActiveTab('scanner')}
                className={quietActionBtn}
              >
                <Camera className="w-3.5 h-3.5 text-giao-silver shrink-0" />
                <span>{locale === 'chs' ? '扫描 / 抓包' : 'Scan / Capture'}</span>
              </button>
              <button
                type="button"
                onClick={() => void pickGoodFileForDiff()}
                className={quietActionBtn}
              >
                <FileUp className="w-3.5 h-3.5 text-giao-silver shrink-0" />
                <span>{t.dashboard.importFile}</span>
              </button>
            </div>
          </div>

          {/* Right 5 cols (4 at xl): 180° Precision SVG Resin Arc Telemetry Instrument */}
          <div className="lg:col-span-5 xl:col-span-4 border-t lg:border-t-0 lg:border-l border-giao-hairline bg-giao-panel/45 px-6 py-5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-medium text-giao-text-secondary flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-giao-silver" />
                {t.dashboard.resinTitle}
              </h2>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-giao-text-muted">{t.dashboard.fullIn}</span>
                <span className="giao-num font-semibold text-giao-text">
                  {resin >= 200 ? t.dashboard.alreadyFull : `${resinHours}h ${resinMins}m`}
                </span>
              </div>
            </div>

            <div className="relative flex flex-col items-center">
              <svg
                viewBox="0 0 260 124"
                className="w-full max-w-[260px] h-[112px] overflow-visible"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="giao-resin-arc-grad" x1="0%" y1="100%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#00d2be" />
                    <stop offset="72%" stopColor="#64cfd9" />
                    <stop offset="100%" stopColor="#d4dce6" />
                  </linearGradient>
                </defs>

                {/* Base recessed arc track */}
                <path
                  d={`M ${ARC_CX - ARC_R} ${ARC_CY} A ${ARC_R} ${ARC_R} 0 0 1 ${ARC_CX + ARC_R} ${ARC_CY}`}
                  fill="none"
                  stroke="rgb(142 156 168 / 0.16)"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                />

                {/* Calibrated radial notch ticks (0 / 60 / 120 / 180 / 200) */}
                {RESIN_TICKS.map((tick) => {
                  const p1 = resinArcPoint(tick, ARC_R - 15)
                  const p2 = resinArcPoint(tick, ARC_R - 8)
                  const active = resin >= tick
                  return (
                    <line
                      key={tick}
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke={active ? 'rgba(0, 210, 190, 0.72)' : 'rgba(142, 156, 168, 0.34)'}
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                  )
                })}

                {/* Active Resin Telemetry Arc */}
                <path
                  d={`M ${ARC_CX - ARC_R} ${ARC_CY} A ${ARC_R} ${ARC_R} 0 0 1 ${ARC_CX + ARC_R} ${ARC_CY}`}
                  fill="none"
                  stroke="url(#giao-resin-arc-grad)"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  strokeDasharray={ARC_LENGTH}
                  strokeDashoffset={ARC_LENGTH * (1 - resinRatio)}
                />

                {/* Active Tip Reticle */}
                <circle
                  cx={resinTip.x}
                  cy={resinTip.y}
                  r="4"
                  fill="#050607"
                  stroke="#00d2be"
                  strokeWidth="2"
                />
              </svg>

              {/* Centered Digital Readout inside the 180° Arc */}
              <div className="absolute bottom-1 inset-x-0 flex flex-col items-center pointer-events-none">
                <div className="flex items-baseline gap-1">
                  <span className="text-[32px] leading-none font-semibold tracking-tight giao-num text-giao-text">
                    {resin}
                  </span>
                  <span className="text-xs giao-num text-giao-text-muted">/ 200</span>
                </div>
                <span className="text-[11px] giao-num text-giao-text-muted mt-1">
                  {locale === 'chs'
                    ? `浓缩可用 ${Math.floor(resin / 60)} 个`
                    : `${Math.floor(resin / 60)} Condensed`}
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <input
                type="range"
                aria-label={t.dashboard.resinTitle}
                min={0}
                max={200}
                value={resin}
                onChange={(e) => setResin(Number(e.target.value))}
                className="amg-range w-full"
              />
              <div className="relative h-4 text-[11px] giao-num text-giao-text-muted select-none">
                {RESIN_TICKS.map((tick) => {
                  const isStart = tick === 0
                  const isEnd = tick === 200
                  const pct = tick / 200
                  return (
                    <span
                      key={tick}
                      style={
                        isStart || isEnd
                          ? undefined
                          : { left: `calc(6px + (100% - 12px) * ${pct})` }
                      }
                      className={
                        `absolute top-0 ${
                          isStart
                            ? 'left-0'
                            : isEnd
                              ? 'right-0'
                              : '-translate-x-1/2'
                        } ${
                          resin >= tick
                            ? 'text-giao-text-secondary'
                            : 'text-giao-text-muted'
                        }`
                      }
                    >
                      {tick}
                    </span>
                  )
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Band 2: Full-Bleed 4-Column Telemetry KPI Strip (Open architectural grid, zero outer card box) */}
        <section
          data-overview-metrics
          className="grid grid-cols-2 lg:grid-cols-4 border-b border-giao-hairline bg-giao-panel/30"
        >
          <SpotlightSurface tone="teal" className="px-6 py-4.5 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs text-giao-text-muted">
              <span>{t.dashboard.totalArtifacts}</span>
              <Sparkles className="w-3.5 h-3.5 text-giao-silver" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <RollingNumber
                value={artifacts.length}
                format={(n) => String(Math.round(n))}
                className="text-[28px] leading-tight font-semibold tracking-tight text-giao-text"
              />
              <span className="text-xs text-giao-text-muted truncate">
                {activeSlot ? formatSlotDisplayName(activeSlot.name, locale) : 'Default'}
              </span>
            </div>
          </SpotlightSurface>

          <SpotlightSurface
            tone="silver"
            className="border-l border-giao-hairline px-6 py-4.5 flex flex-col gap-2"
          >
            <div className="flex items-center justify-between text-xs text-giao-text-muted">
              <span>{t.dashboard.maxedFiveStar}</span>
              <Star className="w-3.5 h-3.5 text-giao-rarity-5" />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <RollingNumber
                  value={stats.maxedFive}
                  format={(n) => String(Math.round(n))}
                  className="text-[28px] leading-tight font-semibold tracking-tight text-giao-silver"
                />
                <span className="text-xs giao-num text-giao-text-muted">
                  {artifacts.length > 0 ? `${maxedFivePct.toFixed(1)}%` : '0%'}
                </span>
              </div>
              <div className="h-[2px] w-full rounded-full bg-giao-input overflow-hidden">
                <div
                  className="giao-bar-reveal h-full rounded-full bg-giao-silver/75"
                  style={{ width: `${Math.min(100, maxedFivePct)}%` }}
                />
              </div>
            </div>
          </SpotlightSurface>

          <SpotlightSurface
            tone="silver"
            className="border-t border-giao-hairline lg:border-t-0 lg:border-l px-6 py-4.5 flex flex-col gap-2"
          >
            <div className="flex items-center justify-between text-xs text-giao-text-muted">
              <span>{t.dashboard.lockedAndMarked}</span>
              <Lock className="w-3.5 h-3.5 text-giao-silver" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[28px] leading-tight giao-num font-semibold tracking-tight text-giao-text">
                <RollingNumber value={stats.locked} format={(n) => String(Math.round(n))} />
                <span className="text-xs font-medium text-giao-rarity-5 ml-2">★ {stats.astral}</span>
              </span>
              <span className="text-xs text-giao-text-muted">
                {locale === 'chs' ? '祝圣星标' : 'Astral'}
              </span>
            </div>
          </SpotlightSurface>

          <SpotlightSurface
            tone="teal"
            className="border-l border-t border-giao-hairline lg:border-t-0 px-6 py-4.5 flex flex-col gap-2"
          >
            <div className="flex items-center justify-between text-xs text-giao-text-muted">
              <span>{t.dashboard.storageAndSnaps}</span>
              <HardDrive className="w-3.5 h-3.5 text-giao-silver" />
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[26px] leading-tight giao-num font-semibold tracking-tight text-giao-text">
                {formatBytes(activeSlot?.sizeBytes ?? 0)}
              </span>
              <span className="text-xs giao-num text-giao-text-muted whitespace-nowrap">
                {snapshots.length} {locale === 'chs' ? '快照' : snapshots.length === 1 ? 'snap' : 'snaps'} ·{' '}
                {slots.length} {locale === 'chs' ? '槽位' : slots.length === 1 ? 'slot' : 'slots'}
              </span>
            </div>
          </SpotlightSurface>
        </section>

        {/* Empty Hint Banner (Notice orange — never teal) */}
        {artifacts.length === 0 && (
          <div className="px-6 py-3 border-b border-giao-warning/35 bg-giao-warning/10 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-giao-warning max-w-2xl leading-relaxed">
              {t.dashboard.emptyHint}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void pickGoodFileForDiff()}
                className={quietActionBtn}
              >
                <FileUp className="w-3.5 h-3.5 text-giao-silver" />
                {t.dashboard.importFile}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('scanner')}
                className="amg-primary-btn px-3.5 h-8 rounded-lg text-xs inline-flex items-center gap-1.5 giao-press cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                {t.dashboard.openScanner}
              </button>
            </div>
          </div>
        )}

        {/* Band 3: Full-Height 12-Column Analytics & Operations Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 flex-1">
          {/* Left 7 cols (8 at xl): Slot Distribution + Live CRIT Quality Distribution + Top Artifact Sets */}
          <div className="lg:col-span-7 xl:col-span-8 flex flex-col divide-y divide-giao-hairline">
            {/* Slot Calibration & Live CV Quality Telemetry */}
            <div className="px-6 lg:px-7 py-5 space-y-5">
              <div>
                <div className="flex items-center justify-between mb-3.5">
                  <h2 className="text-[13px] font-semibold text-giao-text">
                    {t.dashboard.slotBreakdown}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('artifacts')}
                    className="text-xs text-giao-accent hover:underline cursor-pointer"
                  >
                    {locale === 'chs' ? '进入圣遗物库 →' : 'View all →'}
                  </button>
                </div>

                <div className="space-y-2.5">
                  {allArtifactSlotKeys.map((slot) => {
                    const count = stats.bySlot[slot] ?? 0
                    const pct = artifacts.length > 0 ? (count / artifacts.length) * 100 : 0
                    const ratio = Math.min(100, (pct / slotScaleMax) * 100)
                    return (
                      <div
                        key={slot}
                        className="grid grid-cols-[72px_1fr_86px] items-center gap-3 text-xs"
                      >
                        <span className="text-giao-text-secondary truncate">
                          {getShortSlotName(gameNames, slot, locale)}
                        </span>
                        <div className="amg-well relative h-2 rounded-full overflow-hidden">
                          <div
                            className="giao-bar-reveal h-full rounded-full bg-gradient-to-r from-giao-primary to-giao-silver/90"
                            style={{ width: `${ratio}%` }}
                          />
                          <span
                            aria-hidden="true"
                            title={
                              locale === 'chs'
                                ? '20% 五部位均分参考线'
                                : '20% even-split reference'
                            }
                            style={{ left: `${(20 / slotScaleMax) * 100}%` }}
                            className="pointer-events-none absolute top-0 bottom-0 w-px bg-giao-silver/70"
                          />
                        </div>
                        <span className="giao-num text-xs text-giao-text-muted text-right">
                          <span className="text-giao-text font-medium">{count}</span> ({pct.toFixed(0)}%)
                        </span>
                      </div>
                    )
                  })}
                  <div className="grid grid-cols-[72px_1fr_86px] items-center gap-3 pt-0.5">
                    <span />
                    <div className="relative h-4 text-[11px] giao-num text-giao-text-muted select-none">
                      <span className="absolute left-0">0%</span>
                      <span
                        style={{ left: `${(10 / slotScaleMax) * 100}%` }}
                        className="absolute -translate-x-1/2 opacity-75"
                      >
                        10%
                      </span>
                      <span
                        style={{ left: `${(20 / slotScaleMax) * 100}%` }}
                        className="absolute -translate-x-1/2 text-giao-silver"
                      >
                        {locale === 'chs' ? '20% 均分' : '20% avg'}
                      </span>
                      <span className="absolute right-0">{Math.ceil(slotScaleMax)}%</span>
                    </div>
                    <span />
                  </div>
                </div>
              </div>

              {/* Live Substat CRIT Quality Distribution Strip (5★ artifacts only) */}
              <div className="pt-4 border-t border-giao-hairline space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-medium text-giao-text-secondary">
                    {locale === 'chs' ? '五星双暴质量分布（副词条 CV）' : '5★ Substat CRIT Quality (CV)'}
                  </h3>
                  <span className="text-[11px] giao-num text-giao-text-muted">
                    {locale === 'chs'
                      ? `仅统计 5★ 共 ${stats.fiveStarCount} 件${
                          stats.fiveStarCount > stats.maxedFive
                            ? `（未满级 ${stats.fiveStarCount - stats.maxedFive}）`
                            : ''
                        }`
                      : `5★ only · ${stats.fiveStarCount} total${
                          stats.fiveStarCount > stats.maxedFive
                            ? ` (${stats.fiveStarCount - stats.maxedFive} unleveled)`
                            : ''
                        }`}
                  </span>
                </div>

                <div className="h-2 w-full rounded-full bg-giao-input overflow-hidden flex gap-[1.5px] border border-giao-hairline/70">
                  {stats.fiveStarCount > 0 &&
                    qualitySegments.map((seg) => {
                      if (seg.count <= 0) return null
                      const widthPct = (seg.count / stats.fiveStarCount) * 100
                      return (
                        <div
                          key={seg.key}
                          style={{ width: `${widthPct}%`, minWidth: '4px' }}
                          title={`${seg.label}: ${seg.count}`}
                          className={`h-full ${seg.barClass}`}
                        />
                      )
                    })}
                </div>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
                  {qualitySegments.map((seg) => (
                    <div key={seg.key} className="inline-flex items-center gap-1.5">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${seg.dotClass}`} />
                      <span className="text-giao-text-muted">{seg.label}</span>
                      <span className={`giao-num font-medium ${seg.valueClass}`}>
                        {seg.count}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Top Artifact Sets */}
            <div className="px-6 lg:px-7 py-5 flex-1">
              <div className="flex items-center justify-between mb-3.5">
                <h2 className="text-[13px] font-semibold text-giao-text">{t.dashboard.topSets}</h2>
                <span className="text-xs giao-num text-giao-text-muted">
                  Top {stats.topSets.length}
                </span>
              </div>
              {stats.topSets.length === 0 ? (
                <div className="text-xs text-giao-text-muted py-6 text-center">
                  {locale === 'chs' ? '暂无圣遗物数据' : 'No artifact sets yet'}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5">
                  {stats.topSets.map(([setKey, count]) => {
                    const icon = safeArtifactIcon(setKey as ArtifactSetKey, 'flower')
                    const relPct = Math.max(4, Math.round((count / stats.maxSetCount) * 100))
                    return (
                      <div
                        key={setKey}
                        className="flex flex-col gap-1.5 px-2 py-1.5 -mx-2 rounded-lg hover:bg-giao-card-hover/70 transition-colors duration-[var(--dur-hover)]"
                      >
                        <div className="flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {icon ? (
                              <img
                                src={icon}
                                alt={setKey}
                                className="w-7 h-7 rounded-md object-contain bg-giao-input p-0.5 shrink-0"
                              />
                            ) : (
                              <div className="w-7 h-7 rounded-md bg-giao-input shrink-0" />
                            )}
                            <span className="text-xs font-medium text-giao-text truncate">
                              {getSetName(gameNames, setKey, locale)}
                            </span>
                          </div>
                          <span className="text-xs giao-num text-giao-silver shrink-0">
                            {count} {locale === 'chs' ? '件' : 'pcs'}
                          </span>
                        </div>
                        <div className="h-[2px] w-full rounded-full bg-giao-input overflow-hidden">
                          <div
                            className="giao-bar-reveal h-full rounded-full bg-giao-primary/75"
                            style={{ width: `${relPct}%` }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right 5 cols (4 at xl): Recent Saved Builds + Borderless Quick Operations */}
          <div className="lg:col-span-5 xl:col-span-4 border-t lg:border-t-0 lg:border-l border-giao-hairline bg-giao-panel/25 flex flex-col divide-y divide-giao-hairline">
            {/* Recent Saved Builds */}
            <div className="px-6 py-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-[13px] font-semibold text-giao-text flex items-center gap-1.5">
                  <BookmarkCheck className="w-4 h-4 text-giao-silver" />
                  {locale === 'chs' ? '最近保存配装方案' : 'Recent Saved Builds'}
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('roster')}
                  className="text-xs text-giao-text-muted hover:text-giao-accent inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5" />
                  {locale === 'chs' ? '角色与武器' : 'Characters'}
                </button>
              </div>
              {builds.length > 0 ? (
                <div className="divide-y divide-giao-hairline">
                  {builds.slice(0, 5).map((b) => {
                    const icon = safeCharIcon(b.charKey)
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => jumpToOptimizerChar(b.charKey as never)}
                        className="group w-full px-2 py-2.5 -mx-2 rounded-lg hover:bg-giao-card-hover/80 flex items-center justify-between gap-2.5 text-left transition-colors duration-[var(--dur-hover)] cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {icon && (
                            <img
                              src={icon}
                              alt={b.charKey}
                              className="w-7 h-7 rounded-md bg-giao-input border border-giao-hairline object-cover shrink-0"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-giao-text truncate">
                              {getCharName(gameNames, b.charKey, locale)} · {b.name}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs text-giao-accent shrink-0">
                          {locale === 'chs' ? '打开 →' : 'Open →'}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className="text-xs text-giao-text-muted py-3">
                  {locale === 'chs'
                    ? '在优化器计算后可保存常用角色配装方案'
                    : 'Save builds in Optimizer to access them here'}
                </div>
              )}
            </div>

            {/* Borderless Quick Operations List */}
            <div className="px-6 py-5 flex-1">
              <h2 className="text-[13px] font-semibold text-giao-text mb-2.5">
                {t.dashboard.quickActions}
              </h2>
              <div className="divide-y divide-giao-hairline">
                <button
                  type="button"
                  onClick={() => void createSnapshot('dashboard_manual')}
                  className="group w-full px-2.5 py-3 -mx-2.5 rounded-lg hover:bg-giao-card-hover/80 flex items-center justify-between gap-3 text-left transition-colors duration-[var(--dur-hover)] cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <History className="w-4 h-4 text-giao-positive shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-giao-text truncate">
                        {t.dashboard.createSnapshot}
                      </div>
                      <div className="text-[11px] text-giao-text-muted truncate mt-0.5">
                        {locale === 'chs'
                          ? `当前存档已有 ${snapshots.length} 个历史备份`
                          : `${snapshots.length} ${snapshots.length === 1 ? 'snapshot' : 'snapshots'} in active slot`}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-giao-text-muted group-hover:text-giao-text shrink-0 transition-colors" />
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('artifacts')}
                  className="group w-full px-2.5 py-3 -mx-2.5 rounded-lg hover:bg-giao-card-hover/80 flex items-center justify-between gap-3 text-left transition-colors duration-[var(--dur-hover)] cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Sparkles className="w-4 h-4 text-giao-silver shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-giao-text truncate">
                        {locale === 'chs' ? '浏览与筛选圣遗物库' : 'Browse Artifact Inventory'}
                      </div>
                      <div className="text-[11px] text-giao-text-muted truncate mt-0.5">
                        {locale === 'chs'
                          ? '按 CV / RV、主副词条体检与批量清理'
                          : 'Filter by CV / RV, inspect substats, or batch edit'}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-giao-text-muted group-hover:text-giao-text shrink-0 transition-colors" />
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('databases')}
                  className="group w-full px-2.5 py-3 -mx-2.5 rounded-lg hover:bg-giao-card-hover/80 flex items-center justify-between gap-3 text-left transition-colors duration-[var(--dur-hover)] cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Database className="w-4 h-4 text-giao-silver shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-giao-text truncate">
                        {locale === 'chs' ? '管理存档槽位与快照' : 'Manage Slots & Snapshots'}
                      </div>
                      <div className="text-[11px] text-giao-text-muted truncate mt-0.5">
                        {locale === 'chs'
                          ? `切换多账号存档或回滚快照（${slots.length} 个槽位）`
                          : `Switch accounts or restore backups (${slots.length} ${slots.length === 1 ? 'slot' : 'slots'})`}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-giao-text-muted group-hover:text-giao-text shrink-0 transition-colors" />
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
