import {
  allArtifactSlotKeys,
  getMainStatValue,
  type CustomBonusBuffs,
  type FormulaDebugNode,
  type GameNamesBundle,
  type ICachedArtifact,
  type InspectFormulaBreakdownItem,
  type InspectFormulaResponse,
  type UiLocale,
} from '@giao/go-bridge'
import { getCharName, getSlotName, getStatName, getWeaponName } from './gameDisplay'

export type FormulaEquationPart =
  | { kind: 'term'; label: string; valueText: string; highlight?: 'result' | 'pct' }
  | { kind: 'op'; text: string }

export interface FormulaDetailSubItem {
  label: string
  valueText: string
}

export interface FormulaDetailRow {
  label: string
  valueText: string
  contributionText?: string
  subItems?: FormulaDetailSubItem[]
}

export interface ExplainedFormula {
  isStat: boolean
  displayTitle: string
  symbolicFormula: string
  numericFormula: string
  equation: FormulaEquationPart[]
  detailRows: FormulaDetailRow[]
  summaryChips: InspectFormulaBreakdownItem[]
  note?: string
}

export interface FormulaExplainTeammate {
  charKey?: string
  weaponKey?: string
}

export interface FormulaExplainContext {
  charKey?: string
  weaponKey?: string
  artifacts?: readonly ICachedArtifact[]
  teamElements?: readonly string[]
  teammates?: readonly FormulaExplainTeammate[]
  customBuffs?: CustomBonusBuffs | null
}

function buildFormulaLines(equation: FormulaEquationPart[]): { symbolicFormula: string; numericFormula: string } {
  if (equation.length === 0) return { symbolicFormula: '', numericFormula: '' }
  const eqIdx = equation.findIndex((p) => p.kind === 'op' && p.text === '=')
  const lhs = eqIdx >= 0 ? equation.slice(eqIdx + 1) : equation
  const rhs = eqIdx >= 0 ? equation.slice(0, eqIdx) : []

  const joinParts = (parts: FormulaEquationPart[], mode: 'label' | 'value') =>
    parts
      .map((p) => (p.kind === 'op' ? p.text : mode === 'label' ? p.label : p.valueText))
      .join(' ')
      .replace(/\(\s+/g, '(')
      .replace(/\s+\)/g, ')')
      .replace(/\s+,/g, ',')

  if (rhs.length === 0) {
    return {
      symbolicFormula: joinParts(lhs, 'label'),
      numericFormula: joinParts(lhs, 'value'),
    }
  }
  return {
    symbolicFormula: `${joinParts(lhs, 'label')} = ${joinParts(rhs, 'label')}`,
    numericFormula: `${joinParts(lhs, 'value')} = ${joinParts(rhs, 'value')}`,
  }
}

type CompositeStatKey = 'hp' | 'atk' | 'def'

const ELEMENT_RESONANCE_LABEL: Record<string, { chs: string; en: string }> = {
  pyro: { chs: '双火共鸣', en: 'Pyro Resonance' },
  hydro: { chs: '双水共鸣', en: 'Hydro Resonance' },
  cryo: { chs: '双冰共鸣', en: 'Cryo Resonance' },
  dendro: { chs: '双草共鸣', en: 'Dendro Resonance' },
  geo: { chs: '双岩共鸣', en: 'Geo Resonance' },
}

const VALID_RESONANCE_STAT: Record<string, readonly string[]> = {
  pyro: ['atk_'],
  hydro: ['hp_'],
  cryo: ['critRate_'],
  geo: ['all_dmg_', 'dmg_'],
  dendro: ['eleMas'],
}

const STAT_KEY_LABELS: Record<string, { chs: string; en: string }> = {
  hp: { chs: '生命值上限', en: 'Max HP' },
  atk: { chs: '攻击力', en: 'ATK' },
  def: { chs: '防御力', en: 'DEF' },
  eleMas: { chs: '元素精通', en: 'Elemental Mastery' },
  enerRech_: { chs: '元素充能效率', en: 'Energy Recharge' },
  critRate_: { chs: '暴击率', en: 'CRIT Rate' },
  critDMG_: { chs: '暴击伤害', en: 'CRIT DMG' },
  heal_: { chs: '治疗加成', en: 'Healing Bonus' },
  all_dmg_: { chs: '全伤害加成', en: 'All DMG Bonus' },
  pyro_dmg_: { chs: '火元素伤害加成', en: 'Pyro DMG Bonus' },
  hydro_dmg_: { chs: '水元素伤害加成', en: 'Hydro DMG Bonus' },
  electro_dmg_: { chs: '雷元素伤害加成', en: 'Electro DMG Bonus' },
  cryo_dmg_: { chs: '冰元素伤害加成', en: 'Cryo DMG Bonus' },
  anemo_dmg_: { chs: '风元素伤害加成', en: 'Anemo DMG Bonus' },
  geo_dmg_: { chs: '岩元素伤害加成', en: 'Geo DMG Bonus' },
  dendro_dmg_: { chs: '草元素伤害加成', en: 'Dendro DMG Bonus' },
  physical_dmg_: { chs: '物理伤害加成', en: 'Physical DMG Bonus' },
}

const COMPOSITE_COPY: Record<
  CompositeStatKey,
  { base: { chs: string; en: string }; pct: { chs: string; en: string }; flat: { chs: string; en: string } }
> = {
  hp: {
    base: { chs: '基础生命', en: 'Base HP' },
    pct: { chs: '生命值%', en: 'HP%' },
    flat: { chs: '固定生命', en: 'Flat HP' },
  },
  atk: {
    base: { chs: '基础攻击', en: 'Base ATK' },
    pct: { chs: '攻击力%', en: 'ATK%' },
    flat: { chs: '固定攻击', en: 'Flat ATK' },
  },
  def: {
    base: { chs: '基础防御', en: 'Base DEF' },
    pct: { chs: '防御力%', en: 'DEF%' },
    flat: { chs: '固定防御', en: 'Flat DEF' },
  },
}

export function formatFormulaNumber(val: number | string, isPct?: boolean): string {
  if (typeof val !== 'number') return String(val)
  if (!Number.isFinite(val)) return '0'
  if (isPct) {
    const pct = val * 100
    if (Math.abs(pct - Math.round(pct)) < 0.05) return `${Math.round(pct)}%`
    return `${pct.toFixed(1)}%`
  }
  if (Math.abs(val) < 10 && Math.abs(val - Math.round(val)) > 0.001) {
    return val.toFixed(3)
  }
  if (Math.abs(val - Math.round(val)) < 0.05) {
    return Math.round(val).toLocaleString('en-US')
  }
  return val.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

function formatSignedValue(val: number, isPct?: boolean): string {
  const absText = formatFormulaNumber(Math.abs(val), isPct)
  return val < 0 ? `−${absText}` : `+${absText}`
}

function isNumericLiteralNode(node: FormulaDebugNode): boolean {
  return /^\[\s*-?[\d.eE+-]+\s*\]\s*-?[\d.eE+-]+\s*$/.test(node.formula.trim())
}

function isMiscTaggedConstantNode(node: FormulaDebugNode): boolean {
  return /^\[\s*-?[\d.eE+-]+\s*\]\s*tag\(\{\s*misc\._\s*\},\s*-?[\d.eE+-]+\s*\)\s*$/.test(node.formula.trim())
}

function findMatchingKeyName(
  formula: string,
  gameNames: GameNamesBundle | null | undefined,
  locale: UiLocale
): { kind: 'char' | 'weapon' | 'set'; key: string; name: string } | null {
  if (!gameNames) return null
  const tokens = formula.match(/\b[A-Z][A-Za-z0-9_]{2,}\b/g)
  if (!tokens) return null
  for (const tok of tokens) {
    if (gameNames.characters[tok]?.[locale]) {
      return { kind: 'char', key: tok, name: gameNames.characters[tok]![locale] }
    }
    if (gameNames.artifactSets[tok]?.[locale]) {
      return { kind: 'set', key: tok, name: gameNames.artifactSets[tok]![locale] }
    }
    if (gameNames.weapons[tok]?.[locale]) {
      return { kind: 'weapon', key: tok, name: gameNames.weapons[tok]![locale] }
    }
  }
  return null
}

function findMatchingKeyNameInTree(
  node: FormulaDebugNode,
  gameNames: GameNamesBundle | null | undefined,
  locale: UiLocale,
  maxDepth = 2
): { kind: 'char' | 'weapon' | 'set'; key: string; name: string } | null {
  const direct = findMatchingKeyName(node.formula, gameNames, locale)
  if (direct) return direct
  if (maxDepth <= 0 || !node.deps?.length) return null
  for (const child of node.deps) {
    const found = findMatchingKeyNameInTree(child, gameNames, locale, maxDepth - 1)
    if (found) return found
  }
  return null
}

function hasDescendantFormula(node: FormulaDebugNode, pattern: RegExp): boolean {
  if (pattern.test(node.formula)) return true
  if (!node.deps) return false
  return node.deps.some((d) => hasDescendantFormula(d, pattern))
}

function detectSourceSlotIndex(node: FormulaDebugNode, maxDepth = 3): number | null {
  let zeroSeen = false
  const walk = (n: FormulaDebugNode, depth: number): number | null => {
    const m = n.formula.match(/matching\s*\{\s*([0-3])\s+/)
    if (m?.[1]) {
      const idx = Number(m[1])
      if (idx > 0) return idx
      zeroSeen = true
    }
    if (depth <= 0 || !n.deps?.length) return null
    for (const child of n.deps) {
      const found = walk(child, depth - 1)
      if (found !== null && found > 0) return found
    }
    return null
  }
  const nonZero = walk(node, maxDepth)
  if (nonZero !== null) return nonZero
  return zeroSeen ? 0 : null
}

interface ArtifactStatBreakdown {
  total: number
  subItems: FormulaDetailSubItem[]
}

function extractArtifactBreakdown(
  artifacts: readonly ICachedArtifact[] | undefined,
  statKey: string,
  gameNames: GameNamesBundle | null | undefined,
  locale: UiLocale
): ArtifactStatBreakdown | null {
  if (!artifacts || artifacts.length === 0) return null
  const chs = locale === 'chs'
  const isPct = statKey.endsWith('_')
  const bySlotOrder = new Map<string, number>(allArtifactSlotKeys.map((k, i) => [k, i]))
  const sorted = [...artifacts].sort((a, b) => (bySlotOrder.get(a.slotKey) ?? 9) - (bySlotOrder.get(b.slotKey) ?? 9))

  let total = 0
  const subItems: FormulaDetailSubItem[] = []

  for (const art of sorted) {
    const slotLabel = getSlotName(gameNames ?? null, art.slotKey, locale)
    if (art.mainStatKey === statKey) {
      let mainVal = 0
      try {
        mainVal = getMainStatValue(art.mainStatKey, art.rarity, art.level)
      } catch {
        mainVal = 0
      }
      if (!Number.isFinite(mainVal) || (mainVal === 0 && art.mainStatVal > 0)) {
        mainVal = isPct ? art.mainStatVal / 100 : art.mainStatVal
      }
      if (Math.abs(mainVal) > 1e-6) {
        total += mainVal
        subItems.push({
          label: chs ? `${slotLabel} · 主词条` : `${slotLabel} Main`,
          valueText: formatSignedValue(mainVal, isPct),
        })
      }
    }

    for (const sub of art.substats ?? []) {
      if (sub.key !== statKey) continue
      const raw = sub.accurateValue || sub.value || 0
      const subVal = isPct ? raw / 100 : raw
      if (Math.abs(subVal) > 1e-6) {
        total += subVal
        subItems.push({
          label: chs ? `${slotLabel} · 副词条` : `${slotLabel} Sub`,
          valueText: formatSignedValue(subVal, isPct),
        })
      }
    }
  }

  if (subItems.length === 0) return null
  return { total, subItems }
}

function matchesArtifactSum(nodeVal: number, artTotal: number, isPct: boolean): boolean {
  const tol = isPct ? 0.0025 : Math.max(0.6, Math.abs(artTotal) * 0.005)
  return Math.abs(nodeVal - artTotal) <= tol
}

function readCustomBuffDecimal(customBuffs: CustomBonusBuffs | null | undefined, statKey: string): number | null {
  if (!customBuffs) return null
  const raw =
    statKey === 'all_dmg_'
      ? customBuffs.dmg_
      : (customBuffs as Record<string, number | undefined>)[statKey]
  if (typeof raw !== 'number' || !Number.isFinite(raw) || Math.abs(raw) < 1e-6) return null
  return statKey.endsWith('_') ? raw / 100 : raw
}

function countElementInTeam(teamElements: readonly string[] | undefined, ele: string): number {
  if (!teamElements) return 0
  return teamElements.filter((e) => e === ele).length
}

function isStrictElementalResonance(
  formula: string,
  statKind: string | undefined
): { ele: string; subKind?: 'dendro1' | 'dendro2' } | null {
  // Real Pando resonance.ts always wraps in:
  // prod(thres({ !name !src !dst iso team common.count | <ele> }, 2, ...), thres(sum(...), 4, 1))
  const m = formula.match(
    /prod\(thres\(\{\s*!name !src !dst iso team common\.count\s*\|\s*(pyro|hydro|cryo|geo|dendro)\s*\}\s*,\s*2,/
  )
  if (!m?.[1]) return null
  const ele = m[1]
  const hasPartyGate = formula.includes('thres(sum(') || formula.includes('reso own cond.')
  if (!hasPartyGate) return null
  if (statKind && VALID_RESONANCE_STAT[ele] && !VALID_RESONANCE_STAT[ele]!.includes(statKind)) {
    return null
  }
  if (ele === 'dendro') {
    if (formula.includes('nearbyDendro1')) return { ele, subKind: 'dendro1' }
    if (formula.includes('nearbyDendro2')) return { ele, subKind: 'dendro2' }
  }
  return { ele }
}

interface DescribedSource {
  label: string
  groupKey?: string
  groupSubLabel?: string
  isArtifactLiteral?: boolean
  isGeoResoAdjust?: boolean
}

function describeSourceNode(
  node: FormulaDebugNode,
  opts: {
    locale: UiLocale
    gameNames?: GameNamesBundle | null
    context?: FormulaExplainContext | null
    statKind?: string
    inBase?: boolean
    baseLitUsed?: { value: boolean }
    artifactLitUsed?: { value: boolean }
    customLitUsed?: { value: boolean }
    dendroBaseLitUsed?: { value: boolean }
    artTotal?: number | null
  }
): DescribedSource {
  const {
    locale,
    gameNames,
    context,
    statKind,
    inBase,
    baseLitUsed,
    artifactLitUsed,
    customLitUsed,
    dendroBaseLitUsed,
    artTotal,
  } = opts
  const chs = locale === 'chs'
  const f = node.formula
  const selfCharName =
    context?.charKey && gameNames ? getCharName(gameNames, context.charKey, locale) : null
  const selfWeaponName =
    context?.weaponKey && gameNames ? getWeaponName(gameNames, context.weaponKey, locale) : null

  const ascThresMatch = f.match(/thres\(\{\s*!dst iso own char\.ascension\s*\}\s*,\s*(\d+)/)
  const constThresMatch = f.match(/thres\(\{\s*!dst iso own char\.constellation\s*\}\s*,\s*(\d+)/)

  // 1. Named character / artifact set / weapon sheet (search deps for stackTmp/stackIn team buffs!)
  const isStackTeamBuff = f.includes('stackTmp.') || f.includes('stackIn.')
  const named = isStackTeamBuff
    ? findMatchingKeyNameInTree(node, gameNames, locale, 2)
    : findMatchingKeyName(f, gameNames, locale)
  if (named) {
    if (named.kind === 'set') {
      const pcMatch = f.match(/common\.count\s*\}\s*,\s*(2|4)\b/)
      const tierLabel =
        pcMatch?.[1] === '2'
          ? chs ? '2件套' : '2pc'
          : pcMatch?.[1] === '4'
            ? chs ? '4件套' : '4pc'
            : undefined
      return {
        label: chs ? `${named.name}（套装）` : `${named.name} (Set)`,
        groupKey: `set:${named.key}`,
        groupSubLabel: tierLabel,
      }
    }
    if (named.kind === 'weapon') {
      return { label: chs ? `${named.name}（武器）` : `${named.name} (Weapon)` }
    }
    // Character sheet: distinguish A1/A4 passive or constellation vs active skill/burst buff
    if (ascThresMatch?.[1] === '4') {
      return { label: chs ? `${named.name} · 固有天赋2` : `${named.name} A4` }
    }
    if (ascThresMatch?.[1] === '1') {
      return { label: chs ? `${named.name} · 固有天赋1` : `${named.name} A1` }
    }
    if (constThresMatch?.[1] && !f.includes('cond.')) {
      return { label: chs ? `${named.name} · ${constThresMatch[1]}命` : `${named.name} C${constThresMatch[1]}` }
    }
    return { label: chs ? `${named.name} · 技能增益` : `${named.name} buff` }
  }

  // 2. Strict elemental resonance (verified 4-member gate + matching stat)
  const reso = isStrictElementalResonance(f, statKind)
  if (reso) {
    const baseLabel = ELEMENT_RESONANCE_LABEL[reso.ele]
    if (baseLabel) {
      if (reso.ele === 'dendro') {
        const subLabel =
          reso.subKind === 'dendro1'
            ? chs ? '燃烧/原激化/绽放' : 'Burning/Quicken/Bloom'
            : reso.subKind === 'dendro2'
              ? chs ? '激化/超绽放/烈绽放' : 'Aggravate/Spread/Hyperbloom'
              : chs ? '基础' : 'Base'
        return {
          label: chs ? baseLabel.chs : baseLabel.en,
          groupKey: 'reso:dendro',
          groupSubLabel: subLabel,
        }
      }
      if (reso.ele === 'geo') {
        return { label: chs ? baseLabel.chs : baseLabel.en, groupKey: 'reso:geo' }
      }
      return { label: chs ? baseLabel.chs : baseLabel.en }
    }
  }

  // 3. Weapon refinement / passive (disambiguate self weapon vs teammate weapon like Xiphos/Key)
  if (f.includes('weapon.refinement')) {
    const isConversion = /premod\.(hp|atk|def|eleMas|enerRech_)|final\.(hp|atk|def|eleMas|enerRech_)/.test(f)
    const slotIdx = detectSourceSlotIndex(node)
    if (slotIdx !== null && slotIdx > 0) {
      const tm = context?.teammates?.[slotIdx - 1]
      const tmWeaponName =
        tm?.weaponKey && gameNames ? getWeaponName(gameNames, tm.weaponKey, locale) : null
      if (tmWeaponName) {
        return {
          label: isConversion
            ? chs ? `${tmWeaponName} · 被动转化` : `${tmWeaponName} conversion`
            : chs ? `${tmWeaponName} · 武器被动` : `${tmWeaponName} passive`,
        }
      }
      return {
        label: isConversion
          ? chs ? '队友武器被动转化' : 'Teammate weapon conversion'
          : chs ? '队友武器被动' : 'Teammate weapon passive',
      }
    }
    if (selfWeaponName) {
      return {
        label: isConversion
          ? chs ? `${selfWeaponName} · 被动转化` : `${selfWeaponName} conversion`
          : chs ? `${selfWeaponName} · 武器被动` : `${selfWeaponName} passive`,
      }
    }
    return {
      label: isConversion
        ? chs ? '武器被动转化' : 'Weapon passive conversion'
        : chs ? '武器被动效果' : 'Weapon passive',
    }
  }

  // 4. Character passive talents / constellations (resolve slot owner so teammate passives never blame self)
  if (ascThresMatch?.[1] === '4' || ascThresMatch?.[1] === '1' || constThresMatch?.[1]) {
    const slotIdx = detectSourceSlotIndex(node)
    const ownerCharName =
      slotIdx !== null && slotIdx > 0
        ? context?.teammates?.[slotIdx - 1]?.charKey && gameNames
          ? getCharName(gameNames, context.teammates[slotIdx - 1]!.charKey!, locale)
          : null
        : selfCharName

    if (ascThresMatch?.[1] === '4') {
      return {
        label: ownerCharName
          ? chs ? `${ownerCharName} · 固有天赋2` : `${ownerCharName} A4`
          : chs ? '角色固有天赋2' : 'Character A4',
      }
    }
    if (ascThresMatch?.[1] === '1') {
      return {
        label: ownerCharName
          ? chs ? `${ownerCharName} · 固有天赋1` : `${ownerCharName} A1`
          : chs ? '角色固有天赋1' : 'Character A1',
      }
    }
    if (constThresMatch?.[1]) {
      return {
        label: ownerCharName
          ? chs ? `${ownerCharName} · ${constThresMatch[1]}命` : `${ownerCharName} C${constThresMatch[1]}`
          : chs ? `角色 ${constThresMatch[1]} 命` : `Character C${constThresMatch[1]}`,
      }
    }
  }

  // 5. Character / weapon growth curves & ascensions
  if (f.includes('GROW_CURVE_')) {
    if (hasDescendantFormula(node, /weapon\.lvl/)) {
      if (inBase) return { label: chs ? '武器等级白值' : 'Weapon level ATK' }
      return {
        label: selfWeaponName
          ? chs ? `${selfWeaponName} · 副词条` : `${selfWeaponName} substat`
          : chs ? '武器副词条' : 'Weapon substat',
      }
    }
    if (hasDescendantFormula(node, /char\.lvl/)) {
      return { label: chs ? '角色等级基础' : 'Character level base' }
    }
  }
  if (f.includes('char.ascension')) {
    if (inBase) return { label: chs ? '角色突破基础' : 'Character ascension base' }
    return {
      label: selfCharName
        ? chs ? `${selfCharName} · 突破属性` : `${selfCharName} ascension`
        : chs ? '角色突破属性' : 'Character ascension stat',
    }
  }
  if (f.includes('weapon.ascension')) {
    return { label: chs ? '武器突破白值' : 'Weapon ascension ATK' }
  }

  // 6. Constant tagged character passive (e.g. Kokomi +25% Healing Bonus)
  if (isMiscTaggedConstantNode(node)) {
    return {
      label: selfCharName
        ? chs ? `${selfCharName} · 固有天赋` : `${selfCharName} passive`
        : chs ? '角色固有天赋' : 'Character passive',
    }
  }

  // 7. Non-stacking team buff fallback (deps pruned at depth cap)
  if (isStackTeamBuff) {
    return { label: chs ? '队伍增益（套装/武器）' : 'Team buff (set/weapon)' }
  }

  // 8. Pure numeric constant leaves (base crit / overlay resonance / custom buff / artifacts)
  if (isNumericLiteralNode(node)) {
    const val = typeof node.val === 'number' ? node.val : NaN
    const isPct = Boolean(statKind?.endsWith('_'))
    if (statKind === 'critRate_' && !baseLitUsed?.value && Math.abs(val - 0.05) < 1e-6) {
      if (baseLitUsed) baseLitUsed.value = true
      return { label: chs ? '角色基础暴击' : 'Base CRIT Rate' }
    }
    if (statKind === 'critDMG_' && !baseLitUsed?.value && Math.abs(val - 0.5) < 1e-6) {
      if (baseLitUsed) baseLitUsed.value = true
      return { label: chs ? '角色基础暴伤' : 'Base CRIT DMG' }
    }

    // Geo resonance -0.05 overlay compensation on all_dmg_
    if ((statKind === 'all_dmg_' || statKind === 'dmg_') && Math.abs(val + 0.05) < 1e-6) {
      return {
        label: chs ? '双岩共鸣' : 'Geo Resonance',
        groupKey: 'reso:geo',
        isGeoResoAdjust: true,
      }
    }

    // Check custom buffs match
    const customVal = statKind ? readCustomBuffDecimal(context?.customBuffs, statKind) : null
    if (
      customVal !== null &&
      !customLitUsed?.value &&
      Math.abs(val - customVal) <= (isPct ? 1e-4 : 0.05) &&
      !(artTotal != null && !artifactLitUsed?.value && matchesArtifactSum(val, artTotal, isPct))
    ) {
      if (customLitUsed) customLitUsed.value = true
      return { label: chs ? '自定义增益' : 'Custom buff' }
    }

    // Artifact literal match check
    const matchesArt = artTotal != null && matchesArtifactSum(val, artTotal, isPct)
    if (matchesArt && !artifactLitUsed?.value) {
      if (artifactLitUsed) artifactLitUsed.value = true
      return { label: chs ? '圣遗物词条' : 'Artifact stats', isArtifactLiteral: true }
    }

    // Unconditional Double Dendro Resonance +50 base EM injected by OptimizerAdapter overlay
    const teamLen = context?.teamElements?.length ?? 0
    if (
      statKind === 'eleMas' &&
      Math.abs(val - 50) < 1e-6 &&
      !dendroBaseLitUsed?.value &&
      (countElementInTeam(context?.teamElements, 'dendro') >= 2 && teamLen >= 4)
    ) {
      if (dendroBaseLitUsed) dendroBaseLitUsed.value = true
      return {
        label: chs ? '双草共鸣' : 'Dendro Resonance',
        groupKey: 'reso:dendro',
        groupSubLabel: chs ? '基础' : 'Base',
      }
    }

    // Beta-pair overlay resonances when teamElements is known and literal doesn't match artifacts
    if (teamLen >= 4 && !matchesArt) {
      if (statKind === 'atk_' && Math.abs(val - 0.25) < 1e-6 && countElementInTeam(context?.teamElements, 'pyro') >= 2) {
        return { label: chs ? '双火共鸣' : 'Pyro Resonance' }
      }
      if (statKind === 'hp_' && Math.abs(val - 0.25) < 1e-6 && countElementInTeam(context?.teamElements, 'hydro') >= 2) {
        return { label: chs ? '双水共鸣' : 'Hydro Resonance' }
      }
      if (statKind === 'critRate_' && Math.abs(val - 0.15) < 1e-6 && countElementInTeam(context?.teamElements, 'cryo') >= 2) {
        return { label: chs ? '双冰共鸣' : 'Cryo Resonance' }
      }
      if (statKind === 'all_dmg_' && Math.abs(val - 0.15) < 1e-6 && countElementInTeam(context?.teamElements, 'geo') >= 2) {
        return { label: chs ? '双岩共鸣' : 'Geo Resonance', groupKey: 'reso:geo' }
      }
    }

    // If we don't have context.teamElements, still detect a secondary +50 literal on eleMas when
    // another literal already matched artifacts (or when Dendro resonance nodes are present alongside it).
    if (statKind === 'eleMas' && Math.abs(val - 50) < 1e-6 && !dendroBaseLitUsed?.value && artifactLitUsed?.value) {
      if (dendroBaseLitUsed) dendroBaseLitUsed.value = true
      return {
        label: chs ? '双草共鸣' : 'Dendro Resonance',
        groupKey: 'reso:dendro',
        groupSubLabel: chs ? '基础' : 'Base',
      }
    }

    if (artifactLitUsed) artifactLitUsed.value = true
    return { label: chs ? '圣遗物词条' : 'Artifact stats', isArtifactLiteral: true }
  }

  if (f.includes('custom')) return { label: chs ? '自定义增益' : 'Custom buff' }
  if (/premod\.(hp|atk|def|eleMas|enerRech_)/.test(f)) {
    return { label: chs ? '属性面板转化' : 'Stat conversion' }
  }

  return { label: chs ? '其他增益' : 'Other bonus' }
}

function unwrapSumGather(node: FormulaDebugNode): FormulaDebugNode[] {
  const isSumGather = /gather \d+ node\(s\).*\[sum\]/.test(node.formula)
  const isCappedCritWrapper =
    /gather 1 node\(s\).*common\.cappedCritRate_/.test(node.formula) ||
    /max\(min\(.*critRate_/.test(node.formula)
  if ((isSumGather || isCappedCritWrapper) && node.deps.length > 0) {
    const children = isCappedCritWrapper
      ? node.deps.filter((c) => !isMiscTaggedConstantNode(c))
      : node.deps
    if (children.length === 0) return [node]
    return children.flatMap((child) => unwrapSumGather(child))
  }
  return [node]
}

function detectStatKey(data: InspectFormulaResponse): string | null {
  const f = data.root.formula
  const elemMatch = f.match(/final\.dmg_\s*\|\s*(pyro|hydro|electro|cryo|anemo|geo|dendro|physical)\b/)
  if (elemMatch?.[1]) return `${elemMatch[1]}_dmg_`
  if (/\bfinal\.enerRech_\b/.test(f)) return 'enerRech_'
  if (/\bcommon\.cappedCritRate_\b|\bfinal\.critRate_\b/.test(f)) return 'critRate_'
  if (/\bfinal\.critDMG_\b/.test(f)) return 'critDMG_'
  if (/\bfinal\.hp\b|\bpremod\.hp\b|\bbase\.hp\b/.test(f)) return 'hp'
  if (/\bfinal\.atk\b|\bpremod\.atk\b|\bbase\.atk\b/.test(f)) return 'atk'
  if (/\bfinal\.def\b|\bpremod\.def\b|\bbase\.def\b/.test(f)) return 'def'
  if (/\bfinal\.eleMas\b|\bpremod\.eleMas\b/.test(f)) return 'eleMas'
  if (/\bfinal\.heal_\b|\bpremod\.heal_\b/.test(f)) return 'heal_'
  if (/\bfinal\.dmg_\b/.test(f)) return 'all_dmg_'
  if (
    data.readable &&
    data.readable.steps.length === 1 &&
    (data.readable.steps[0]!.label === '当前面板' || data.readable.steps[0]!.label === 'Current stat')
  ) {
    return data.title
  }
  return null
}

function resolveDisplayTitle(
  rawTitle: string,
  statKey: string | null,
  locale: UiLocale,
  gameNames?: GameNamesBundle | null
): string {
  if (statKey && STAT_KEY_LABELS[statKey]) {
    return locale === 'chs' ? STAT_KEY_LABELS[statKey]!.chs : STAT_KEY_LABELS[statKey]!.en
  }
  if (STAT_KEY_LABELS[rawTitle]) {
    return locale === 'chs' ? STAT_KEY_LABELS[rawTitle]!.chs : STAT_KEY_LABELS[rawTitle]!.en
  }
  if (gameNames && rawTitle && /^[a-zA-Z0-9_]+$/.test(rawTitle)) {
    const localized = getStatName(gameNames, rawTitle, locale)
    if (localized && localized !== rawTitle) return localized
  }
  return rawTitle
}

function buildSubItemsFromNodes(
  nodes: FormulaDebugNode[],
  opts: {
    locale: UiLocale
    gameNames?: GameNamesBundle | null
    context?: FormulaExplainContext | null
    statKind: string
    isPct: boolean
  }
): FormulaDetailSubItem[] {
  const { locale, gameNames, context, statKind, isPct } = opts
  const artBreakdown = extractArtifactBreakdown(context?.artifacts, statKind, gameNames, locale)
  const artifactLitUsed = { value: false }
  const customLitUsed = { value: false }
  const subItems: FormulaDetailSubItem[] = []

  const rawEntries: Array<{ desc: DescribedSource; val: number }> = []
  for (const n of nodes) {
    if (typeof n.val !== 'number' || Math.abs(n.val) <= (isPct ? 1e-6 : 1e-4)) continue
    const desc = describeSourceNode(n, {
      locale,
      gameNames,
      context,
      statKind,
      artifactLitUsed,
      customLitUsed,
      artTotal: artBreakdown?.total ?? null,
    })
    rawEntries.push({ desc, val: n.val })
  }

  const groupCounts = new Map<string, number>()
  for (const e of rawEntries) {
    if (e.desc.groupKey) groupCounts.set(e.desc.groupKey, (groupCounts.get(e.desc.groupKey) ?? 0) + 1)
  }

  for (const { desc, val } of rawEntries) {
    if (desc.isArtifactLiteral && artBreakdown && matchesArtifactSum(val, artBreakdown.total, isPct)) {
      subItems.push(...artBreakdown.subItems)
    } else if (desc.groupKey && (groupCounts.get(desc.groupKey) ?? 0) > 1 && desc.groupSubLabel) {
      const baseSetName = desc.label.replace(/（套装）$|\s*\(Set\)$/, '')
      subItems.push({
        label: `${baseSetName} · ${desc.groupSubLabel}`,
        valueText: formatSignedValue(val, isPct),
      })
    } else {
      subItems.push({
        label: desc.label,
        valueText: formatSignedValue(val, isPct),
      })
    }
  }
  return subItems
}

function explainCompositeStat(
  statKey: CompositeStatKey,
  data: InspectFormulaResponse,
  locale: UiLocale,
  gameNames?: GameNamesBundle | null,
  context?: FormulaExplainContext | null
): ExplainedFormula | null {
  const chs = locale === 'chs'
  const copy = COMPOSITE_COPY[statKey]
  const root = data.root
  const premodPattern = new RegExp(`premod\\.${statKey}\\b`)
  const basePattern = new RegExp(`base\\.${statKey}\\b`)
  const pctProdPattern = new RegExp(`prod\\(\\{\\s*base\\.\\s*\\},.*premod\\.${statKey}_`)

  const premodNode = premodPattern.test(root.formula)
    ? root
    : root.deps.find((d) => premodPattern.test(d.formula))

  let baseNode: FormulaDebugNode | undefined
  let pctProdNode: FormulaDebugNode | undefined
  let flatNodes: FormulaDebugNode[] = []
  let postNodes: FormulaDebugNode[] = []

  if (premodNode) {
    postNodes = premodNode === root ? [] : root.deps.filter((d) => d !== premodNode)
    const preChildren = premodNode.deps
    baseNode = preChildren.find((d) => basePattern.test(d.formula))
    pctProdNode = preChildren.find((d) => pctProdPattern.test(d.formula))
    flatNodes = preChildren.filter((d) => d !== baseNode && d !== pctProdNode)
  } else {
    // Base-only case: pruneMeta collapsed final.<stat> -> premod.<stat> -> base.<stat>
    baseNode = basePattern.test(root.formula)
      ? root
      : root.deps.find((d) => basePattern.test(d.formula))
    postNodes = baseNode && baseNode !== root ? root.deps.filter((d) => d !== baseNode) : []
  }

  if (!baseNode || typeof baseNode.val !== 'number' || baseNode.val <= 0) return null

  const baseVal = baseNode.val
  let pctRate = 0
  let pctContribution = 0
  let pctSourceNodes: FormulaDebugNode[] = []
  if (pctProdNode && typeof pctProdNode.val === 'number') {
    pctContribution = pctProdNode.val
    const rateNode = pctProdNode.deps.find((d) => !basePattern.test(d.formula))
    if (rateNode && typeof rateNode.val === 'number') {
      pctRate = rateNode.val
      pctSourceNodes = unwrapSumGather(rateNode)
    } else if (baseVal > 0) {
      pctRate = pctContribution / baseVal
    }
  }

  const flatTotal = flatNodes.reduce((s, n) => s + (typeof n.val === 'number' ? n.val : 0), 0)
  const postTotal = postNodes.reduce((s, n) => s + (typeof n.val === 'number' ? n.val : 0), 0)

  const recomposed = baseVal + pctContribution + flatTotal + postTotal
  const tol = Math.max(0.05, Math.abs(data.value) * 1e-4)
  if (Math.abs(recomposed - data.value) > tol) return null

  // Always render the canonical Genshin composite formula: Base × (1 + %) + Flat [+ Post Buffs]
  const equation: FormulaEquationPart[] = [
    { kind: 'term', label: copy.base[locale], valueText: formatFormulaNumber(baseVal) },
    { kind: 'op', text: '×' },
    { kind: 'op', text: '(1 +' },
    { kind: 'term', label: copy.pct[locale], valueText: formatFormulaNumber(pctRate, true), highlight: 'pct' },
    { kind: 'op', text: ')' },
    { kind: 'op', text: flatTotal < 0 ? '−' : '+' },
    { kind: 'term', label: copy.flat[locale], valueText: formatFormulaNumber(Math.abs(flatTotal)) },
  ]
  if (postNodes.length === 1 && Math.abs(postTotal) > 1e-4) {
    const label = describeSourceNode(postNodes[0]!, { locale, gameNames, context, statKind: statKey }).label
    equation.push(
      { kind: 'op', text: postTotal >= 0 ? '+' : '−' },
      { kind: 'term', label, valueText: formatFormulaNumber(Math.abs(postTotal)) }
    )
  } else if (postNodes.length > 1 && Math.abs(postTotal) > 1e-4) {
    equation.push(
      { kind: 'op', text: postTotal >= 0 ? '+' : '−' },
      {
        kind: 'term',
        label: chs ? '面板转化/增益' : 'Buffs & Conversions',
        valueText: formatFormulaNumber(Math.abs(postTotal)),
      }
    )
  }
  equation.push(
    { kind: 'op', text: '=' },
    {
      kind: 'term',
      label: resolveDisplayTitle(data.title, statKey, locale, gameNames),
      valueText: formatFormulaNumber(data.value),
      highlight: 'result',
    }
  )

  // Decompose baseVal (group character vs weapon base for ATK)
  const baseSubItems: FormulaDetailSubItem[] = []
  if (statKey === 'atk' && baseNode.deps.length > 0) {
    let charBase = 0
    let weaponBase = 0
    const others: FormulaDetailSubItem[] = []
    for (const d of baseNode.deps) {
      const v = typeof d.val === 'number' ? d.val : 0
      if (hasDescendantFormula(d, /weapon\.(lvl|ascension)/)) {
        weaponBase += v
      } else if (hasDescendantFormula(d, /char\.(lvl|ascension)/)) {
        charBase += v
      } else {
        others.push({
          label: describeSourceNode(d, { locale, gameNames, context, inBase: true }).label,
          valueText: formatFormulaNumber(v),
        })
      }
    }
    if (charBase > 0) baseSubItems.push({ label: chs ? '角色白值' : 'Char Base ATK', valueText: formatFormulaNumber(charBase) })
    if (weaponBase > 0) baseSubItems.push({ label: chs ? '武器白值' : 'Weapon Base ATK', valueText: formatFormulaNumber(weaponBase) })
    baseSubItems.push(...others)
  } else if (baseNode.deps.length > 0) {
    for (const d of baseNode.deps) {
      if (typeof d.val === 'number') {
        baseSubItems.push({
          label: describeSourceNode(d, { locale, gameNames, context, inBase: true }).label,
          valueText: formatFormulaNumber(d.val),
        })
      }
    }
  }

  const detailRows: FormulaDetailRow[] = [
    {
      label: copy.base[locale],
      valueText: formatFormulaNumber(baseVal),
      subItems: baseSubItems.length > 0 ? baseSubItems : undefined,
    },
  ]

  if (Math.abs(pctRate) > 1e-6) {
    const pctSubItems = buildSubItemsFromNodes(pctSourceNodes, {
      locale,
      gameNames,
      context,
      statKind: `${statKey}_`,
      isPct: true,
    })
    detailRows.push({
      label: chs ? `${copy.pct.chs} 加成` : `${copy.pct.en} Bonus`,
      valueText: formatSignedValue(pctRate, true),
      contributionText: `${formatSignedValue(pctContribution)}`,
      subItems: pctSubItems.length > 0 ? pctSubItems : undefined,
    })
  } else {
    detailRows.push({
      label: chs ? `${copy.pct.chs} 加成` : `${copy.pct.en} Bonus`,
      valueText: '0%',
      contributionText: chs ? '无额外加成' : 'None',
    })
  }

  if (Math.abs(flatTotal) > 1e-4) {
    const flatSubItems = buildSubItemsFromNodes(flatNodes, {
      locale,
      gameNames,
      context,
      statKind: statKey,
      isPct: false,
    })
    detailRows.push({
      label: copy.flat[locale],
      valueText: formatSignedValue(flatTotal),
      subItems: flatSubItems.length > 0 ? flatSubItems : undefined,
    })
  } else {
    detailRows.push({
      label: copy.flat[locale],
      valueText: '0',
      contributionText: chs ? '无额外加成' : 'None',
    })
  }

  if (postNodes.length > 0 && Math.abs(postTotal) > 1e-4) {
    const postSubItems: FormulaDetailSubItem[] = postNodes
      .filter((n) => typeof n.val === 'number' && Math.abs(n.val) > 1e-4)
      .map((n) => ({
        label: describeSourceNode(n, { locale, gameNames, context, statKind: statKey }).label,
        valueText: formatSignedValue(n.val as number),
      }))
    detailRows.push({
      label: chs ? '额外加成 / 面板转化' : 'Extra Buffs & Conversions',
      valueText: formatSignedValue(postTotal),
      subItems: postSubItems,
    })
  }

  const summaryChips: InspectFormulaBreakdownItem[] = [
    { label: copy.base[locale], value: baseVal },
    { label: copy.pct[locale], value: pctRate, isPct: true },
    { label: chs ? '固定与额外' : 'Flat & Extra', value: flatTotal + postTotal },
  ]

  return {
    isStat: true,
    displayTitle: resolveDisplayTitle(data.title, statKey, locale, gameNames),
    ...buildFormulaLines(equation),
    equation,
    detailRows,
    summaryChips,
    note: chs ? '已计入当前装备、武器、队伍共鸣与启用的增益。' : 'Includes equipped artifacts, weapon, resonance, and active buffs.',
  }
}

interface AdditiveItem {
  label: string
  value: number
  groupKey?: string
  subItems?: FormulaDetailSubItem[]
}

function explainAdditiveStat(
  statKey: string,
  data: InspectFormulaResponse,
  locale: UiLocale,
  gameNames?: GameNamesBundle | null,
  context?: FormulaExplainContext | null
): ExplainedFormula | null {
  const chs = locale === 'chs'
  const isPct = data.isPct ?? statKey.endsWith('_')
  const root = data.root
  const displayTitle = resolveDisplayTitle(data.title, statKey, locale, gameNames)
  const artBreakdown = extractArtifactBreakdown(context?.artifacts, statKey, gameNames, locale)

  let items: AdditiveItem[] = []
  let note: string | undefined

  const pushDescribedNode = (
    n: FormulaDebugNode,
    state: {
      baseLitUsed: { value: boolean }
      artifactLitUsed: { value: boolean }
      customLitUsed: { value: boolean }
      dendroBaseLitUsed: { value: boolean }
    }
  ) => {
    if (typeof n.val !== 'number' || Math.abs(n.val) <= 1e-6) return
    const desc = describeSourceNode(n, {
      locale,
      gameNames,
      context,
      statKind: statKey,
      ...state,
      artTotal: artBreakdown?.total ?? null,
    })

    // Merge grouped sources (e.g. Double Dendro base+30+20, or Geo Resonance +20% and -5% adjust)
    if (desc.groupKey) {
      const existing = items.find((it) => it.groupKey === desc.groupKey)
      if (existing) {
        existing.value += n.val
        if (desc.groupSubLabel) {
          existing.subItems = [
            ...(existing.subItems ?? []),
            { label: desc.groupSubLabel, valueText: formatSignedValue(n.val, isPct) },
          ]
        }
        return
      }
      items.push({
        label: desc.label,
        value: n.val,
        groupKey: desc.groupKey,
        subItems: desc.groupSubLabel
          ? [{ label: desc.groupSubLabel, valueText: formatSignedValue(n.val, isPct) }]
          : undefined,
      })
      return
    }

    const subItems =
      desc.isArtifactLiteral && artBreakdown && matchesArtifactSum(n.val, artBreakdown.total, isPct)
        ? artBreakdown.subItems
        : undefined

    items.push({
      label: desc.label,
      value: n.val,
      subItems,
    })
  }

  // Case A: Elemental DMG = sum(final.dmg_ | ele, prod(-1, final.dmg_))
  if (statKey.endsWith('_dmg_') && statKey !== 'all_dmg_' && /prod\(-1/.test(root.formula) && root.deps.length >= 1) {
    const totalTerms = unwrapSumGather(root.deps[0]!)
    const allDmgTerms = root.deps[1] ? unwrapSumGather(root.deps[1]!) : []
    const unmatchedAll = [...allDmgTerms]
    const remaining: FormulaDebugNode[] = []

    for (const term of totalTerms) {
      const idx = unmatchedAll.findIndex(
        (a) =>
          typeof a.val === 'number' &&
          typeof term.val === 'number' &&
          Math.abs(a.val - term.val) < 1e-7 &&
          (a.formula === term.formula || a.formula.slice(0, 48) === term.formula.slice(0, 48))
      )
      if (idx >= 0) {
        unmatchedAll.splice(idx, 1)
      } else {
        remaining.push(term)
      }
    }

    const state = {
      baseLitUsed: { value: false },
      artifactLitUsed: { value: false },
      customLitUsed: { value: false },
      dendroBaseLitUsed: { value: false },
    }
    const remSum = remaining.reduce((s, n) => s + (typeof n.val === 'number' ? n.val : 0), 0)
    if (Math.abs(remSum - data.value) <= 1e-4) {
      for (const n of remaining) pushDescribedNode(n, state)
    } else if (typeof root.deps[0]!.val === 'number' && root.deps[1] && typeof root.deps[1]!.val === 'number') {
      items = [
        { label: chs ? '元素与全伤合计' : 'Elemental + All DMG', value: root.deps[0]!.val },
        { label: chs ? '扣除全伤加成' : 'Minus All DMG', value: -root.deps[1]!.val },
      ]
    }
  } else {
    // Case B: General additive stat (enerRech_, critRate_, critDMG_, eleMas, all_dmg_, heal_)
    const state = {
      baseLitUsed: { value: false },
      artifactLitUsed: { value: false },
      customLitUsed: { value: false },
      dendroBaseLitUsed: { value: false },
    }
    const hasBaseEr = statKey === 'enerRech_' && /\bsum\(1,/.test(root.formula)
    if (hasBaseEr) {
      items.push({ label: chs ? '基础充能' : 'Base ER', value: 1 })
    }
    const rawNodes =
      root.deps.length > 0
        ? root.deps.flatMap((d) => unwrapSumGather(d))
        : hasBaseEr
          ? []
          : [root]

    // Process non-literal nodes first so Dendro resonance detection knows if reso is active,
    // while keeping artifact-matching literals prioritized before secondary +50 overlay literals.
    const orderedNodes = [...rawNodes].sort((a, b) => {
      const aLit = isNumericLiteralNode(a) ? 1 : 0
      const bLit = isNumericLiteralNode(b) ? 1 : 0
      if (aLit !== bLit) return aLit - bLit
      if (aLit === 1 && artBreakdown) {
        const aMatch = typeof a.val === 'number' && matchesArtifactSum(a.val, artBreakdown.total, isPct) ? 0 : 1
        const bMatch = typeof b.val === 'number' && matchesArtifactSum(b.val, artBreakdown.total, isPct) ? 0 : 1
        return aMatch - bMatch
      }
      return 0
    })

    for (const n of orderedNodes) pushDescribedNode(n, state)
  }

  // Remove zero-sum cancelled groups, drop single-item redundant group subItems, and order sub-pills cleanly
  items = items
    .filter((it) => Math.abs(it.value) > 1e-6)
    .map((it) => {
      if (!it.groupKey || !it.subItems) return it
      if (it.subItems.length <= 1) return { ...it, subItems: undefined }
      if (it.groupKey === 'reso:dendro') {
        const sorted = [...it.subItems].sort((a, b) => {
          const rank = (l: string) => (/^(基础|Base)$/.test(l) ? 0 : /燃烧|Burning/.test(l) ? 1 : 2)
          return rank(a.label) - rank(b.label)
        })
        return { ...it, subItems: sorted }
      }
      if (it.groupKey.startsWith('set:')) {
        const sorted = [...it.subItems].sort((a, b) => a.label.localeCompare(b.label))
        return { ...it, subItems: sorted }
      }
      return it
    })

  // Order base stat first (e.g. Base CRIT Rate 5% / Base CRIT DMG 50% / Base ER 100%)
  const baseIdx = items.findIndex((it) => /基础|Base/.test(it.label))
  if (baseIdx > 0) {
    const [baseItem] = items.splice(baseIdx, 1)
    items.unshift(baseItem!)
  }

  if (items.length === 0) return null

  const sumVal = items.reduce((s, it) => s + it.value, 0)
  const tol = Math.max(isPct ? 1e-4 : 0.05, Math.abs(data.value) * 1e-4)
  const isCappedCrit = statKey === 'critRate_' && sumVal > 1 + 1e-4 && Math.abs(data.value - 1) < 1e-4
  const isFlooredCrit = statKey === 'critRate_' && sumVal < -1e-4 && Math.abs(data.value) < 1e-4
  if (isCappedCrit) {
    note = chs
      ? `未封顶总暴击率为 ${formatFormulaNumber(sumVal, true)}，参与期望伤害计算时按 100% 上限计入。`
      : `Uncapped CRIT Rate is ${formatFormulaNumber(sumVal, true)}; capped at 100% in average DMG.`
  } else if (isFlooredCrit) {
    note = chs
      ? `未保底总暴击率为 ${formatFormulaNumber(sumVal, true)}，参与伤害计算时按 0% 下限计入。`
      : `Unfloored CRIT Rate is ${formatFormulaNumber(sumVal, true)}; floored at 0% in DMG calculation.`
  } else if (Math.abs(sumVal - data.value) > tol) {
    return null
  }

  const equation: FormulaEquationPart[] = []
  if (isCappedCrit) {
    equation.push({ kind: 'op', text: 'min(' })
  } else if (isFlooredCrit) {
    equation.push({ kind: 'op', text: 'max(' })
  }
  items.forEach((it, idx) => {
    if (idx > 0) {
      equation.push({ kind: 'op', text: it.value < 0 ? '−' : '+' })
    }
    equation.push({
      kind: 'term',
      label: it.label,
      valueText: formatFormulaNumber(idx === 0 ? it.value : Math.abs(it.value), isPct),
    })
  })
  if (isCappedCrit) {
    equation.push({ kind: 'op', text: ', 100%)' })
  } else if (isFlooredCrit) {
    equation.push({ kind: 'op', text: ', 0%)' })
  }
  equation.push(
    { kind: 'op', text: '=' },
    { kind: 'term', label: displayTitle, valueText: formatFormulaNumber(data.value, isPct), highlight: 'result' }
  )

  const detailRows: FormulaDetailRow[] = items.map((it, idx) => ({
    label: it.label,
    valueText: idx === 0 ? formatFormulaNumber(it.value, isPct) : formatSignedValue(it.value, isPct),
    subItems: it.subItems,
  }))

  return {
    isStat: true,
    displayTitle,
    ...buildFormulaLines(equation),
    equation,
    detailRows,
    summaryChips: [],
    note:
      note ??
      (chs
        ? '已计入当前装备、武器、队伍共鸣与启用的增益。'
        : 'Includes equipped artifacts, weapon, resonance, and active buffs.'),
  }
}

function explainDamageFormula(
  data: InspectFormulaResponse,
  locale: UiLocale,
  gameNames?: GameNamesBundle | null
): ExplainedFormula {
  const chs = locale === 'chs'
  const steps = data.readable?.steps ?? []
  const equation: FormulaEquationPart[] = []

  if (steps.length > 0) {
    // Check if an initial base + additive chain precedes multiplications, e.g. (Base + Aggravate) × DMG% × Crit
    const firstMultIdx = steps.findIndex((s) => s.operation === 'multiply')
    const hasAddBeforeMult =
      firstMultIdx > 1 && steps.slice(1, firstMultIdx).some((s) => s.operation === 'add')

    if (hasAddBeforeMult) {
      equation.push({ kind: 'op', text: '(' })
    }
    steps.forEach((step, idx) => {
      if (idx > 0) {
        if (hasAddBeforeMult && idx === firstMultIdx) {
          equation.push({ kind: 'op', text: ')' })
        }
        equation.push({
          kind: 'op',
          text: step.operation === 'multiply' ? '×' : step.value < 0 ? '−' : '+',
        })
      }
      equation.push({
        kind: 'term',
        label: step.label,
        valueText: formatFormulaNumber(
          step.operation === 'add' && idx > 0 ? Math.abs(step.value) : step.value
        ),
      })
    })
    equation.push(
      { kind: 'op', text: '=' },
      {
        kind: 'term',
        label: chs ? '最终结果' : 'Result',
        valueText: formatFormulaNumber(data.value, data.isPct),
        highlight: 'result',
      }
    )
  }

  const detailRows: FormulaDetailRow[] = steps.map((step, i) => ({
    label: step.label,
    valueText: `${step.operation === 'multiply' ? '× ' : step.operation === 'add' ? '+ ' : ''}${formatFormulaNumber(step.value)}`,
    contributionText: i > 0 ? `→ ${formatFormulaNumber(step.subtotal)}` : undefined,
  }))

  return {
    isStat: false,
    displayTitle: resolveDisplayTitle(data.title, null, locale, gameNames),
    ...buildFormulaLines(equation),
    equation,
    detailRows,
    summaryChips: data.breakdown,
    note: data.readable?.note,
  }
}

export function explainInspectFormula(
  data: InspectFormulaResponse,
  locale: UiLocale,
  gameNames?: GameNamesBundle | null,
  context?: FormulaExplainContext | null
): ExplainedFormula {
  const chs = locale === 'chs'
  const statKey = detectStatKey(data)

  if (statKey) {
    if (statKey === 'hp' || statKey === 'atk' || statKey === 'def') {
      const composite = explainCompositeStat(statKey, data, locale, gameNames, context)
      if (composite) return composite
    } else {
      const additive = explainAdditiveStat(statKey, data, locale, gameNames, context)
      if (additive) return additive
    }

    // Fallback when root tree has no expandable children (e.g. zero stat or clamped 0% CRIT Rate)
    const displayTitle = resolveDisplayTitle(data.title, statKey, locale, gameNames)
    const fallbackEq: FormulaEquationPart[] = [
      {
        kind: 'term',
        label: displayTitle,
        valueText: formatFormulaNumber(data.value, data.isPct),
        highlight: 'result',
      },
    ]
    const zeroCritNote =
      statKey === 'critRate_' && Math.abs(data.value) < 1e-6
        ? chs
          ? '当前生效暴击率为 0%（如角色固有天赋降低暴击率，参与伤害计算时下限为 0%）。'
          : 'Effective CRIT Rate is 0% (floored at 0% when reduced by character passives).'
        : chs
          ? '当前配置下此项无额外加成；完整节点见下方原始公式树。'
          : 'No active bonuses for this stat under the current setup; see raw formula tree below.'

    return {
      isStat: true,
      displayTitle,
      ...buildFormulaLines(fallbackEq),
      equation: fallbackEq,
      detailRows: [
        {
          label: chs ? '当前最终面板' : 'Current Final Stat',
          valueText: formatFormulaNumber(data.value, data.isPct),
        },
      ],
      summaryChips: [],
      note: zeroCritNote,
    }
  }

  return explainDamageFormula(data, locale, gameNames)
}
