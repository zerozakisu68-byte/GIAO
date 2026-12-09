import {
  artifactAsset,
  characterAsset,
  weaponAsset,
} from '@genshin-optimizer/gi/assets'
import { localizeSlotDisplayName } from '../i18n/runtimeMessages'
import type {
  ArtifactSetKey,
  ArtifactSlotKey,
  BetaPackManifest,
  CharacterKey,
  GameNamesBundle,
  UiLocale,
  WeaponKey,
} from '@giao/go-bridge'

let betaAssetManifest: BetaPackManifest['assets'] | null = null

/** Star colour by rarity (DESIGN.md: 5★ stays champagne gold, never teal or warning orange). */
export function rarityTextClass(rarity: number): string {
  return rarity >= 5 ? 'text-giao-rarity-5' : rarity === 4 ? 'text-giao-rarity-4' : 'text-giao-rarity-3'
}

export function setBetaAssetManifest(assets: BetaPackManifest['assets'] | null): void {
  betaAssetManifest = assets
}

export function getSetName(
  names: GameNamesBundle | null,
  setKey: string,
  locale: UiLocale
): string {
  const entry = names?.artifactSets[setKey]
  if (!entry) return setKey
  return locale === 'chs' ? entry.chs || entry.en : entry.en || entry.chs
}

export function getPieceName(
  names: GameNamesBundle | null,
  setKey: string,
  slotKey: ArtifactSlotKey,
  locale: UiLocale
): string {
  const piece = names?.artifactSets[setKey]?.pieces?.[slotKey]
  if (!piece) return getSlotName(names, slotKey, locale)
  return locale === 'chs' ? piece.chs || piece.en : piece.en || piece.chs
}

export function getSlotName(
  names: GameNamesBundle | null,
  slotKey: ArtifactSlotKey,
  locale: UiLocale
): string {
  const entry = names?.slots[slotKey]
  if (!entry) return slotKey
  return locale === 'chs' ? entry.chs : entry.en
}

const SHORT_SLOT_EN: Record<ArtifactSlotKey, string> = {
  flower: 'Flower',
  plume: 'Plume',
  sands: 'Sands',
  goblet: 'Goblet',
  circlet: 'Circlet',
}

export function getShortSlotName(
  names: GameNamesBundle | null,
  slotKey: ArtifactSlotKey,
  locale: UiLocale
): string {
  if (locale === 'en') return SHORT_SLOT_EN[slotKey] ?? slotKey
  return getSlotName(names, slotKey, locale)
}

export function formatSlotDisplayName(name: string, locale: UiLocale): string {
  return localizeSlotDisplayName(name, locale)
}

export function getStatName(
  names: GameNamesBundle | null,
  statKey: string,
  locale: UiLocale
): string {
  if (!statKey) return '-'
  const entry = names?.statKeys[statKey]
  const base = entry ? (locale === 'chs' ? entry.chs : entry.en) : statKey
  if (statKey === 'hp_' || statKey === 'atk_' || statKey === 'def_') {
    return `${base}%`
  }
  return base
}

export function getCharName(
  names: GameNamesBundle | null,
  charKey: string,
  locale: UiLocale
): string {
  if (!charKey) return ''
  const entry = names?.characters[charKey]
  if (!entry) return charKey
  return locale === 'chs' ? entry.chs || entry.en : entry.en || entry.chs
}

export function getWeaponName(
  names: GameNamesBundle | null,
  weaponKey: string,
  locale: UiLocale
): string {
  const entry = names?.weapons[weaponKey]
  if (!entry) return weaponKey
  return locale === 'chs' ? entry.chs || entry.en : entry.en || entry.chs
}

export function formatStatValue(statKey: string, value: number, fromDecimal = false): string {
  const isPct = statKey.endsWith('_')
  const num = fromDecimal && isPct ? value * 100 : value
  if (isPct) {
    return `${num.toFixed(1)}%`
  }
  return Math.round(num).toLocaleString()
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function safeArtifactIcon(setKey: ArtifactSetKey | string, slotKey: ArtifactSlotKey): string | undefined {
  const betaFile = betaAssetManifest?.artifactSets[setKey]?.[slotKey]
  if (betaFile) return `giao-beta://assets/${betaFile}`
  try {
    return artifactAsset(setKey as ArtifactSetKey, slotKey)
  } catch {
    return undefined
  }
}

export function safeCharIcon(charKey: string): string | undefined {
  if (!charKey) return undefined
  const betaFile = betaAssetManifest?.characters[charKey]
  if (betaFile) return `giao-beta://assets/${betaFile}`
  try {
    return characterAsset((/^Traveler(?:(?:Anemo|Geo|Electro|Dendro|Hydro|Pyro|Cryo)(?:M|F)?|M|F)?$/.test(charKey) ? 'TravelerM' : charKey) as CharacterKey, 'icon')
  } catch {
    return undefined
  }
}

export function safeWeaponIcon(weaponKey: string): string | undefined {
  if (!weaponKey) return undefined
  const betaFile = betaAssetManifest?.weapons[weaponKey]
  if (betaFile) return `giao-beta://assets/${betaFile}`
  try {
    return weaponAsset(weaponKey as WeaponKey, true)
  } catch {
    return undefined
  }
}

/** Compact visible elemental labels retain their full name in tooltips. */
export function getShortStatName(names: GameNamesBundle | null, key: string, locale: UiLocale): string {
  const short: Record<string, string> = { pyro_dmg_: '火伤', hydro_dmg_: '水伤', cryo_dmg_: '冰伤', electro_dmg_: '雷伤', anemo_dmg_: '风伤', geo_dmg_: '岩伤', dendro_dmg_: '草伤', physical_dmg_: '物伤' }
  const shortEn: Record<string, string> = { pyro_dmg_: 'Pyro DMG', hydro_dmg_: 'Hydro DMG', cryo_dmg_: 'Cryo DMG', electro_dmg_: 'Electro DMG', anemo_dmg_: 'Anemo DMG', geo_dmg_: 'Geo DMG', dendro_dmg_: 'Dendro DMG', physical_dmg_: 'Phys DMG', enerRech_: 'ER', eleMas: 'EM' }
  return (locale === 'chs' ? short[key] : shortEn[key]) ?? getStatName(names, key, locale)
}
