/** Corrections to the bundled Pando port, kept outside the read-only GO tree.
 * Transform entries before compilation so every consumer, including the solver,
 * uses the same formulas. Never patch computed damage after evaluation.
 */
import { Calculator, own, enemy, team, Read, type TagMapNodeEntries, type TagMapNodeEntry } from '@genshin-optimizer/gi/formula'
import type { AnyNode, NumNode } from '@genshin-optimizer/pando/engine'
import { compileTagMapKeys, compileTagMapValues, constant, dynTag, map, prod, sum, sumfrac, min, max, cmpEq, cmpGE, tag } from '@genshin-optimizer/pando/engine'
import { allStats } from '@genshin-optimizer/gi/stats'
import { transformativeReactionLevelMultipliers } from '@genshin-optimizer/gi/keymap'
import { tagVal } from '@genshin-optimizer/game-opt/engine'
import { entries, keys } from '../../../../vendor/genshin-optimizer/libs/gi/formula/src/data'
import { destIsActive, isActive } from '../../../../vendor/genshin-optimizer/libs/gi/formula/src/data/common/conds'
import { WRIOTHESLEY_EXTRA_TARGETS, wriothesleyC2BaseMultiplier, wriothesleyExtraEntries } from './WriothesleyCompatibility'
import { createFastCalculatorFactory } from './FastCalculator'

const ordinaryReactions = new Set(['overloaded', 'shattered', 'electrocharged', 'superconduct', 'swirl', 'burning', 'bloom', 'burgeon', 'hyperbloom'])
/** 5.2+ transformative multipliers (upstream reaction.ts still uses pre-5.2 values). */
const TRANS_MULTI_5_2: Partial<Record<string, number>> = {
  overloaded: 2.75,
  electrocharged: 2,
  superconduct: 1.5,
  shattered: 3,
}
/** Levels 0..100 from keymap; upstream formula table stops at 90. */
const EXTENDED_TRANS_LVL_MULTIS = transformativeReactionLevelMultipliers.slice(0, 101)
const partySize = sum(
  team.common.count.pyro,
  team.common.count.hydro,
  team.common.count.electro,
  team.common.count.cryo,
  team.common.count.anemo,
  team.common.count.geo,
  team.common.count.dendro,
)
const scopedDefense = (q: 'defIgn' | 'defRed_') => new Read({ et: 'own', sheet: 'agg', qt: 'common', q }, 'sum')
function readsMirrors(node: unknown): boolean {
  if (!node || typeof node !== 'object') return false
  const n = node as NumNode
  return (n.op === 'read' && n.tag.sheet === 'Alhaitham' && n.tag.qt === 'cond' && n.tag.q === 'mirrorsConsumed') ||
    n.x?.some(readsMirrors) || n.br?.some(readsMirrors) || false
}

/** Replace the 91-entry level-0..90 transformative table with the keymap 0..100 table. */
function extendTransLvlSubscript(node: NumNode): NumNode {
  const [corrected] = map([node], (n, visit): AnyNode => {
    if (
      n.op === 'subscript' &&
      Array.isArray(n.ex) &&
      n.ex.length === 91 &&
      Number.isNaN(Number(n.ex[0])) &&
      Math.abs(Number(n.ex[90]) - 1446.8535) < 0.01
    ) {
      return { ...n, ex: EXTENDED_TRANS_LVL_MULTIS }
    }
    return { ...n, x: n.x.map(visit), br: n.br.map(visit) } as AnyNode
  })
  return corrected as NumNode
}

function correctEntry({ tag, value }: TagMapNodeEntry): TagMapNodeEntry {
  if (tag.qt === 'stackIn' && (tag.sheet === 'millenialatk' || tag.sheet === 'leafCon')) return { tag, value: constant(0) }
  if (tag.sheet === 'Wriothesley' && tag.qt === 'formula' && tag.q === 'base' && tag.name) {
    const multiplier = wriothesleyC2BaseMultiplier(tag.name)
    if (multiplier) return { tag, value: prod(value as NumNode, multiplier) }
  }
  // The self A4 branch depends on the ACTIVE character's moonsign, not a buff
  // destination. Request-scoped entries below the adapter supply this branch.
  if (tag.sheet === 'Linnea' && tag.et === 'own' && tag.qt === 'premod' && tag.q === 'eleMas') {
    return { tag, value: constant(0) }
  }
  if (tag.sheet === 'Klee' && tag.name === 'c4' && tag.qt === 'premod' && tag.q === 'dmg_') {
    const [fixed] = map([value as NumNode], (node, visit): AnyNode => {
      if (node.op === 'read' && node.tag.et === 'target' && node.tag.sheet === 'dyn' && node.tag.q === 'isActive') return isActive.ifOn(1)
      return { ...node, x: node.x.map(visit), br: node.br.map(visit) } as AnyNode
    })
    return { tag, value: fixed as NumNode }
  }
  if (tag.sheet === 'Odette' && tag.et === 'notOwnBuff' && tag.qt === 'premod' && tag.q === 'dmg_' &&
      JSON.stringify(value).includes('a1TeamSplendor') && JSON.stringify(value).includes('constellation')) {
    // Only C6's elevation: A1/C4 retain their original self exclusions.
    const text = JSON.stringify(value)
    if (text.includes('"ex":6')) return { tag: { ...tag, et: 'teamBuff' }, value }
  }
  // Replace these three non-stacking groups with one maximum per team in the
  // request adapter. Removing native sums also handles mixed refinements.
  if (tag.et === 'teamBuff' && tag.qt === 'premod' &&
      ((tag.sheet === 'FreedomSworn' && tag.q === 'dmg_' && ['normal', 'charged', 'plunging'].includes(tag.move ?? '')) ||
       (tag.sheet === 'ElegyForTheEnd' && tag.q === 'eleMas') ||
       (tag.sheet === 'BreezeborneRefrain' && tag.q === 'dmg_' && Boolean(tag.trans)))) return { tag, value: constant(0) }
  // 5.2 transformative base multipliers (overloaded / EC / SC / shatter).
  if (tag.qt === 'trans' && tag.q === 'multi' && tag.trans && tag.trans in TRANS_MULTI_5_2) {
    return { tag, value: constant(TRANS_MULTI_5_2[tag.trans]!) }
  }
  // Transformative rows must include enemy RES. Flat reaction DMG Inc (Lauma Pale Hymn)
  // is injected via reaction.bonus-style custom sheet entries tagged with trans+name,
  // read here as own.formula.base under dynTag so skill-local bases cannot recurse.
  // Upstream prep entries are unsheeted `{ et:'own', qt:'formula', q:'trans'|'transCrit' }`.
  // Swirl already has postRes and is left alone.
  if (tag.et === 'own' && tag.qt === 'formula' && tag.q === 'trans') {
    return {
      tag,
      value: dynTag(
        prod(
          sum(prod(own.trans.multi, own.reaction.transBase), own.formula.base),
          enemy.common.postRes,
        ),
        { ele: tagVal('ele'), name: tagVal('name'), trans: tagVal('trans') },
      ),
    }
  }
  if (tag.et === 'own' && tag.qt === 'formula' && tag.q === 'transCrit') {
    return {
      tag,
      value: dynTag(
        prod(
          sum(prod(own.trans.multi, own.reaction.transBase), own.formula.base),
          own.trans.critMulti,
          enemy.common.postRes,
        ),
        { ele: tagVal('ele'), name: tagVal('name'), trans: tagVal('trans') },
      ),
    }
  }
  // Elemental resonance only exists in a full 4-member party.
  if (tag.sheet === 'reso') {
    return { tag, value: prod(value as NumNode, cmpGE(partySize, 4, 1)) }
  }
  // Level tables for transformative / catalyze base damage: extend through Lv.100.
  if (tag.qt === 'reaction' && (tag.q === 'transBase' || tag.q === 'cataAddi')) {
    return { tag, value: extendTransLvlSubscript(value as NumNode) }
  }
  // The old first-hit toggle is replaced by two independently selectable listings.
  if (tag.sheet === 'Kinich' && tag.name === 'skill_cannon' && tag.qt === 'premod' && tag.q === 'dmg_') {
    return { tag, value: constant(0) }
  }
  // These C6 elevations are party buffs. The lunar overlay also separates
  // them from ordinary reaction DMG%, so both representations need this scope.
  if (tag.et === 'own' && tag.qt === 'premod' && tag.q === 'dmg_' &&
      ((tag.sheet === 'Linnea' && tag.trans === 'lunarcrystallize') ||
       (tag.sheet === 'Lauma' && tag.trans === 'lunarbloom'))) {
    return { tag: { ...tag, et: 'teamBuff' }, value }
  }
  if (tag.sheet === 'Xilonen') {
    const convertedSources = sum(...(['pyro', 'hydro', 'cryo', 'electro'] as const)
      .map(ele => team.common.count[ele]))
    const [corrected] = map([value as NumNode], (node, visit): AnyNode => {
      if (node.op === 'read' && node.tag.sheet === 'Xilonen' && node.tag.qt === 'cond') {
        // Nightsoul's geo sampler ends when Xilonen leaves the field.
        // A manually enabled full sampler still needs two convertible sources.
        if (node.tag.q === 'nsBlessing') return prod(node as NumNode, isActive.ifOn(1))
        if (node.tag.q === 'sourceActive') return prod(node as NumNode, cmpGE(convertedSources, 2, 1))
      }
      return { ...node, x: node.x.map(visit), br: node.br.map(visit) } as AnyNode
    })
    return { tag, value: corrected as NumNode }
  }
  if (tag.sheet === 'Alhaitham' && tag.qt === 'premod' && readsMirrors(value)) {
    // Encoded as 0=off, 1..4=consumed 0..3. Zero mirrors is an active state.
    const encoded = new Read({ et: 'own', sheet: 'Alhaitham', qt: 'cond', q: 'mirrorsConsumed' }, 'max')
    const consumed = max(0, sum(encoded, -1))
    const c4 = allStats.char.skillParam.Alhaitham.constellation4
    if (tag.et === 'teamBuff' && tag.q === 'eleMas') return {
      tag: { ...tag, et: 'notOwnBuff' },
      value: cmpGE(own.char.constellation, 4, prod(consumed, Number(c4[0]))),
    }
    if (tag.et === 'own' && tag.q === 'dmg_' && tag.ele === 'dendro') return {
      tag, value: cmpGE(own.char.constellation, 4, cmpGE(encoded, 1,
        prod(cmpGE(own.char.constellation, 6, 3, sum(3, prod(-1, consumed))), Number(c4[2])))),
    }
  }
  // Pando ER stats contain only the bonus over base 100%. These five
  // character passives were ported from formulas that read total ER.
  // Convert the selected reads inside the expression, retaining ascension,
  // active-character gates and caps. Other ER conversions (e.g. Engulfing)
  // intentionally use bonus ER and must remain unchanged.
  const totalER =
    (tag.sheet === 'RaidenShogun' && tag.et === 'own' &&
      ((tag.qt === 'premod' && tag.q === 'dmg_' && tag.ele === 'electro') ||
       (tag.qt === 'formula' && (tag.name === 'a4_energyRestore' || tag.name === 'burst_energyGen')))) ||
    (tag.sheet === 'Mona' && tag.et === 'own' && tag.qt === 'premod' && tag.q === 'dmg_' && tag.ele === 'hydro') ||
    (tag.sheet === 'Alyosha' && tag.et === 'own' && tag.qt === 'premod' && tag.q === 'dmg_' && (tag.move === 'skill' || tag.move === 'burst')) ||
    (tag.sheet === 'Dori' && tag.qt === 'formula' && tag.name === 'a4_energyRegen') ||
    (tag.sheet === 'TravelerElectro' && tag.et === 'teamBuff' && tag.qt === 'final' && tag.q === 'enerRech_')
  if (totalER) {
    let replacements = 0
    const [corrected] = map([value as NumNode], (node, visit): AnyNode => {
      if (node.op === 'read' && node.tag.et === 'own' && node.tag.sheet === 'agg' &&
          (node.tag.qt === 'premod' || node.tag.qt === 'final') && node.tag.q === 'enerRech_') {
        replacements++
        return sum(1, node as NumNode)
      }
      return { ...node, x: node.x.map(visit), br: node.br.map(visit) } as AnyNode
    })
    if (replacements !== 1) throw new Error(`Unexpected total ER formula: ${tag.sheet}:${tag.name ?? tag.move ?? tag.ele}`)
    return { tag, value: corrected as NumNode }
  }
  // GO WR scales the wielder's stacked EM by total HP, not HP%.
  // Keep the upstream refinement/stack conditional and the separate team aura.
  if (tag.sheet === 'KeyOfKhajNisut' && tag.et === 'own' && tag.qt === 'final' && tag.q === 'eleMas') {
    let replacements = 0
    const [corrected] = map([value as NumNode], (node, visit): AnyNode => {
      if (node.op === 'read' && node.tag.et === 'own' && node.tag.qt === 'final' && node.tag.q === 'hp_') {
        replacements++
        return { ...node, tag: { ...node.tag, q: 'hp' } }
      }
      return { ...node, x: node.x.map(visit), br: node.br.map(visit) } as AnyNode
    })
    if (replacements !== 1) throw new Error('Unexpected Key of Khaj-Nisut self EM formula')
    return { tag, value: corrected as NumNode }
  }
  // Sandrone's C2 is a listing-local beam bonus in GO, not generic charged CRIT.
  // Special reactions intentionally do not inherit ordinary move bonuses.
  if (tag.sheet === 'Sandrone' && tag.qt === 'premod' && tag.q === 'critDMG_' &&
      tag.move === 'charged' && tag.name?.startsWith('charged_beam')) {
    const { move: _move, ...listingTag } = tag
    return { tag: listingTag, value }
  }
  // Reaction bonuses belong inside EM/reaction scaling, never ordinary DMG%.
  if (tag.qt === 'premod' && tag.q === 'dmg_' &&
      (tag.amp || tag.cata || (tag.trans && ordinaryReactions.has(tag.trans)))) {
    return { tag: { ...tag, ...(tag.sheet === 'Mona' && tag.trans === 'swirl' ? { ele: 'hydro' as const } : {}), qt: 'reaction', q: 'bonus' }, value }
  }
  // Nahida's reaction crit writes are read through the trans channel.
  if (tag.qt === 'premod' && (tag.q === 'critRate_' || tag.q === 'critDMG_') && tag.trans && ordinaryReactions.has(tag.trans)) {
    return { tag: { ...tag, qt: 'trans' }, value }
  }
  // Enemy reads discard listing names and cannot express attacker-only effects.
  // Keep those effects on the attacker, then combine with party-wide debuffs.
  // Raiden C2 only applies during Musou Isshin, whose hits are all move:'burst'
  // (including converted NA/CA/Plunge). Skill Eye coordinated hits stay skill DMG.
  if (tag.et === 'enemyDeBuff' && tag.qt === 'common' &&
      (tag.q === 'defIgn' || tag.q === 'defRed_') &&
      (tag.name || tag.sheet === 'RaidenShogun' || tag.sheet === 'Nicole')) {
    if (tag.sheet === 'Nicole') return { tag: { ...tag, et: 'teamBuff' }, value }
    if (tag.sheet === 'RaidenShogun') return { tag: { ...tag, et: 'own', move: 'burst' }, value }
    return { tag: { ...tag, et: 'own' }, value }
  }
  if (tag.et === 'own' && tag.qt === 'dmg' && tag.q === 'def_mult_' && tag.sheet === 'static') {
    return { tag, value: sumfrac(sum(own.char.lvl, 100), prod(
      sum(enemy.common.lvl, 100),
      sum(1, prod(-1, min(.9, sum(enemy.common.defRed_, scopedDefense('defRed_'))))),
      sum(1, prod(-1, min(1, sum(enemy.common.defIgn, scopedDefense('defIgn')))))
    )) }
  }
  if (tag.sheet === 'Nahida' && tag.et === 'teamBuff' && tag.qt === 'final' && tag.q === 'eleMas') {
    return { tag, value: prod(value as NumNode, destIsActive) }
  }
  if (tag.sheet === 'Sigewinne' && tag.et === 'teamBuff' && tag.qt === 'formula' && tag.q === 'base' && tag.move === 'skill') {
    return { tag: { ...tag, et: 'notOwnBuff' }, value: prod(value as NumNode, cmpEq(destIsActive, 0, 1)) }
  }
  return { tag, value }
}
const correctedEntries = entries.map(correctEntry)
correctedEntries.push(...wriothesleyExtraEntries())
// Mualani C6 removes C1's once-per-Nightsoul restriction for full-stack
// Surging Bites. The explicit first-bite listing already includes this bonus;
// ordinary normals and 0/1/2-stack bites are not Surging Bites.
correctedEntries.push({
  tag: { et: 'own', sheet: 'Mualani', qt: 'formula', q: 'base', name: 'skill_surgingDmg' },
  value: cmpGE(own.char.constellation, 6, prod(Number(allStats.char.skillParam.Mualani.constellation1[0]), own.final.hp)),
})
// Qiqi's C6 applies to both direct stellar reaction variants.
for (const entry of entries.filter(e => e.tag.sheet === 'Qiqi' && e.tag.et === 'notOwnBuff' && e.tag.qt === 'formula' && e.tag.q === 'base' && e.tag.trans === 'stellarconduct')) {
  correctedEntries.push({ ...entry, tag: { ...entry.tag, trans: 'stellarswirl' } })
}
// Clone all cannon-local terms (ATK scaling, A4, C1 crit, element), changing
// only the first-hit condition. This preserves elemental/reaction/DEF handling.
// Run through correctEntry so later compatibility patches stay applied.
for (const [sheet, original, first] of [
  ['Kinich', 'skill_cannon', 'skill_cannonFirstDmg'],
  ['Zibai', 'skill_stride2Dmg', 'skill_stride2FirstDmg'],
] as const) for (const entry of entries.filter(e => e.tag.sheet === sheet && e.tag.name === original)) {
  const [value] = map([entry.value as NumNode], (node, visit): AnyNode => {
    if (node.op === 'read' && node.tag.sheet === 'Kinich' && node.tag.qt === 'cond' && node.tag.q === 'c2FirstHit') {
      return constant(1)
    }
    return { ...node, x: node.x.map(visit), br: node.br.map(visit) } as AnyNode
  })
  correctedEntries.push(correctEntry({ tag: { ...entry.tag, name: first }, value: value as NumNode }))
}
const beamCrit = correctedEntries.find(e => e.tag.sheet === 'Sandrone' && e.tag.name === 'charged_beamDmg' && e.tag.qt === 'premod' && e.tag.q === 'critDMG_')
if (!beamCrit) throw new Error('Missing Sandrone beam CRIT definition')
// WR also passes beamAddl to these C6 beam listings.
for (const name of ['c6_dmg2', 'c6_ssDmg']) correctedEntries.push({ ...beamCrit, tag: { ...beamCrit.tag, name } })

// Reuse upstream A4 scaling (including C2 and the ATK cap) for teammate impacts.
const xianyunBonuses = entries.filter(e => e.tag.sheet === 'Xianyun' && e.tag.qt === 'formula' && e.tag.q === 'base' && e.tag.name === 'plunging_high')
const xianyunBonus = xianyunBonuses[xianyunBonuses.length - 1]
if (!xianyunBonus || xianyunBonuses.length !== 2) throw new Error('Unexpected Xianyun impact entries')
export function xianyunTeammateImpactEntries(sources: readonly string[], names: readonly string[]): TagMapNodeEntries {
  return sources.flatMap(src => names.map(name => ({
    tag: { et: 'own', sheet: 'custom', src: '0', qt: 'formula', q: 'base', name },
    value: tag(xianyunBonus!.value as NumNode, { src }),
  }))) as TagMapNodeEntries
}

// Unknown names encode as zero in the upstream tag map. Register local listing
// names before compiling either base entries or request entries, keeping them
// isolated from unrelated listings and parameter reads.
const compatibleKeys = compileTagMapKeys(Object.entries(keys.data).map(([category, data]) => ({
  category,
  values: new Set([...Object.keys(data.ids), ...(category === 'name' ? ['skill_cannonFirstDmg', 'skill_stride2FirstDmg', ...WRIOTHESLEY_EXTRA_TARGETS.map(t => t[0])] : category === 'q' ? ['c1Luster', 'c15Hit'] : [])]),
})))
const values = compileTagMapValues(compatibleKeys, correctedEntries)
const fastFactory = createFastCalculatorFactory(compatibleKeys, values)
export function compatibleCalculatorWithEntries(extras: TagMapNodeEntries): Calculator {
  return new Calculator(compatibleKeys, values, compileTagMapValues(compatibleKeys, extras.map(correctEntry)))
}
export function fastCompatibleCalculatorWithEntries(extras: TagMapNodeEntries): Calculator {
  return fastFactory(extras.map(correctEntry))
}
