import type { ElementKey, WeaponTypeKey } from '@genshin-optimizer/gi/consts'

export type ReactionMode = 'none' | 'vaporize' | 'melt' | 'aggravate' | 'spread'

export interface CharacterMetaLike {
  chs: string
  en: string
  element: ElementKey
  weaponType: WeaponTypeKey
  rarity: number
  talentBoost?: { c3?: 'auto' | 'skill' | 'burst'; c5?: 'auto' | 'skill' | 'burst' }
}

export const EXTRA_CHARACTER_META: Record<string, CharacterMetaLike> = {
  TravelerAnemo: { chs: '旅行者·风', en: 'Traveler (Anemo)', element: 'anemo', weaponType: 'sword', rarity: 5, talentBoost: { c3: 'burst', c5: 'skill' } },
  TravelerGeo: { chs: '旅行者·岩', en: 'Traveler (Geo)', element: 'geo', weaponType: 'sword', rarity: 5, talentBoost: { c3: 'burst', c5: 'skill' } },
  TravelerElectro: { chs: '旅行者·雷', en: 'Traveler (Electro)', element: 'electro', weaponType: 'sword', rarity: 5, talentBoost: { c3: 'burst', c5: 'skill' } },
  TravelerDendro: { chs: '旅行者·草', en: 'Traveler (Dendro)', element: 'dendro', weaponType: 'sword', rarity: 5, talentBoost: { c3: 'skill', c5: 'burst' } },
  TravelerHydro: { chs: '旅行者·水', en: 'Traveler (Hydro)', element: 'hydro', weaponType: 'sword', rarity: 5, talentBoost: { c3: 'skill', c5: 'burst' } },
  TravelerPyro: { chs: '旅行者·火', en: 'Traveler (Pyro)', element: 'pyro', weaponType: 'sword', rarity: 5, talentBoost: { c3: 'skill', c5: 'burst' } },
  TravelerCryo: { chs: '旅行者·冰', en: 'Traveler (Cryo)', element: 'cryo', weaponType: 'sword', rarity: 5, talentBoost: { c3: 'burst', c5: 'skill' } },
  Somnia: { chs: '索姆尼亚', en: 'Somnia', element: 'electro', weaponType: 'catalyst', rarity: 5 },
}

export function enrichGameNames<T extends { characters: Record<string, CharacterMetaLike> }>(raw: T): T {
  let needsPatch = false
  for (const key of Object.keys(EXTRA_CHARACTER_META)) {
    if (!raw.characters[key]) {
      needsPatch = true
      break
    }
  }
  if (!needsPatch) return raw

  const characters = { ...raw.characters }
  for (const [key, meta] of Object.entries(EXTRA_CHARACTER_META)) {
    if (!characters[key]) {
      characters[key] = meta
    }
  }
  return { ...raw, characters }
}

export const MELEE_WEAPON_TYPES = new Set<WeaponTypeKey>(['sword', 'claymore', 'polearm'])

export const TEAM_INFUSION_COND_KEYS = new Set<string>([
  'Bennett:activeInArea',
  'Chongyun:skill',
  'Candace:afterBurst',
  'Somnia:cycloneActive',
  'Somnia:multiplication',
])

export function isTeamInfusionConditional(sheet: string, name: string): boolean {
  return TEAM_INFUSION_COND_KEYS.has(`${sheet}:${name}`)
}

export interface ReactionOptionInfo {
  mode: ReactionMode
  labelChs: string
  labelEn: string
}

const ALL_REACTION_OPTIONS: Record<ReactionMode, ReactionOptionInfo> = {
  none: { mode: 'none', labelChs: '无反应 (直伤)', labelEn: 'No Reaction' },
  vaporize: { mode: 'vaporize', labelChs: '蒸发 (Vaporize)', labelEn: 'Vaporize' },
  melt: { mode: 'melt', labelChs: '融化 (Melt)', labelEn: 'Melt' },
  aggravate: { mode: 'aggravate', labelChs: '超激化 (Aggravate)', labelEn: 'Aggravate' },
  spread: { mode: 'spread', labelChs: '蔓激化 (Spread)', labelEn: 'Spread' },
}

export function getReactionsForElements(elements: ReadonlySet<string>): ReactionOptionInfo[] {
  const out: ReactionOptionInfo[] = [ALL_REACTION_OPTIONS.none]
  if (elements.has('pyro') || elements.has('hydro')) {
    out.push(ALL_REACTION_OPTIONS.vaporize)
  }
  if (elements.has('pyro') || elements.has('cryo')) {
    out.push(ALL_REACTION_OPTIONS.melt)
  }
  if (elements.has('electro')) {
    out.push(ALL_REACTION_OPTIONS.aggravate)
  }
  if (elements.has('dendro')) {
    out.push(ALL_REACTION_OPTIONS.spread)
  }
  return out
}

export interface AvailableReactionParams {
  charElement?: string
  weaponType?: WeaponTypeKey
  targetElement?: string
  activeInfusion?: string
  activeMember?: '0' | '1' | '2' | '3'
  teammates?: ReadonlyArray<{
    character: { key: string; constellation: number }
  }>
  conditionals?: ReadonlyArray<{
    src: string
    sheet: string
    name: string
    value: number | string
  }>
}

function isCondTruthy(val: number | string | undefined, expectedStr?: string): boolean {
  if (val === undefined || val === null || val === '' || val === 0 || val === '0') return false
  if (expectedStr !== undefined) return val === expectedStr || val === 1 || val === 'on'
  return typeof val === 'number' ? val > 0 : Boolean(val)
}

export function getAvailableReactionOptions(params: AvailableReactionParams): ReactionOptionInfo[] {
  const elements = new Set<string>()
  if (params.charElement && params.charElement !== 'physical') {
    elements.add(params.charElement)
  }
  if (params.targetElement && params.targetElement !== 'physical') {
    elements.add(params.targetElement)
  }
  if (params.activeInfusion && params.activeInfusion !== 'physical') {
    elements.add(params.activeInfusion)
  }

  const isMainOnField = !params.activeMember || params.activeMember === '0'
  const isMelee = !params.weaponType || MELEE_WEAPON_TYPES.has(params.weaponType)
  if (isMainOnField && isMelee && params.teammates && params.conditionals) {
    params.teammates.slice(0, 3).forEach((mate, idx) => {
      const src = String(idx + 1)
      const mateConds = params.conditionals!.filter((c) => c.src === src)
      const findVal = (sheet: string, name: string) =>
        mateConds.find((c) => c.sheet === sheet && c.name === name)?.value

      if (
        mate.character.key === 'Bennett' &&
        mate.character.constellation >= 6 &&
        isCondTruthy(findVal('Bennett', 'activeInArea'), 'activeInArea')
      ) {
        elements.add('pyro')
      }
      if (
        mate.character.key === 'Chongyun' &&
        isCondTruthy(findVal('Chongyun', 'skill'), 'activeInArea')
      ) {
        elements.add('cryo')
      }
      if (
        mate.character.key === 'Candace' &&
        isCondTruthy(findVal('Candace', 'afterBurst'))
      ) {
        elements.add('hydro')
      }
      if (
        mate.character.key === 'Somnia' &&
        isCondTruthy(findVal('Somnia', 'cycloneActive')) &&
        isCondTruthy(findVal('Somnia', 'multiplication'))
      ) {
        elements.add('electro')
      }
    })
  }

  return getReactionsForElements(elements)
}
