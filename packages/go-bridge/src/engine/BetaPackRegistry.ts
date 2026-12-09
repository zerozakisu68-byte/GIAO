import type {
  ArtifactSetKey,
  CharacterKey,
  ElementKey,
  WeaponKey,
} from '@genshin-optimizer/gi/consts'
import type { IArtifact, ICharacter, IWeapon } from '@genshin-optimizer/gi/good'
import type { Preset } from '@genshin-optimizer/game-opt/engine'
import type { NumNode } from '@genshin-optimizer/pando/engine'
import {
  cmpEq,
  cmpGE,
  cmpGT,
  cmpLE,
  cmpLT,
  cmpNE,
  constant,
  lookup,
  max,
  min,
  prod,
  subscript,
  sum,
  sumfrac,
} from '@genshin-optimizer/pando/engine'
import type { Tag, TagMapNodeEntries } from '@genshin-optimizer/gi/formula'
import {
  enemy,
  enemyDebuff,
  own,
  ownBuff,
  percent,
  Read,
  teamBuff,
  withMember,
  withPreset,
} from '@genshin-optimizer/gi/formula'
import type { CondCatalogMap } from './CondCatalog'
import type {
  CharacterNameMeta,
  ConditionalInput,
  FormulaTargetOption,
  GameNamesBundle,
  WeaponNameMeta,
} from './OptimizerAdapter'

export type ArtifactSetNameMeta = GameNamesBundle['artifactSets'][string]

export interface BetaPackManifest {
  packVersion: string
  gameBetaVersion: string
  characters: string[]
  weapons: string[]
  artifactSets: string[]
  assets: {
    characters: Record<string, string>
    weapons: Record<string, string>
    artifactSets: Record<string, Record<string, string>>
  }
}

export interface BetaMemberContext {
  src: '0' | '1' | '2' | '3'
  character: ICharacter
  weapon: IWeapon
  artifacts: readonly IArtifact[]
  isActive: boolean
  activeMember: '0' | '1' | '2' | '3'
  conditionals: readonly ConditionalInput[]
  allMembers: ReadonlyArray<{
    src: '0' | '1' | '2' | '3'
    character: ICharacter
    weapon: IWeapon
    setCounts: Record<string, number>
  }>
}

export interface BetaStandardDmgParams {
  stat: 'atk' | 'hp' | 'def'
  mult: number
  ele: ElementKey | 'physical'
  move: 'normal' | 'charged' | 'plunging' | 'skill' | 'burst' | 'elemental'
  extraDmg_?: NumNode
  extraCritRate_?: NumNode
  extraCritDMG_?: NumNode
  extraBaseDmg?: NumNode
  multScale?: NumNode
  preset?: Preset
}

export interface BetaStellarDirectDmgParams {
  variant: 'stellarconduct' | 'stellarswirl'
  resist: ElementKey
  stat: 'atk' | 'hp' | 'def'
  mult: number
  reactionMult?: number
  extraVariantDmg_?: NumNode
  extraBaseDmg_?: NumNode
  extraBaseDmg?: NumNode
  extraSpecialDmg_?: NumNode
  extraCritRate_?: NumNode
  extraCritDMG_?: NumNode
  extraElevation?: NumNode
  multScale?: NumNode
  preset?: Preset
}

export interface BetaPandoSdk {
  sum: typeof sum
  prod: typeof prod
  min: typeof min
  max: typeof max
  constant: typeof constant
  percent: typeof percent
  cmpEq: typeof cmpEq
  cmpNE: typeof cmpNE
  cmpGE: typeof cmpGE
  cmpLE: typeof cmpLE
  cmpGT: typeof cmpGT
  cmpLT: typeof cmpLT
  lookup: typeof lookup
  sumfrac: typeof sumfrac
  subscript: typeof subscript
  Read: typeof Read
  own: typeof own
  ownBuff: typeof ownBuff
  teamBuff: typeof teamBuff
  enemy: typeof enemy
  enemyDebuff: typeof enemyDebuff
  withMember: typeof withMember
  withPreset: typeof withPreset
  buildStandardDmgNode: (params: BetaStandardDmgParams) => NumNode
  buildStellarDirectDmgNode: (params: BetaStellarDirectDmgParams) => NumNode
}

export interface BetaPackPlugin {
  manifest: BetaPackManifest
  gameNamesPatch: {
    characters: Record<string, CharacterNameMeta>
    weapons: Record<string, WeaponNameMeta>
    artifactSets: Record<string, ArtifactSetNameMeta>
  }
  condCatalogPatch: CondCatalogMap
  formulaNamesPatch: Record<string, Record<string, { chs: string; en: string }>>
  specialReactionMetaPatch: Record<
    string,
    {
      variant: 'stellarconduct' | 'stellarswirl'
      resist: ElementKey
      reactionMult: number
    }
  >
  listCharacterFormulas: (charKey: string) => FormulaTargetOption[]
  buildTeamEntries: (
    ctx: {
      members: BetaMemberContext[]
      activeMember: '0' | '1' | '2' | '3'
      conditionals: readonly ConditionalInput[]
    },
    sdk: BetaPandoSdk
  ) => TagMapNodeEntries
  buildTargetNode: (
    tag: Tag,
    ctx: {
      member0: BetaMemberContext
      members: BetaMemberContext[]
      activeMember: '0' | '1' | '2' | '3'
      conditionals: readonly ConditionalInput[]
      preset?: Preset
    },
    sdk: BetaPandoSdk
  ) => NumNode | null
  getStellarExtraBuckets?: (
    variant: 'stellarconduct' | 'stellarswirl',
    ctx: {
      members: BetaMemberContext[]
      activeMember: '0' | '1' | '2' | '3'
      conditionals: readonly ConditionalInput[]
    },
    sdk: BetaPandoSdk
  ) => {
    baseDmgNodes?: NumNode[]
    specialDmgNodes?: NumNode[]
    directDmgIncNodes?: NumNode[]
  }
}

let registeredPack: BetaPackPlugin | null = null
let registeredAssetsDir: string | null = null

export function registerBetaPack(
  plugin: BetaPackPlugin | null,
  assetsDir?: string | null
): void {
  registeredPack = plugin
  registeredAssetsDir = plugin ? (assetsDir ?? null) : null
}

export function getRegisteredBetaPack(): BetaPackPlugin | null {
  return registeredPack
}

export function getRegisteredBetaAssetsDir(): string | null {
  return registeredAssetsDir
}

export function isBetaCharacterKey(key: string): boolean {
  return Boolean(registeredPack?.manifest.characters.includes(key))
}

export function isBetaWeaponKey(key: string): boolean {
  return Boolean(registeredPack?.manifest.weapons.includes(key))
}

export function isBetaArtifactSetKey(key: string): boolean {
  return Boolean(registeredPack?.manifest.artifactSets.includes(key))
}

export function getBetaCharSet(): Set<CharacterKey> {
  return new Set((registeredPack?.manifest.characters ?? []) as CharacterKey[])
}

export function getBetaWeaponSet(): Set<WeaponKey> {
  return new Set((registeredPack?.manifest.weapons ?? []) as WeaponKey[])
}

export function getBetaArtifactSetSet(): Set<ArtifactSetKey> {
  return new Set((registeredPack?.manifest.artifactSets ?? []) as ArtifactSetKey[])
}
