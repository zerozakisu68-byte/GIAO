import React, { useEffect, useRef, useState } from 'react'
import { CompareSourceBadge, CURRENT_BUILD_SOURCE, compareSourceLabel, type CompareSource } from './CompareSource'
import { Plus, Swords, Trash2, X } from 'lucide-react'
import {
  getSheetLocalizedConditionals,
  type CondCatalogMap,
  type ConditionalInput,
  type GameNamesBundle,
  type UiLocale,
  type WeaponCompareCandidate,
  type WeaponCompareEntry,
  type WeaponCompareRequest,
  type WeaponCompareResponse,
  type WeaponKey,
} from '@giao/go-bridge'
import { WeaponPickerModal } from '../pickers/WeaponPickerModal'
import { localizeRuntimeError } from '../../i18n/runtimeMessages'
import { BuffToggleCard } from './BuffToggleCard'
import { getWeaponName, safeWeaponIcon } from '../../utils/gameDisplay'
import { useEscapeClose } from '../../utils/useEscapeClose'

interface Props {
  condCatalog?: CondCatalogMap | null
  open: boolean
  locale: UiLocale
  gameNames: GameNamesBundle | null
  baseRequest: Omit<WeaponCompareRequest, 'candidates'> | null
  /** Which build's artifacts the weapons are compared on (current gear, or a result #N). */
  source?: CompareSource
  onClose: () => void
  onUse: (entry: WeaponCompareEntry) => void
}

export function WeaponCompareModal({
  open,
  locale,
  gameNames,
  baseRequest,
  onClose,
  onUse,
  condCatalog,
  source = CURRENT_BUILD_SOURCE,
}: Props) {
  const [drafts, setDrafts] = useState<WeaponCompareCandidate[]>([])
  const [picker, setPicker] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<WeaponCompareResponse | null>(null)
  const seq = useRef(0)
  const nextId = useRef(0)
  const chs = locale === 'chs'
  const context = JSON.stringify(baseRequest)
  const draftKey = JSON.stringify(drafts)

  useEffect(() => {
    seq.current++
    setResult(null)
    setLoading(false)
    setError('')
    setPicker(false)
    if (open) setDrafts([])
  }, [open, context])

  useEffect(() => {
    seq.current++
    setResult(null)
    setLoading(false)
    setError('')
  }, [draftKey])

  useEffect(() => () => {
    seq.current++
  }, [])

  useEscapeClose(Boolean(open && baseRequest), onClose)

  if (!open || !baseRequest) return null

  const update = (id: string, patch: Partial<WeaponCompareCandidate>) =>
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)))

  const run = async () => {
    const request = ++seq.current
    setLoading(true)
    setError('')
    try {
      const response = await window.giao.compareWeapons({ ...baseRequest, candidates: drafts })
      if (seq.current === request) setResult(response)
    } catch (e) {
      if (seq.current === request) setError(e instanceof Error ? e.message : String(e))
    } finally {
      if (seq.current === request) setLoading(false)
    }
  }

  const name = (key: string) => getWeaponName(gameNames, key, locale)
  const value = (n: number) => Math.round(n).toLocaleString()
  const percent = (n: number) => (Math.abs(n) < 0.05 ? '0.0%' : `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`)
  const tone = (n: number, baseline: boolean) =>
    baseline || Math.abs(n) < 0.05 ? 'text-giao-text' : n > 0 ? 'text-giao-positive' : 'text-giao-negative'

  const renderRow = (e: WeaponCompareEntry, baseline = false) => (
    <tr
      key={e.id}
      className={`transition-colors ${
        baseline ? 'bg-giao-silver/5 hover:bg-giao-silver/8' : 'hover:bg-giao-card-hover'
      }`}
    >
      <td className="px-3 py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={safeWeaponIcon(e.weapon.key)}
            alt={name(e.weapon.key)}
            className="w-8 h-8 rounded-lg bg-giao-input border border-giao-hairline object-contain p-0.5 shrink-0"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-medium text-giao-text truncate">{name(e.weapon.key)}</span>
              {baseline && (
                <span className="px-1.5 py-0.5 rounded border border-giao-hairline-strong bg-giao-silver/7 text-xs font-medium text-giao-silver shrink-0">
                  {chs ? '当前武器' : 'Current'}
                </span>
              )}
            </div>
            <div className="text-xs giao-num tabular-nums text-giao-text-muted">
              Lv.{e.weapon.level} · R{e.weapon.refinement}
            </div>
          </div>
        </div>
      </td>
      <td className={`px-3 py-2.5 text-right giao-num tabular-nums whitespace-nowrap ${tone(e.rawDeltaPct, baseline)}`}>
        <div className="font-medium">{value(e.rawValue)}</div>
        <div className="text-xs">{baseline ? '—' : percent(e.rawDeltaPct)}</div>
      </td>
      <td
        className={`px-3 py-2.5 text-right giao-num tabular-nums whitespace-nowrap ${tone(e.balancedDeltaPct, baseline)}`}
      >
        <div className="font-medium">{value(e.balancedValue)}</div>
        <div className="text-xs">{baseline ? '—' : percent(e.balancedDeltaPct)}</div>
      </td>
      <td className="px-3 py-2.5 text-right giao-num tabular-nums text-giao-text-secondary whitespace-nowrap">
        {(e.balancedCR * 100).toFixed(1)}% / {(e.balancedCD * 100).toFixed(1)}%
      </td>
      <td
        className={`px-3 py-2.5 text-right giao-num tabular-nums whitespace-nowrap ${
          e.meetsER ? 'text-giao-text-secondary' : 'text-giao-negative'
        }`}
      >
        <div>{(e.energyRecharge * 100).toFixed(1)}%</div>
        {!e.meetsER && (
          <div className="font-sans text-xs text-giao-negative">{chs ? '低于充能要求' : 'Below ER requirement'}</div>
        )}
      </td>
      <td className="px-3 py-2.5 text-right whitespace-nowrap">
        {!baseline && (
          <button
            type="button"
            onClick={() => onUse(e)}
            className="px-2.5 h-7 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text text-xs font-medium giao-press cursor-pointer"
          >
            {chs ? '用于当前模拟' : 'Try this weapon'}
          </button>
        )}
      </td>
    </tr>
  )

  return (
    <div
      className="giao-modal-backdrop fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={chs ? '武器对比' : 'Weapon comparison'}
        onClick={(e) => e.stopPropagation()}
        className="giao-modal-panel w-full max-w-5xl max-h-[88vh] flex flex-col overflow-hidden rounded-2xl border border-giao-hairline-strong bg-giao-card text-giao-text shadow-2xl"
      >
        <header className="shrink-0 flex justify-between items-start gap-4 px-5 py-3.5 border-b border-giao-hairline bg-giao-panel">
          <div className="min-w-0">
            <h2 className="font-medium text-base text-giao-text flex items-center gap-2">
              <Swords className="w-4 h-4 text-giao-accent shrink-0" />
              <span>{chs ? '武器对比' : 'Weapon comparison'}</span>
              <CompareSourceBadge source={source} locale={locale} />
            </h2>
            <p className="text-xs text-giao-text-muted mt-1 leading-relaxed max-w-[72ch]">
              {chs
                ? '保持角色、队伍、主词条和其他副词条；仅重新分配圣遗物双暴预算。配平按期望伤害搜索，当前武器也采用相同规则。'
                : 'Keeps team, main stats and other substats. Rebalances artifact CR/CD for average DMG, including the baseline weapon.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 h-8 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-xs font-medium text-giao-text-secondary hover:text-giao-text inline-flex items-center gap-1 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>{chs ? '关闭武器对比' : 'Close comparison'}</span>
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Baseline Weapon Bar + Actions */}
          <div className="px-3.5 py-2.5 rounded-xl border border-giao-hairline bg-giao-panel flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={safeWeaponIcon(baseRequest.weapon.key)}
                alt={name(baseRequest.weapon.key)}
                className="w-8 h-8 rounded-lg bg-giao-input border border-giao-hairline object-contain p-0.5 shrink-0"
              />
              <div className="min-w-0 text-xs">
                <span className="text-giao-text-muted">{chs ? '当前武器：' : 'Current weapon: '}</span>
                <strong className="font-medium text-giao-text">{name(baseRequest.weapon.key)}</strong>
                <span className="ml-2 px-1.5 py-0.5 rounded bg-giao-input border border-giao-hairline giao-num tabular-nums text-xs text-giao-silver">
                  Lv.{baseRequest.weapon.level} · R{baseRequest.weapon.refinement}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={drafts.length >= 8}
                onClick={() => setPicker(true)}
                className="px-3 h-8 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-xs font-medium text-giao-text-secondary hover:text-giao-text inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{chs ? '添加候选武器' : 'Add candidate'}</span>
              </button>
              <button
                type="button"
                disabled={loading || !drafts.length}
                onClick={() => void run()}
                className="px-3.5 h-8 rounded-lg amg-primary-btn text-xs font-medium giao-press cursor-pointer disabled:opacity-40"
              >
                {loading ? (chs ? '正在对比…' : 'Comparing…') : chs ? '开始武器对比' : 'Compare weapons'}
              </button>
            </div>
          </div>

          {/* Candidate Weapon Draft Cards */}
          {drafts.length === 0 ? (
            <div className="py-10 rounded-xl border border-dashed border-giao-hairline bg-giao-panel/40 text-center space-y-1">
              <p className="text-xs text-giao-text-secondary">
                {chs ? '点击右上角「添加候选武器」，最多可同时对比 8 把武器。' : 'Click "Add candidate" above to compare up to 8 weapons.'}
              </p>
              <p className="text-xs text-giao-text-muted">
                {chs
                  ? '每把候选武器均可独立调整等级、精炼阶数与特效触发层数。'
                  : 'Configure level, refinement and passive stacks independently per candidate.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
              {drafts.map((d) => {
                const maxLv = (gameNames?.weapons[d.weapon.key]?.rarity ?? 5) <= 2 ? 70 : 90
                return (
                  <div
                    key={d.id}
                    className="p-3.5 rounded-xl border border-giao-hairline bg-giao-panel/80 space-y-3"
                  >
                    <div className="flex items-center gap-2.5">
                      <img
                        src={safeWeaponIcon(d.weapon.key)}
                        alt={name(d.weapon.key)}
                        className="w-9 h-9 rounded-lg bg-giao-input border border-giao-hairline object-contain p-0.5 shrink-0"
                      />
                      <strong className="text-sm font-medium text-giao-text flex-1 truncate">
                        {name(d.weapon.key)}
                      </strong>
                      <button
                        type="button"
                        onClick={() => setDrafts((v) => v.filter((x) => x.id !== d.id))}
                        className="px-2 h-7 rounded-lg text-xs text-giao-text-muted hover:text-giao-negative hover:bg-giao-negative/12 inline-flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{chs ? '移除' : 'Remove'}</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-giao-text-secondary">
                      <label className="inline-flex items-center gap-2">
                        <span>{chs ? '武器等级' : 'Level'}</span>
                        <input
                          aria-label={`${name(d.weapon.key)} ${chs ? '武器等级' : 'level'}`}
                          type="number"
                          min={1}
                          max={maxLv}
                          value={d.weapon.level}
                          onChange={(e) => {
                            const level = Math.max(1, Math.min(maxLv, Number(e.target.value) || 1))
                            update(d.id, {
                              weapon: {
                                ...d.weapon,
                                level,
                                ascension:
                                  level > 80
                                    ? 6
                                    : level > 70
                                      ? 5
                                      : level > 60
                                        ? 4
                                        : level > 50
                                          ? 3
                                          : level > 40
                                            ? 2
                                            : level > 20
                                              ? 1
                                              : 0,
                              },
                            })
                          }}
                          className="w-16 h-8 px-2 rounded-lg bg-giao-input border border-giao-hairline-strong giao-num tabular-nums text-giao-text outline-none focus:border-giao-primary"
                        />
                      </label>
                      <label className="inline-flex items-center gap-2">
                        <span>{chs ? '精炼' : 'Refinement'}</span>
                        <select
                          value={d.weapon.refinement}
                          onChange={(e) =>
                            update(d.id, {
                              weapon: { ...d.weapon, refinement: Number(e.target.value) as 1 | 2 | 3 | 4 | 5 },
                            })
                          }
                          className="h-8 px-2 rounded-lg bg-giao-input border border-giao-hairline-strong giao-num tabular-nums text-giao-text outline-none focus:border-giao-primary cursor-pointer"
                        >
                          {[1, 2, 3, 4, 5].map((n) => (
                            <option key={n} value={n}>
                              R{n}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    {getSheetLocalizedConditionals(d.weapon.key, { catalog: condCatalog ?? undefined }).map((def) => (
                      <BuffToggleCard
                        key={def.name}
                        def={def}
                        weaponRefinement={d.weapon.refinement}
                        locale={locale}
                        compact
                        value={d.conditionals?.find((c) => c.name === def.name)?.value}
                        onChange={(v) => {
                          const c: ConditionalInput = { src: '0', sheet: d.weapon.key, name: def.name, value: v }
                          update(d.id, {
                            conditionals: [...(d.conditionals ?? []).filter((x) => x.name !== def.name), c],
                          })
                        }}
                      />
                    ))}
                  </div>
                )
              })}
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="px-3.5 py-2.5 rounded-xl border border-giao-negative/35 bg-giao-negative/10 text-xs text-giao-negative-soft"
            >
              {localizeRuntimeError(error, locale)}
            </p>
          )}

          {/* Comparison Results Table */}
          {result && (
            <div className="rounded-xl border border-giao-hairline bg-giao-panel/40 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-giao-panel border-b border-giao-hairline text-xs font-medium text-giao-text-muted">
                    <tr>
                      <th className="px-3 py-2.5 text-left whitespace-nowrap">{chs ? '武器' : 'Weapon'}</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">
                        {chs ? '直接换武器' : 'Direct swap'}
                      </th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">
                        {chs ? '双暴配平后' : 'CR/CD rebalanced'}
                      </th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">
                        {chs ? '配平双暴（暴击/暴伤）' : 'CR / CD'}
                      </th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">{chs ? '充能' : 'ER'}</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">{chs ? '操作' : 'Action'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-giao-hairline">
                    {renderRow(result.baseline, true)}
                    {result.entries.map((e) => renderRow(e))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <p className="px-3.5 py-2 rounded-lg bg-giao-panel/50 border border-giao-hairline text-xs text-giao-text-muted leading-relaxed">
            {chs
              ? '配平为连续词条预算估算，遵守主词条冲突和副词条槽位限制；实际圣遗物请重新优化。“用于当前模拟”只切换武器与其被动设置，不会写入角色库装备。'
              : 'Rebalanced substats are a continuous estimate. Trying a weapon only switches the weapon and its passive settings; it does not equip it in the character library.'}
          </p>
        </div>

        <WeaponPickerModal
          condCatalog={condCatalog}
          getConditions={(key) => (baseRequest.conditionals ?? []).filter((c) => c.src === '0' && c.sheet === key)}
          open={picker}
          locale={locale}
          gameNames={gameNames}
          weaponType={gameNames?.characters[baseRequest.character.key]?.weaponType ?? 'sword'}
          selectedKey={baseRequest.weapon.key}
          onClose={() => setPicker(false)}
          onSelect={(key: WeaponKey, conditions) => {
            const level = (gameNames?.weapons[key]?.rarity ?? 5) <= 2 ? 70 : 90
            setDrafts((v) => [
              ...v,
              {
                id: `weapon_${++nextId.current}`,
                weapon: { key, level, ascension: level === 70 ? 4 : 6, refinement: 1, location: '', lock: false },
                conditionals: conditions ?? [],
              },
            ])
            setPicker(false)
          }}
        />
      </section>
    </div>
  )
}
