import type { CondCatalogMap, InvestmentRequest, InvestmentRow, UiLocale } from '@giao/go-bridge'

/** Freeze exactly the submitted settings, including nested frames/constraints. */
export function snapshotInvestmentRequest(request: InvestmentRequest): InvestmentRequest {
  return typeof structuredClone === 'function' ? structuredClone(request) : JSON.parse(JSON.stringify(request)) as InvestmentRequest
}

export interface GainExplanation {
  kind: 'rounded' | 'fixed-count' | 'other-project' | 'trigger' | 'crit-mode' | 'cap' | 'unknown'
  title: string
  body: string
  checks?: string[]
}
const on = (value: string | number | undefined) => value !== undefined && value !== '' && value !== 0 && value !== '0' && value !== 'none'

/** Explanations are observations/rules, never inferred from a rounded 0 alone.
 * No counterfactual evaluation or new search is performed while rendering. */
export function explainInvestmentGain(request: InvestmentRequest, baseline: InvestmentRow, row: InvestmentRow,
  memberIndex: number, catalog: CondCatalogMap | null, locale: UiLocale): GainExplanation | null {
  if (baseline.value == null || row.value == null || !Number.isFinite(baseline.value) || !Number.isFinite(row.value) || baseline.value <= 0) return null
  const delta = row.value - baseline.value, pct = delta / baseline.value * 100
  if (Math.abs(pct) >= .05) return null
  const chs = locale === 'chs'
  // Tiny real changes must not be labelled as a genuinely unchanged formula.
  if (Math.abs(delta) > Math.max(1e-8, Math.abs(baseline.value) * 1e-12)) return {
    kind: 'rounded', title: chs ? '变化小于当前显示精度' : 'Change below display precision',
    body: chs ? `实际变化为 ${pct > 0 ? '+' : ''}${pct.toPrecision(4)}%，按一位小数显示为 0.0%。` : `The actual change is ${pct > 0 ? '+' : ''}${pct.toPrecision(4)}%, rounded to 0.0% at one decimal place.`,
  }
  const members = [request.live.character, ...(request.live.teammates ?? []).map(m => m.character)]
  const owner = members[memberIndex]
  if (!owner) return null
  const from = baseline.constellations?.[memberIndex] ?? owner.constellation, to = row.constellations?.[memberIndex] ?? from
  if (to <= from || row.weapons?.some(Boolean) || row.teamSelections?.length || row.replacedSlot !== undefined) return null
  const conditions = request.live.conditionals ?? []
  const active = (name: string) => conditions.some(c => (c.src === String(memberIndex) || c.src === 'all') && c.sheet === owner.key && c.name === name && on(c.value))
  const frames = request.live.frames?.filter(f => f.multiplier > 0) ?? []
  const targets = frames.length ? frames.map(f => f.tag) : [request.live.targetTag]
  if (owner.key === 'HuTao' && from < 1 && to === 1) return {
    kind: 'fixed-count', title: chs ? '当前项目不包含体力消耗带来的收益' : 'Stamina savings do not change this target',
    body: chs ? 'C1 取消彼岸蝶舞期间重击的体力消耗，不直接提高这一击的伤害。本次项目次数固定，连续输出次数与操作变化不计入。' : 'C1 removes Charged Attack stamina consumption during Paramita Papilio. It does not directly raise hit damage; the number of actions in this comparison stays fixed.',
  }
  if (owner.key === 'HuTao' && memberIndex === 0 && from < 2 && to === 2 &&
      targets.every(t => t.sheet === 'HuTao' && t.name === 'charged')) return {
    kind: 'other-project', title: chs ? 'C2 强化的是血梅香伤害' : 'C2 enhances Blood Blossom DMG',
    body: chs ? '当前只计算重击伤害，没有包含血梅香项目；C1 的体力变化也不直接提高单次伤害。' : 'The selected target contains only Charged Attack damage, without Blood Blossom. C1 stamina savings also do not increase hit damage.',
  }
  if ((owner.key === 'Yelan' || owner.key === 'KaedeharaKazuha') && from < 1 && to === 1) return {
    kind: 'fixed-count', title: chs ? '技能次数和冷却收益未计入当前项目' : 'Action count and cooldown benefits are outside this target',
    body: owner.key === 'Yelan'
      ? chs ? 'C1 增加元素战技可使用次数。本次按固定次数比较伤害，不会自动追加一次战技。' : 'C1 adds an Elemental Skill charge. This fixed-count comparison does not automatically add another cast.'
      : chs ? 'C1 缩短战技冷却，并在施放爆发后重置战技。本次固定的技能次数保持不变。' : 'C1 reduces Skill cooldown and resets it after Burst. This comparison keeps the configured action count.',
  }
  if (owner.key === 'HuTao' && memberIndex === 0 && from < 6 && to === 6 && active('ButterflysEmbrace')) {
    if (request.live.critMode === 'crit' || request.live.critMode === 'nonCrit') return {
      kind: 'crit-mode', title: chs ? '当前伤害口径不使用暴击概率' : 'This damage mode does not weight CRIT chance',
      body: chs ? 'C6 的暴击率提升已经开启；当前按暴击伤害或未暴击伤害比较，暴击概率不改变这一口径的数值。' : 'The C6 CRIT Rate effect is enabled. CRIT and non-CRIT damage modes do not weight damage by CRIT chance.',
    }
    if ((baseline.stats?.uncappedCritRate_ ?? baseline.stats?.critRate_ ?? 0) >= 1) return {
      kind: 'cap', title: chs ? '原暴击率已达到 100%' : 'Baseline CRIT Rate is already at 100%',
      body: chs ? 'C6 的暴击率提升已开启；原面板已达到暴击概率上限，额外暴击率不再提高期望伤害。' : 'C6 is enabled, but the baseline already reaches the CRIT Rate cap. More CRIT Rate does not raise average DMG.',
    }
  }
  const checks = Object.values(catalog?.[owner.key] ?? {}).filter(def => def.minConstellation !== undefined &&
    def.minConstellation > from && def.minConstellation <= to && (def.minAscension ?? 0) <= owner.ascension && !active(def.name))
    .map(def => `C${def.minConstellation} · ${def.label[locale]}`)
  if (checks.length) return {
    kind: 'trigger', title: chs ? '有新命座触发条件未开启' : 'New constellation triggers are disabled',
    body: chs ? '以下触发未开启，请核对它们是否符合本次模拟。不同效果是否影响当前项目，需结合技能与伤害口径查看。' : 'These triggers are disabled. Check whether they apply to this simulation; their relevance depends on the selected skill and damage mode.', checks,
  }
  return { kind: 'unknown', title: chs ? '当前项目未测出伤害变化' : 'No damage change measured for this target',
    body: chs ? '在本次队伍、配装、触发条件及固定项目次数下，结果与基准相同。可展开「计算条件」核对目标技能与触发设置。' : 'With this team, build, triggers and fixed action counts, the result matches the baseline. Open Calculation conditions to review the selected target and triggers.' }
}
