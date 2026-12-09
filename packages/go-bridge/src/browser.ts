import { applyCapturedRollMetadata } from './engine/CaptureRolls'
import type { SubstatKey } from '@genshin-optimizer/gi/consts'
import { allSubstatKeys } from '@genshin-optimizer/gi/consts'
import type { IArtifact } from '@genshin-optimizer/gi/good'
import {
  getArtifactEfficiency,
  getArtifactMeta,
  getMainStatDisplayValue,
} from '@genshin-optimizer/gi/util'
import gameNamesData from './generated/game_names.json' with { type: 'json' }
import type { ArtifactRVEvaluation, GameNamesBundle } from './engine/OptimizerAdapter'
import { computeEffectiveRosterTalents } from './engine/PureHelpers'
import { enrichGameNames } from './engine/Reactions'

export * from './i18n/localeMapper'
export type { BetaPackManifest } from './engine/BetaPackRegistry'
export * from './engine/CondCatalog'
export * from './engine/PureHelpers'
export * from './engine/FormulaNames'
export * from './engine/Reactions'

export function getGameNames(): GameNamesBundle {
  return enrichGameNames(gameNamesData as unknown as GameNamesBundle)
}

export function getEffectiveRosterTalents(
  charKey: string,
  constellation: number,
  base: { auto: number; skill: number; burst: number },
  gameNames?: GameNamesBundle | null
) {
  return computeEffectiveRosterTalents(charKey, constellation, base, gameNames ?? getGameNames())
}

export function evaluateArtifactRV(
  artifact: IArtifact,
  substatFilter: readonly SubstatKey[] = allSubstatKeys
): ArtifactRVEvaluation {
  const filterSet = new Set<SubstatKey>(substatFilter)
  const { currentEfficiency, maxEfficiency } = getArtifactEfficiency(artifact, filterSet)
  const artifactMeta = applyCapturedRollMetadata(artifact,getArtifactMeta(artifact).artifactMeta)
  const mainStatVal = getMainStatDisplayValue(
    artifact.mainStatKey,
    artifact.rarity,
    artifact.level
  )
  const exactEfficiency = artifactMeta.substats.reduce((n,s,i)=>n+(filterSet.has(artifact.substats[i]!.key as SubstatKey)?s.efficiency:0),0)
  const effectiveEfficiency = 'captureRollRecords' in artifact ? exactEfficiency : currentEfficiency
  return {
    mainStatVal,
    currentRV: effectiveEfficiency * 100,
    maxRV: (maxEfficiency + effectiveEfficiency - currentEfficiency) * 100,
    substatBreakdown: artifact.substats.map((sub, idx) => ({
      key: sub.key,
      value: sub.value,
      rolls: artifactMeta.substats[idx]?.rolls ?? [],
      efficiency: (artifactMeta.substats[idx]?.efficiency ?? 0) * 100,
    })),
  }
}

export {
  allArtifactRarityKeys,
  allArtifactSetKeys,
  allArtifactSlotKeys,
  allCharacterKeys,
  allMainStatKeys,
  allSubstatKeys,
  allWeaponKeys,
  artSlotMainKeys,
  charKeyToLocCharKey,
  type ArtifactRarity,
  type ArtifactSetKey,
  type ArtifactSlotKey,
  type CharacterKey,
  type MainStatKey,
  type SubstatKey,
  type WeaponKey,
} from '@genshin-optimizer/gi/consts'

export type {
  ApplyDiffOptions,
  ApplyDiffResult,
  ArtifactDiffItem,
  ArtifactDiffKind,
  ArtifactDiffSummary,
  DiffInventoryDomain,
  InvalidUpgradeBinding,
} from './good/diffMerge'
export type {
  DatabaseSlotMeta,
  SavedCharacterBuild,
  SavedMemberOptConfig,
  SavedMultiOptFrame,
  SavedTeamPreset,
  SavedTeamTeammate,
  SnapshotMeta,
} from './storage/FileDBStorage'
export type {
  ArtifactRVEvaluation,
  BuffDeltaStatKey,
  BuffImpactPreview,
  BuffStatDelta,
  BuildEvaluationResult,
  CharacterNameMeta,
  ConditionalInput,
  ConditionalProbe,
  CritRebalanceMode,
  CustomBonusBuffs,
  CustomConstraintInput,
  EnemyConfig,
  EvaluatedFormulaItem,
  EvaluatedReactionItem,
  EvaluatedStats,
  FormulaDebugNode,
  FormulaGroup,
  FormulaTargetOption,
  FullDamageSheetRequest,
  FullDamageSheetResponse,
  GameNamesBundle,
  InspectFormulaBreakdownItem,
  InspectFormulaRequest,
  InspectFormulaResponse,
  LiveTeamSnapshotRequest,
  LiveTeamSnapshotResponse,
  LiveTeammateStats,
  MultiOptFrame,
  MultiOptFrameBreakdown,
  OptimizeArtifactsRequest,
  OptimizeArtifactsResponse,
  OptimizedBuildEntry,
  ReceivedTeamBuffItem,
  SetSwapCandidateInput,
  SetSwapCompareEntry,
  SetSwapCompareRequest,
  SetSwapCompareResponse,
  SheetConditionalDef,
  SubstatPriorityItem,
  TeammateInput,
  TeammateStatOverrides,
  WeaponNameMeta,
} from './engine/OptimizerAdapter'
export {
  allElementKeys,
  allWeaponTypeKeys,
  type ElementKey,
  type WeaponTypeKey,
} from '@genshin-optimizer/gi/consts'
export type {
  ICachedArtifact,
  ICachedCharacter,
  ICachedWeapon,
  PandoStatFilter,
} from '@genshin-optimizer/gi/db'
export type { IArtifact, ICharacter, IGOOD, ISubstat, IWeapon } from '@genshin-optimizer/gi/good'
export type { Tag } from '@genshin-optimizer/gi/formula'
export type { Progress } from '@genshin-optimizer/game-opt/solver'

export { getMainStatValue } from '@genshin-optimizer/gi/util'

export { resolveCharacterDefaults, syncTeamCharacter } from './engine/CharacterDefaults'

export type { WeaponCompareCandidate, WeaponCompareRequest, WeaponCompareEntry, WeaponCompareResponse } from './engine/OptimizerAdapter'

export * from './engine/CharacterMechanics'
export * from './engine/ArtifactConditionRules'

export * from './engine/InvestmentScenarios'
export * from './engine/StellarField'
export * from './engine/ConditionalLimits'

export type {MainStatCompareRequest,MainStatCompareRow,MainStatCompareResponse} from './engine/MainStatCompare'
export * from './engine/SupportBuffCaps'

export type { ExtremePanelRequest, ExtremePanelResponse, ExtremePanelProgress } from './engine/ExtremePanel'
