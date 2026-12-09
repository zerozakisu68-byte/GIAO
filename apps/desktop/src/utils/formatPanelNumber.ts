/** Display formatting only. Never feed formatted strings back to the calculator. */
export function formatPanelNumber(value: number, fractionDigits = 0): string {
  if (!Number.isFinite(value)) return '—'
  return value.toLocaleString('en-US', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  })
}
