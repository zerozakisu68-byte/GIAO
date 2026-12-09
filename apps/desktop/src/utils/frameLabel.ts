import type { FormulaTargetOption, GameNamesBundle, UiLocale } from '@giao/go-bridge'
import { formatFormulaDisplayName } from '../components/pickers/FormulaPickerModal'

/**
 * Display name for a saved Multi-Opt frame in the current UI language.
 *
 * Frames store the label that was generated when they were created, so a
 * rotation built in Chinese keeps Chinese labels after switching to English.
 * When the stored label is just the formula's auto-generated name (in either
 * language, or its raw key), it is regenerated for `locale`. Anything else is
 * treated as a user-written description (e.g. from a GO Multi-Target import)
 * and kept as is. Display only: the engine payload keeps the stored label.
 */
export function resolveFrameLabel(
  frame: { formulaId: string; label?: string },
  formulasById: ReadonlyMap<string, FormulaTargetOption>,
  gameNames: GameNamesBundle | null,
  locale: UiLocale
): string {
  const stored = frame.label?.trim() ?? ''
  const formula = formulasById.get(frame.formulaId)
  if (!formula) return stored || frame.formulaId
  const current = formatFormulaDisplayName(formula, gameNames, locale)
  if (!stored) return current
  const other = formatFormulaDisplayName(formula, gameNames, locale === 'chs' ? 'en' : 'chs')
  if (stored === formula.name || stored === formula.id || isAutoName(stored, current) || isAutoName(stored, other)) {
    return current
  }
  return stored
}

/** True when `stored` is `auto` or one of its " · " segments (labels saved
 *  before the constellation prefix / heal-shield suffix were added). */
function isAutoName(stored: string, auto: string): boolean {
  return stored === auto || auto.split(' · ').some((part) => part.trim() === stored)
}

export function buildFrameLabelMap(
  frames: readonly { id: string; formulaId: string; label?: string }[],
  formulas: readonly FormulaTargetOption[],
  gameNames: GameNamesBundle | null,
  locale: UiLocale
): Map<string, string> {
  const byId = new Map(formulas.map((f) => [f.id, f]))
  return new Map(frames.map((f) => [f.id, resolveFrameLabel(f, byId, gameNames, locale)]))
}
