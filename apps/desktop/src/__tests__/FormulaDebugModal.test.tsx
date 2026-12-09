import React from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test } from 'vitest'
import { getGameNames, inspectFormulaDebug, listCharacterFormulas, type InspectFormulaRequest } from '@giao/go-bridge'
import { FormulaDebugModal } from '../components/optimizer/FormulaDebugModal'
import { explainInspectFormula, type FormulaExplainContext } from '../utils/formulaExplain'

afterEach(() => cleanup())

const gameNames = getGameNames()

const huTaoTeamRequest: Omit<InspectFormulaRequest, 'statKey' | 'targetTag'> = {
  character: {
    key: 'HuTao',
    level: 90,
    ascension: 6,
    constellation: 1,
    talent: { auto: 10, skill: 10, burst: 8 },
  },
  weapon: {
    key: 'StaffOfHoma',
    level: 90,
    ascension: 6,
    refinement: 1,
    location: 'HuTao',
    lock: true,
  },
  artifacts: [
    {
      id: 'a1',
      setKey: 'CrimsonWitchOfFlames',
      rarity: 5,
      level: 20,
      slotKey: 'flower',
      mainStatKey: 'hp',
      mainStatVal: 4780,
      substats: [
        { key: 'critRate_', value: 10.5, accurateValue: 10.5, rolls: [], efficiency: 0 },
        { key: 'critDMG_', value: 21.0, accurateValue: 21.0, rolls: [], efficiency: 0 },
      ],
      unactivatedSubstats: [],
      location: 'HuTao',
      lock: true,
    },
    {
      id: 'a2',
      setKey: 'CrimsonWitchOfFlames',
      rarity: 5,
      level: 20,
      slotKey: 'goblet',
      mainStatKey: 'pyro_dmg_',
      mainStatVal: 46.6,
      substats: [{ key: 'atk_', value: 15.2, accurateValue: 15.2, rolls: [], efficiency: 0 }],
      unactivatedSubstats: [],
      location: 'HuTao',
      lock: true,
    },
  ],
  teammates: [
    {
      character: {
        key: 'Bennett',
        level: 90,
        ascension: 6,
        constellation: 6,
        talent: { auto: 1, skill: 9, burst: 10 },
      },
      weapon: {
        key: 'SkywardBlade',
        level: 90,
        ascension: 6,
        refinement: 1,
        location: 'Bennett',
        lock: true,
      },
      set4: 'NoblesseOblige',
    },
    {
      character: {
        key: 'Furina',
        level: 90,
        ascension: 6,
        constellation: 2,
        talent: { auto: 1, skill: 10, burst: 10 },
      },
      weapon: {
        key: 'FavoniusSword',
        level: 90,
        ascension: 6,
        refinement: 5,
        location: 'Furina',
        lock: false,
      },
      set4: 'GoldenTroupe',
    },
    {
      character: {
        key: 'Yelan',
        level: 90,
        ascension: 6,
        constellation: 0,
        talent: { auto: 1, skill: 9, burst: 10 },
      },
      weapon: {
        key: 'FavoniusWarbow',
        level: 90,
        ascension: 6,
        refinement: 5,
        location: 'Yelan',
        lock: false,
      },
      set4: 'EmblemOfSeveredFate',
    },
  ],
  conditionals: [
    { src: '1', sheet: 'Bennett', name: 'activeInArea', value: 'activeInArea' },
    { src: '1', sheet: 'NoblesseOblige', name: 'set4', value: 1 },
    { src: '2', sheet: 'Furina', name: 'burstFanfare', value: 250 },
  ],
  locale: 'chs',
}

describe('FormulaDebugModal explicit formulas', () => {
  test('renders explicit HP formula equation and source breakdown instead of generic damage copy', () => {
    const data = inspectFormulaDebug({ ...huTaoTeamRequest, statKey: 'hp' })
    const { container } = render(
      <FormulaDebugModal
        open
        locale="chs"
        gameNames={gameNames}
        loading={false}
        error={null}
        data={data}
        onClose={() => {}}
      />
    )

    expect(screen.getByText('属性计算公式')).toBeInTheDocument()
    expect(screen.queryByText('伤害怎么算出来的')).not.toBeInTheDocument()
    expect(screen.queryByText(/平均伤害的暴击收益/)).not.toBeInTheDocument()

    const eq = container.querySelector('[data-formula-equation="true"]')?.textContent ?? ''
    expect(eq).toContain('基础生命')
    expect(eq).toContain('×')
    expect(eq).toContain('(1 +')
    expect(eq).toContain('生命值%')
    expect(eq).toContain('固定生命')
    expect(eq).toContain('=')

    // Source breakdown distinguishes Hydro resonance & weapon passive
    expect(screen.getByText('双水共鸣')).toBeInTheDocument()
    expect(screen.getByText('武器被动效果')).toBeInTheDocument()
    expect(screen.getByText('圣遗物词条')).toBeInTheDocument()
  })

  test('renders explicit ATK formula including base ATK split, weapon conversion, and Bennett buff', () => {
    const data = inspectFormulaDebug({ ...huTaoTeamRequest, statKey: 'atk' })
    const { container } = render(
      <FormulaDebugModal
        open
        locale="chs"
        gameNames={gameNames}
        loading={false}
        error={null}
        data={data}
        onClose={() => {}}
      />
    )

    const eq = container.querySelector('[data-formula-equation="true"]')?.textContent ?? ''
    expect(eq).toContain('基础攻击')
    expect(eq).toContain('攻击力%')
    expect(eq).toContain('面板转化/增益')
    expect(screen.getByText('角色白值')).toBeInTheDocument()
    expect(screen.getByText('武器白值')).toBeInTheDocument()
    expect(screen.getByText('武器被动转化')).toBeInTheDocument()
    expect(screen.getByText('班尼特 · 技能增益')).toBeInTheDocument()
    expect(screen.getByText('队伍增益（套装/武器）')).toBeInTheDocument()
  })

  test('localizes pyro_dmg_ title and cancels Furina all_dmg_ from Pyro DMG breakdown', () => {
    const data = inspectFormulaDebug({ ...huTaoTeamRequest, statKey: 'pyro_dmg_' })
    const { container } = render(
      <FormulaDebugModal
        open
        locale="chs"
        gameNames={gameNames}
        loading={false}
        error={null}
        data={data}
        onClose={() => {}}
      />
    )

    expect(screen.getByRole('heading', { name: '火元素伤害加成' })).toBeInTheDocument()
    expect(screen.queryByText('pyro_dmg_')).not.toBeInTheDocument()
    const eq = container.querySelector('[data-formula-equation="true"]')?.textContent ?? ''
    expect(eq).toContain('46.6%')
    expect(eq).toContain('15%')
    expect(eq).not.toContain('62.5%')
    expect(screen.getByText('炽烈的炎之魔女（套装）')).toBeInTheDocument()
    expect(screen.getByText('班尼特 · 技能增益')).toBeInTheDocument()
  })

  test('renders explicit multiplicative equation for damage formulas while preserving damage heading', () => {
    const chargedFormula = listCharacterFormulas('HuTao').find((f) => f.tag.name === 'charged') ?? listCharacterFormulas('HuTao')[0]!
    const data = inspectFormulaDebug({
      ...huTaoTeamRequest,
      targetTag: chargedFormula.tag,
    })
    const { container } = render(
      <FormulaDebugModal
        open
        locale="chs"
        gameNames={gameNames}
        loading={false}
        error={null}
        data={data}
        onClose={() => {}}
      />
    )

    expect(screen.getByText('伤害怎么算出来的')).toBeInTheDocument()
    const eq = container.querySelector('[data-formula-equation="true"]')?.textContent ?? ''
    expect(eq).toContain('天赋基础伤害')
    expect(eq).toContain('×')
    expect(eq).toContain('暴击收益')
    expect(eq).toContain('=')
  })

  test('Vesna A4 EM (+75) never mislabels as Pyro Resonance and expands flat HP per artifact slot', () => {
    const mkSub = (key: any, value: number) => ({ key, value, accurateValue: value, rolls: [], efficiency: 0 })
    const vesnaArts = [
      {
        id: 'v1',
        setKey: 'CrimsonWitchOfFlames' as const,
        rarity: 5 as const,
        level: 20,
        slotKey: 'flower' as const,
        mainStatKey: 'hp' as const,
        mainStatVal: 4780,
        substats: [mkSub('hp', 538), mkSub('eleMas', 40)],
        unactivatedSubstats: [],
        location: '' as const,
        lock: true,
      },
      {
        id: 'v2',
        setKey: 'CrimsonWitchOfFlames' as const,
        rarity: 5 as const,
        level: 20,
        slotKey: 'plume' as const,
        mainStatKey: 'atk' as const,
        mainStatVal: 311,
        substats: [mkSub('hp', 537.5)],
        unactivatedSubstats: [],
        location: '' as const,
        lock: true,
      },
      {
        id: 'v3',
        setKey: 'CrimsonWitchOfFlames' as const,
        rarity: 5 as const,
        level: 20,
        slotKey: 'sands' as const,
        mainStatKey: 'eleMas' as const,
        mainStatVal: 186.5,
        substats: [],
        unactivatedSubstats: [],
        location: '' as const,
        lock: true,
      },
      {
        id: 'v4',
        setKey: 'CrimsonWitchOfFlames' as const,
        rarity: 5 as const,
        level: 20,
        slotKey: 'goblet' as const,
        mainStatKey: 'anemo_dmg_' as const,
        mainStatVal: 46.6,
        substats: [mkSub('eleMas', 63)],
        unactivatedSubstats: [],
        location: '' as const,
        lock: true,
      },
      {
        id: 'v5',
        setKey: 'CrimsonWitchOfFlames' as const,
        rarity: 5 as const,
        level: 20,
        slotKey: 'circlet' as const,
        mainStatKey: 'critDMG_' as const,
        mainStatVal: 62.2,
        substats: [mkSub('eleMas', 85.8)],
        unactivatedSubstats: [],
        location: '' as const,
        lock: true,
      },
    ]
    const vesnaReq: Omit<InspectFormulaRequest, 'statKey' | 'targetTag'> = {
      character: { key: 'Vesna', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } },
      weapon: { key: 'SkywardAtlas', level: 90, ascension: 6, refinement: 1, location: 'Vesna', lock: true },
      artifacts: vesnaArts,
      teammates: [
        { character: { key: 'Bennett', level: 90, ascension: 6, constellation: 6, talent: { auto: 1, skill: 9, burst: 10 } }, weapon: { key: 'SkywardBlade', level: 90, ascension: 6, refinement: 1, location: 'Bennett', lock: true } },
        { character: { key: 'Furina', level: 90, ascension: 6, constellation: 0, talent: { auto: 1, skill: 9, burst: 9 } }, weapon: { key: 'FavoniusSword', level: 90, ascension: 6, refinement: 5, location: 'Furina', lock: false } },
        { character: { key: 'Fischl', level: 90, ascension: 6, constellation: 6, talent: { auto: 1, skill: 9, burst: 9 } }, weapon: { key: 'TheStringless', level: 90, ascension: 6, refinement: 5, location: 'Fischl', lock: false } },
      ],
      conditionals: [{ src: '0', sheet: 'Vesna', name: 'a0StellarRadiance', value: 'ss' }],
      locale: 'chs',
    }
    const ctx: FormulaExplainContext = {
      charKey: 'Vesna',
      weaponKey: 'SkywardAtlas',
      artifacts: vesnaArts,
      teamElements: ['anemo', 'pyro', 'hydro', 'electro'],
      teammates: vesnaReq.teammates?.map((m) => ({ charKey: m.character.key, weaponKey: m.weapon.key })),
    }

    const emData = inspectFormulaDebug({ ...vesnaReq, statKey: 'eleMas' })
    const { rerender } = render(
      <FormulaDebugModal open locale="chs" gameNames={gameNames} context={ctx} loading={false} error={null} data={emData} onClose={() => {}} />
    )
    expect(screen.getByText('薇斯纳 · 固有天赋2')).toBeInTheDocument()
    expect(screen.queryByText('双火共鸣')).not.toBeInTheDocument()
    expect(screen.getByText('时之沙 · 主词条')).toBeInTheDocument()
    expect(screen.getByText('理之冠 · 副词条')).toBeInTheDocument()

    const hpData = inspectFormulaDebug({ ...vesnaReq, statKey: 'hp' })
    rerender(
      <FormulaDebugModal open locale="chs" gameNames={gameNames} context={ctx} loading={false} error={null} data={hpData} onClose={() => {}} />
    )
    expect(screen.getByText(/生命值上限 = 基础生命 × \(1 \+ 生命值%\) \+ 固定生命/)).toBeInTheDocument()
    expect(screen.getByText(/无额外加成/)).toBeInTheDocument()
    expect(screen.getByText('生之花 · 主词条')).toBeInTheDocument()
    expect(screen.getByText('生之花 · 副词条')).toBeInTheDocument()
    expect(screen.getByText('死之羽 · 副词条')).toBeInTheDocument()
  })

  test('Nahida Double Dendro + TFD + Instructor merges resonance parts and avoids false Anemo resonance', () => {
    const mkSub = (key: any, value: number) => ({ key, value, accurateValue: value, rolls: [], efficiency: 0 })
    const arts = [
      { id: 'n1', setKey: 'DeepwoodMemories' as const, rarity: 5 as const, level: 20, slotKey: 'sands' as const, mainStatKey: 'eleMas' as const, mainStatVal: 186.5, substats: [], unactivatedSubstats: [], location: '' as const, lock: true },
      { id: 'n2', setKey: 'DeepwoodMemories' as const, rarity: 5 as const, level: 20, slotKey: 'goblet' as const, mainStatKey: 'dendro_dmg_' as const, mainStatVal: 46.6, substats: [mkSub('eleMas', 44)], unactivatedSubstats: [], location: '' as const, lock: true },
    ]
    const req: Omit<InspectFormulaRequest, 'statKey' | 'targetTag'> = {
      character: { key: 'Nahida', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 10, burst: 10 } },
      weapon: { key: 'AThousandFloatingDreams', level: 90, ascension: 6, refinement: 1, location: 'Nahida', lock: true },
      artifacts: arts,
      teammates: [
        { character: { key: 'Nilou', level: 90, ascension: 6, constellation: 0, talent: { auto: 1, skill: 9, burst: 9 } }, weapon: { key: 'KeyOfKhajNisut', level: 90, ascension: 6, refinement: 1, location: 'Nilou', lock: true } },
        { character: { key: 'SangonomiyaKokomi', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }, weapon: { key: 'PrototypeAmber', level: 90, ascension: 6, refinement: 5, location: 'SangonomiyaKokomi', lock: false } },
        { character: { key: 'Collei', level: 90, ascension: 6, constellation: 6, talent: { auto: 1, skill: 9, burst: 9 } }, weapon: { key: 'FavoniusWarbow', level: 90, ascension: 6, refinement: 5, location: 'Collei', lock: false }, set4: 'Instructor' },
      ],
      conditionals: [
        { src: 'all', sheet: 'reso', name: 'nearbyDendro1', value: 1 },
        { src: 'all', sheet: 'reso', name: 'nearbyDendro2', value: 1 },
        { src: '3', sheet: 'Instructor', name: 'set4', value: 1 },
      ],
      locale: 'chs',
    }
    const ctx: FormulaExplainContext = {
      charKey: 'Nahida',
      weaponKey: 'AThousandFloatingDreams',
      artifacts: arts,
      teamElements: ['dendro', 'hydro', 'hydro', 'dendro'],
      teammates: req.teammates?.map((m) => ({ charKey: m.character.key, weaponKey: m.weapon.key })),
    }

    const emExp = explainInspectFormula(inspectFormulaDebug({ ...req, statKey: 'eleMas' }), 'chs', gameNames, ctx)
    expect(emExp.symbolicFormula).toContain('双草共鸣')
    expect(emExp.symbolicFormula).toContain('教官（套装）')
    expect(emExp.symbolicFormula).toContain('千夜浮梦 · 武器被动')
    const resoRow = emExp.detailRows.find((r) => r.label === '双草共鸣')
    expect(resoRow?.valueText).toBe('+100')
    expect(resoRow?.subItems?.map((s) => s.label)).toEqual(['基础', '燃烧/原激化/绽放', '激化/超绽放/烈绽放'])

    const dmgExp = explainInspectFormula(inspectFormulaDebug({ ...req, statKey: 'dendro_dmg_' }), 'chs', gameNames, ctx)
    expect(dmgExp.symbolicFormula).not.toContain('双风共鸣')
    expect(dmgExp.symbolicFormula).toContain('千夜浮梦 · 武器被动')
    expect(dmgExp.symbolicFormula).toContain('深林的记忆（套装）')
  })

  test('handles overcapped CRIT Rate, Raiden A4, teammate Xiphos ER, Geo Resonance, Kokomi Heal, and bare 100% ER', () => {
    const mkSub = (key: any, value: number) => ({ key, value, accurateValue: value, rolls: [], efficiency: 0 })
    const raidenArts = [
      { id: 'r1', setKey: 'EmblemOfSeveredFate' as const, rarity: 5 as const, level: 20, slotKey: 'flower' as const, mainStatKey: 'hp' as const, mainStatVal: 4780, substats: [mkSub('critRate_', 25)], unactivatedSubstats: [], location: '' as const, lock: true },
      { id: 'r2', setKey: 'EmblemOfSeveredFate' as const, rarity: 5 as const, level: 20, slotKey: 'plume' as const, mainStatKey: 'atk' as const, mainStatVal: 311, substats: [mkSub('critRate_', 25)], unactivatedSubstats: [], location: '' as const, lock: true },
      { id: 'r3', setKey: 'EmblemOfSeveredFate' as const, rarity: 5 as const, level: 20, slotKey: 'sands' as const, mainStatKey: 'enerRech_' as const, mainStatVal: 51.8, substats: [mkSub('critRate_', 25)], unactivatedSubstats: [], location: '' as const, lock: true },
      { id: 'r4', setKey: 'EmblemOfSeveredFate' as const, rarity: 5 as const, level: 20, slotKey: 'circlet' as const, mainStatKey: 'critRate_' as const, mainStatVal: 31.1, substats: [], unactivatedSubstats: [], location: '' as const, lock: true },
    ]
    const raidenReq: Omit<InspectFormulaRequest, 'statKey' | 'targetTag'> = {
      character: { key: 'RaidenShogun', level: 90, ascension: 6, constellation: 2, talent: { auto: 6, skill: 9, burst: 10 } },
      weapon: { key: 'EngulfingLightning', level: 90, ascension: 6, refinement: 1, location: 'RaidenShogun', lock: true },
      artifacts: raidenArts,
      teammates: [],
      conditionals: [],
      customBuffs: { eleMas: 120 },
      locale: 'chs',
    }
    const raidenCtx: FormulaExplainContext = {
      charKey: 'RaidenShogun',
      weaponKey: 'EngulfingLightning',
      artifacts: raidenArts,
      customBuffs: { eleMas: 120 },
    }

    const crExp = explainInspectFormula(inspectFormulaDebug({ ...raidenReq, statKey: 'critRate_' }), 'chs', gameNames, raidenCtx)
    expect(crExp.symbolicFormula).toBe('暴击率 = min(角色基础暴击 + 圣遗物词条, 100%)')
    expect(crExp.note).toContain('111.1%')

    const electroExp = explainInspectFormula(inspectFormulaDebug({ ...raidenReq, statKey: 'electro_dmg_' }), 'chs', gameNames, raidenCtx)
    expect(electroExp.symbolicFormula).toContain('雷电将军 · 固有天赋2')

    const customEmExp = explainInspectFormula(inspectFormulaDebug({ ...raidenReq, statKey: 'eleMas' }), 'chs', gameNames, raidenCtx)
    expect(customEmExp.symbolicFormula).toBe('元素精通 = 自定义增益')

    const defExp = explainInspectFormula(inspectFormulaDebug({ ...raidenReq, statKey: 'def' }), 'chs', gameNames, raidenCtx)
    expect(defExp.symbolicFormula).toBe('防御力 = 基础防御 × (1 + 防御力%) + 固定防御')

    // Teammate Xiphos' Moonlight ER conversion must attribute to Xiphos, NOT Ayaka's Mistsplitter
    const ayakaReq: Omit<InspectFormulaRequest, 'statKey' | 'targetTag'> = {
      character: { key: 'KamisatoAyaka', level: 90, ascension: 6, constellation: 0, talent: { auto: 10, skill: 9, burst: 10 } },
      weapon: { key: 'MistsplitterReforged', level: 90, ascension: 6, refinement: 1, location: 'KamisatoAyaka', lock: true },
      artifacts: [],
      teammates: [
        { character: { key: 'Shenhe', level: 90, ascension: 6, constellation: 0, talent: { auto: 1, skill: 10, burst: 9 } }, weapon: { key: 'CalamityQueller', level: 90, ascension: 6, refinement: 1, location: 'Shenhe', lock: true } },
        { character: { key: 'KaedeharaKazuha', level: 90, ascension: 6, constellation: 0, talent: { auto: 1, skill: 9, burst: 9 } }, weapon: { key: 'XiphosMoonlight', level: 90, ascension: 6, refinement: 5, location: 'KaedeharaKazuha', lock: false } },
        { character: { key: 'SangonomiyaKokomi', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }, weapon: { key: 'PrototypeAmber', level: 90, ascension: 6, refinement: 5, location: 'SangonomiyaKokomi', lock: false } },
      ],
      conditionals: [{ src: 'all', sheet: 'static', name: 'enemyFrozen', value: 1 }],
      locale: 'chs',
    }
    const ayakaCtx: FormulaExplainContext = {
      charKey: 'KamisatoAyaka',
      weaponKey: 'MistsplitterReforged',
      artifacts: [],
      teamElements: ['cryo', 'cryo', 'anemo', 'hydro'],
      teammates: ayakaReq.teammates?.map((m) => ({ charKey: m.character.key, weaponKey: m.weapon.key })),
    }
    const xiphosEr = explainInspectFormula(inspectFormulaDebug({ ...ayakaReq, statKey: 'enerRech_' }), 'chs', gameNames, ayakaCtx)
    expect(xiphosEr.symbolicFormula).toBe('元素充能效率 = 基础充能 + 西福斯的月光 · 被动转化')
    expect(xiphosEr.symbolicFormula).not.toContain('雾切之回光')
    const cryoCr = explainInspectFormula(inspectFormulaDebug({ ...ayakaReq, statKey: 'critRate_' }), 'chs', gameNames, ayakaCtx)
    expect(cryoCr.symbolicFormula).toContain('双冰共鸣')

    // Kokomi Healing Bonus + 0% CRIT Rate note + bare 100% ER
    const kokomiReq: Omit<InspectFormulaRequest, 'statKey' | 'targetTag'> = {
      character: { key: 'SangonomiyaKokomi', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } },
      weapon: { key: 'EverlastingMoonglow', level: 90, ascension: 6, refinement: 1, location: 'SangonomiyaKokomi', lock: true },
      artifacts: [],
      teammates: [],
      conditionals: [],
      locale: 'chs',
    }
    const kokomiCtx: FormulaExplainContext = { charKey: 'SangonomiyaKokomi', weaponKey: 'EverlastingMoonglow', artifacts: [] }
    const healExp = explainInspectFormula(inspectFormulaDebug({ ...kokomiReq, statKey: 'heal_' }), 'chs', gameNames, kokomiCtx)
    expect(healExp.symbolicFormula).toContain('珊瑚宫心海 · 固有天赋')
    expect(healExp.symbolicFormula).toContain('不灭月华 · 武器被动')
    const zeroCr = explainInspectFormula(inspectFormulaDebug({ ...kokomiReq, statKey: 'critRate_' }), 'chs', gameNames, kokomiCtx)
    expect(zeroCr.numericFormula).toBe('0%')
    expect(zeroCr.note).toContain('0%')
    const baseEr = explainInspectFormula(inspectFormulaDebug({ ...kokomiReq, statKey: 'enerRech_' }), 'chs', gameNames, kokomiCtx)
    expect(baseEr.symbolicFormula).toBe('元素充能效率 = 基础充能')
    expect(baseEr.numericFormula).toBe('100% = 100%')
  })
})
