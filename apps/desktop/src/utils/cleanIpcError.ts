import type { UiLocale } from '@giao/go-bridge'
import { localizeRuntimeError, stripIpcErrorPrefix } from '../i18n/runtimeMessages'

export function cleanIpcError(error: unknown, locale?: UiLocale): string {
  const cleaned = stripIpcErrorPrefix(error instanceof Error ? error.message : String(error))
  return locale === 'en' ? localizeRuntimeError(cleaned, 'en') : cleaned
}
