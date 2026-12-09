import React from 'react'
import { ChevronDown } from 'lucide-react'
import { getLocalizedFormulaName, resolveArtifactSetPrefs, type CondCatalogMap, type GameNamesBundle, type InvestmentRequest, type UiLocale } from '@giao/go-bridge'
import { formatStatValue, getSetName, getStatName, getWeaponName } from '../../utils/gameDisplay'

export const InvestmentConditionsSummary = React.memo(function InvestmentConditionsSummary({ request, value, gameNames, catalog, locale }: {
  request: InvestmentRequest; value: number | null; gameNames: GameNamesBundle | null; catalog: CondCatalogMap | null; locale: UiLocale
}) {
  const chs = locale === 'chs', { live, optimization: opt } = request
  const colon = chs ? '：' : ': '
  const semi = chs ? '；' : '; '
  const fixed = request.mode === 'quick' || request.mode === 'replace'
  const modes = { avg: chs ? '期望伤害' : 'Average DMG', crit: chs ? '暴击伤害' : 'CRIT DMG', nonCrit: chs ? '未暴击伤害' : 'Non-CRIT DMG' }
  const reactions: Record<string, string> = chs ? { none: '无反应', vaporize: '蒸发', melt: '融化', aggravate: '超激化', spread: '蔓激化' } : { none: 'No reaction', vaporize: 'Vaporize', melt: 'Melt', aggravate: 'Aggravate', spread: 'Spread' }
  const cn = (key: string) => gameNames?.characters[key]?.[locale] ?? key
  const targetName = (tag: typeof live.targetTag) => getLocalizedFormulaName(String(tag.sheet ?? ''), String(tag.name ?? ''), locale) ?? String(tag.name ?? tag.q ?? (chs ? '当前项目' : 'Current target'))
  const frames = live.frames?.filter(f => f.multiplier > 0) ?? []
  const hasFrames = Boolean(live.frames?.length)
  const reaction = reactions[live.reaction ?? 'none'] ?? live.reaction
  const members = [{ character: live.character, weapon: live.weapon, artifacts: live.artifacts }, ...(live.teammates ?? [])]
  const setText = (arts: typeof live.artifacts) => {
    const counts = new Map<string, number>(); arts.forEach(a => counts.set(a.setKey, (counts.get(a.setKey) ?? 0) + 1))
    return [...counts].sort((a,b) => b[1]-a[1]).map(([key,n]) => `${n}×${getSetName(gameNames, key, locale)}`).join(' / ') || (chs ? '未穿戴圣遗物' : 'No artifacts equipped')
  }
  const prefs = resolveArtifactSetPrefs(opt)
  const relevant = (c: NonNullable<typeof live.conditionals>[number]) => {
    const def=catalog?.[c.sheet]?.[c.name]
    if(def?.kind!=='art'&&!gameNames?.artifactSets[c.sheet])return true
    const minimum=def?.section==='set2'||c.name.startsWith('2')?2:4
    const eligible=(m:typeof members[number],i:number)=>{
      if(i===0&&!fixed){
        const four=prefs.allow4pc&&(!prefs.setFilter4.length||prefs.setFilter4.some(key=>key===c.sheet))
        const two=minimum===2&&prefs.allow2pc&&(prefs.setFilter2.length<2||prefs.setFilter2.some(key=>key===c.sheet))
        return four||two
      }
      return ('set4' in m&&m.set4===c.sheet)||(m.artifacts??[]).filter(a=>a.setKey===c.sheet).length>=minimum
    }
    return c.src==='all'?members.some(eligible):Boolean(members[Number(c.src)]&&eligible(members[Number(c.src)]!,Number(c.src)))
  }
  const enabled = (live.conditionals ?? []).filter(c => c.value !== 0 && c.value !== '0' && c.value !== '' && c.value !== 'none' && relevant(c))
  const conditionText = (c: typeof enabled[number], sourceOverride?: string) => {
    const def = catalog?.[c.sheet]?.[c.name]
    const source = sourceOverride ?? (c.src === 'all' ? chs ? '队伍' : 'Team' : cn(members[Number(c.src)]?.character.key ?? c.sheet))
    const listValue = def?.type === 'list' && typeof c.value === 'number' ? def.list?.[c.value - 1] : String(c.value)
    const v = def?.type === 'list' ? def.optionLabels?.[listValue ?? '']?.[locale] ?? listValue : def?.type === 'num' ? String(c.value) : ''
    const setName=def?.kind==='art'||gameNames?.artifactSets[c.sheet]?`${getSetName(gameNames,c.sheet,locale)} · `:''
    return `${source} · ${setName}${def?.label[locale] ?? c.name}${v ? `${colon}${v}` : ''}`
  }
  const setFilters = [
    prefs.allow4pc ? `${chs ? '四件套' : '4-piece'}${colon}${prefs.setFilter4.map(k=>getSetName(gameNames,k,locale)).join(' / ') || (chs ? '不限套装' : 'Any set')}` : '',
    prefs.allow2pc ? `2+2${colon}${prefs.setFilter2.map(k=>getSetName(gameNames,k,locale)).join(' / ') || (chs ? '不限套装' : 'Any set')}` : '',
    prefs.allowRainbow3 ? '2+1+1+1 / 3+1+1' : '', prefs.allowRainbow5 ? chs ? '五散件' : '5 mixed pieces' : '',
  ].filter(Boolean).join(semi)
  const mainFilters = Object.entries(opt.mainStatFilters ?? {}).filter(([, keys])=>keys?.length).map(([slot,keys])=>`${gameNames?.slots[slot as keyof NonNullable<GameNamesBundle['slots']>]?.[locale] ?? slot}${colon}${keys!.map(k=>getStatName(gameNames,k,locale)).join(' / ')}`).join(semi)
  const limits = [
    ...(opt.statFilters ?? []).map(f=>`${getStatName(gameNames,String(f.tag.q),locale)} ${f.isMax ? '≤' : '≥'} ${formatStatValue(String(f.tag.q), f.value + (f.tag.q === 'enerRech_' ? 1 : 0), true)}`),
    ...(opt.customConstraints ?? []).map(f=>`${f.label || targetName(f.tag)} ${f.isMax ? '≤' : '≥'} ${formatStatValue(String(f.tag.q),f.value,true)}`),
  ].join(semi)
  const label = (a: string,b: string) => chs ? a : b
  return <details className="group rounded-xl border border-giao-hairline bg-giao-panel text-xs text-giao-text" aria-label={label('本次计算条件','Calculation conditions')}>
    <summary className="flex flex-wrap items-baseline gap-x-3 gap-y-2 px-4 py-2.5 cursor-pointer list-none [&::-webkit-details-marker]:hidden focus-visible:outline-2 focus-visible:outline-giao-accent focus-visible:outline-offset-2 rounded-xl">
      <span className="text-giao-text-secondary">{fixed ? label('当前配装基准：','Equipped baseline:') : label('重新优化后的基准：','Reoptimized baseline:')}</span>
      <strong className={`text-base giao-num font-semibold tabular-nums ${value === null ? 'text-giao-warning' : 'text-giao-text'}`}>{value === null ? label('无满足当前限制的配装','No build meets the constraints') : Math.round(value).toLocaleString(chs ? 'zh-CN' : 'en-US')}</strong>
      <span className="ml-auto text-giao-text-muted">{modes[live.critMode ?? 'avg']} · {hasFrames ? label(`${frames.length} 项加权输出` ,`${frames.length} weighted actions`) : reaction}</span>
      <span className="inline-flex items-center gap-1 text-giao-accent whitespace-nowrap">{label('计算条件','Conditions')}<ChevronDown className="w-3.5 h-3.5 group-open:rotate-180" /></span>
    </summary>
    <div className="border-t border-giao-hairline px-4 py-3 space-y-3 leading-relaxed break-words [overflow-wrap:anywhere]">
      <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-2 [&>div]:grid [&>div]:grid-cols-[84px_minmax(0,1fr)] [&>div]:gap-3 [&_dt]:text-giao-text-muted [&_dd]:min-w-0 [&_dd]:break-words">
        <div><dt>{label('计算目标','Target')}</dt><dd>{cn(live.character.key)} · {hasFrames ? frames.map(f=>`${f.label || targetName(f.tag)} ×${f.multiplier} (${reactions[f.reaction ?? 'none'] ?? f.reaction})`).join(semi) || label('当前没有有效输出次数','No actions with positive counts') : targetName(live.targetTag)}</dd></div>
        <div><dt>{label('当前武器','Weapon')}</dt><dd>{getWeaponName(gameNames,live.weapon.key,locale)} · Lv.{live.weapon.level} · R{live.weapon.refinement}</dd></div>
        <div><dt>{label('伤害口径','Damage mode')}</dt><dd>{modes[live.critMode ?? 'avg']} · {hasFrames ? label('反应按各项目设置','Reaction per action') : reaction}</dd></div>
        <div><dt>{label('敌人设置','Enemy')}</dt><dd>Lv.{live.enemy?.level ?? 100} · {label('基础抗性','Base RES')} {((live.enemy?.resistance ?? .1)*100).toFixed(1)}%{live.enemy?.defRed_ ? ` · ${label('额外减防','Extra DEF reduction')} ${(live.enemy.defRed_*100).toFixed(1)}%` : ''}{live.enemy?.defIgn_ ? ` · ${label('额外无视防御','Extra DEF ignore')} ${(live.enemy.defIgn_*100).toFixed(1)}%` : ''}</dd></div>
        <div><dt>{label('配装方式','Build mode')}</dt><dd>{fixed ? label('沿用当前圣遗物，不重新求解','Use equipped artifacts without a new search') : label('各方案分别重新优化主C，队友配装按方案设置','Reoptimize the main character for each scenario; teammate builds follow scenario settings')}</dd></div>
        <div><dt>{label('场上角色','On-field')}</dt><dd>{cn(members[Number(live.activeMember ?? '0')]?.character.key ?? live.character.key)}</dd></div>
      </dl>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-1 text-giao-text-secondary" aria-label={label('本次队伍配置','Submitted team')}>
        {members.map((m,i)=><p key={i} className="break-words">{cn(m.character.key)} <span className="giao-num">C{m.character.constellation} · Lv.{m.character.level} · {label('基础天赋','Base talents')} {m.character.talent.auto}/{m.character.talent.skill}/{m.character.talent.burst}</span> · {getWeaponName(gameNames,m.weapon.key,locale)} Lv.{m.weapon.level} R{m.weapon.refinement} · {'set4' in m && m.set4 ? `4×${getSetName(gameNames,m.set4,locale)}` : setText(m.artifacts ?? [])}{'statOverrides' in m && m.statOverrides ? ` · ${label('面板微调','Stat overrides')} ${Object.entries(m.statOverrides).filter(([,v])=>v !== undefined).map(([k,v])=>`${getStatName(gameNames,k,locale)} ${formatStatValue(k,Number(v))}`).join(' / ')}` : ''}</p>)}
      </div>
      <div><span className="text-giao-text-muted">{label('比较用触发设置','Comparison trigger settings')}{colon}</span><span>{enabled.length ? enabled.map(c=>conditionText(c)).join(semi) : label('无手动触发条件','No manual triggers')}</span></div>
      {Object.keys(live.customBuffs ?? {}).length > 0 && <div><span className="text-giao-text-muted">{label('额外增益','Custom bonuses')}{colon}</span>{Object.entries(live.customBuffs!).filter(([,v])=>v !== 0 && v !== undefined).map(([k,v])=>`${getStatName(gameNames,k,locale)} ${formatStatValue(k,Number(v))}`).join(semi)}</div>}
      {!fixed && <div className="space-y-1 border-t border-giao-hairline pt-2" aria-label={label('本次筛选限制','Submitted search constraints')}>
        <p>{label('套装范围','Set scope')}{colon}{setFilters || label('无允许的套装形状','No allowed set shapes')}</p>
        <p>{label('主词条限定','Main stats')}{colon}{mainFilters || label('不限','Any')}</p><p>{label('属性限定','Stat constraints')}{colon}{limits || label('不限','None')}</p>
        <p>{label('候选范围','Inventory scope')}{colon}{label('等级','Level')} ≥{opt.minLevel ?? 0} · {label('星级','Rarity')} ≥{opt.minRarity ?? 4} · {opt.allArtifacts.length} {label('件库存圣遗物','inventory artifacts')}{opt.excludeTeammateArtifacts !== false ? ` · ${label('排除队友已装备','Exclude teammates’ equipment')}` : ''}{opt.excludeEquippedByOthers ? ` · ${label('排除他人已装备','Exclude others’ equipment')}` : ''}{opt.excludeLocked ? ` · ${label('排除锁定','Exclude locked')}` : ''}{opt.excludeArtifactIds?.length ? ` · ${label('指定排除','Explicit exclusions')} ${opt.excludeArtifactIds.length}` : ''}{opt.excludeCharKeys?.length ? ` · ${label('排除指定角色装备','Excluded characters')} ${opt.excludeCharKeys.map(cn).join(' / ')}` : ''}</p>
      </div>}
      {request.mode === 'budget' && <p>{label('金数预算','Cost budget')}{colon}{request.budget} · {label('恰好花满','Exact budget')} · {request.compareRefinements ? label(`追加精炼最高 R${request.maxWeaponRefinement ?? 2}`,`Compare refinement up to R${request.maxWeaponRefinement ?? 2}`) : label('不追加精炼','No refinement upgrades')}</p>}
      {request.members.some(m=>m.candidate) && <div className="space-y-1"><span className="text-giao-text-muted">{label('备选武器与触发','Candidate weapons and triggers')}{colon}</span>{request.members.map((m,i)=>m.candidate && <p key={i}>{cn(members[i]?.character.key ?? '')} · {getWeaponName(gameNames,m.candidate.weapon.key,locale)} R{m.candidate.weapon.refinement} · {m.candidate.conditionals.filter(c=>c.value !== 0 && c.value !== '0' && c.value !== '').map(c=>conditionText(c,cn(members[i]?.character.key ?? ''))).join(semi) || label('无手动触发条件','No manual triggers')}</p>)}</div>}
      {(request.replacement || request.replacements?.length || request.budgetReplacements?.length) ? <div className="space-y-1"><span className="text-giao-text-muted">{label('备选队友与触发','Candidate teammates and triggers')}{colon}</span>{[...(request.replacement ? [request.replacement] : []), ...(request.replacements ?? []), ...(request.budgetReplacements ?? [])].map((rep,i)=><div key={i} className="break-words">
        {cn(rep.teammate.character.key)} · {rep.constellations?.length ? rep.constellations.map(c=>`C${c}`).join(' / ') : `C${rep.teammate.character.constellation}`} · {getWeaponName(gameNames,rep.teammate.weapon.key,locale)} R{rep.teammate.weapon.refinement} · {rep.teammate.set4 ? `4×${getSetName(gameNames,rep.teammate.set4,locale)}` : setText(rep.teammate.artifacts ?? [])}
        <p className="text-giao-text-secondary">{[...rep.conditionals,...(rep.teamConditionals ?? []),...(rep.candidate?.conditionals ?? [])].filter(c=>c.value !== 0 && c.value !== '0' && c.value !== '').map(c=>conditionText(c,cn(rep.teammate.character.key))).join(semi) || label('无手动触发条件','No manual triggers')}</p>
      </div>)}</div> : null}
      <p className="text-giao-text-muted">{label('记录本批结果生成时的设置；修改后需重新计算。触发与层数按各方案的命座、突破及上限生效。','Settings captured for this batch. Recalculate after edits. Triggers and stacks follow the constellation, ascension and limits for each scenario.')}</p>
    </div>
  </details>
})
