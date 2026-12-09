/**
 * Fixes Genshin Optimizer's upstream zh/zh-CN -> 404 fallback bug by normalizing
 * BCP-47 browser/OS language codes onto GO's actual locale folder keys (`chs`, `cht`, `en`, ...).
 */

export const SUPPORTED_GO_LOCALES = [
  'chs',
  'cht',
  'de',
  'en',
  'es',
  'fr',
  'id',
  'it',
  'ja',
  'ko',
  'pt',
  'ru',
  'th',
  'tr',
  'vi',
] as const

export type GoLocale = (typeof SUPPORTED_GO_LOCALES)[number]
export type UiLocale = 'chs' | 'en'

const LOCALE_ALIAS_MAP: Record<string, GoLocale> = {
  zh: 'chs',
  'zh-cn': 'chs',
  'zh-sg': 'chs',
  'zh-hans': 'chs',
  'zh-hans-cn': 'chs',
  'zh-hans-sg': 'chs',
  chs: 'chs',
  'zh-tw': 'cht',
  'zh-hk': 'cht',
  'zh-mo': 'cht',
  'zh-hant': 'cht',
  'zh-hant-tw': 'cht',
  'zh-hant-hk': 'cht',
  cht: 'cht',
  en: 'en',
  'en-us': 'en',
  'en-gb': 'en',
  ja: 'ja',
  'ja-jp': 'ja',
  ko: 'ko',
  'ko-kr': 'ko',
  de: 'de',
  es: 'es',
  fr: 'fr',
  id: 'id',
  it: 'it',
  pt: 'pt',
  ru: 'ru',
  th: 'th',
  tr: 'tr',
  vi: 'vi',
}

/**
 * Maps any OS/browser/user locale tag (e.g. "zh-CN", "zh", "zh_Hans_CN", "en-US")
 * to a guaranteed-valid Genshin Optimizer locale key.
 */
export function normalizeGoLocale(input: string | undefined | null): GoLocale {
  if (!input) return 'chs'
  const normalized = input.trim().toLowerCase().replace(/_/g, '-')
  if (LOCALE_ALIAS_MAP[normalized]) return LOCALE_ALIAS_MAP[normalized]
  const base = normalized.split('-')[0]
  if (base && LOCALE_ALIAS_MAP[base]) return LOCALE_ALIAS_MAP[base]
  if ((SUPPORTED_GO_LOCALES as readonly string[]).includes(normalized)) {
    return normalized as GoLocale
  }
  return 'en'
}

export function normalizeUiLocale(input: string | undefined | null): UiLocale {
  const mapped = normalizeGoLocale(input)
  return mapped === 'chs' || mapped === 'cht' ? 'chs' : 'en'
}
