import type {
  BetaPackManifest,
  BetaPackPlugin,
} from '../packages/go-bridge/src/engine/BetaPackRegistry'
import type { CondCatalogMap } from '../packages/go-bridge/src/engine/CondCatalog'
import {
  ANASTASYA_FORMULA_META,
  buildAnastasyaEntries,
  buildAnastasyaTargetNode,
  getAnastasyaStellarBuckets,
  listAnastasyaFormulas,
} from './anastasya'
import { buildBetaArtifactEntries } from './artifacts'
import {
  buildDanicaEntries,
  buildDanicaTargetNode,
  DANICA_FORMULA_META,
  getDanicaStellarBuckets,
  listDanicaFormulas,
} from './danica'
import { buildBetaWeaponEntries } from './weapons'

export const BETA_MANIFEST: BetaPackManifest = {
  packVersion: '7.2.54',
  gameBetaVersion: '7.3',
  characters: ['Danica', 'Anastasya'],
  weapons: ['TorrentsOfSpring', 'Silverdawn', 'BlazingLionfang'],
  artifactSets: ['EpochalAdvent', 'EmpyreanSojourn'],
  assets: {
    characters: {
      Danica: 'UI_AvatarIcon_Danica.webp',
      Anastasya: 'UI_AvatarIcon_Anastasya.webp',
    },
    weapons: {
      TorrentsOfSpring: 'UI_EquipIcon_Claymore_Anchor_Awaken.webp',
      Silverdawn: 'UI_EquipIcon_Bow_Ullr_Awaken.webp',
      BlazingLionfang: 'UI_EquipIcon_Claymore_NatlanEventVennessa_Awaken.webp',
    },
    artifactSets: {
      EpochalAdvent: {
        flower: 'UI_RelicIcon_15049_4.webp',
        plume: 'UI_RelicIcon_15049_2.webp',
        sands: 'UI_RelicIcon_15049_5.webp',
        goblet: 'UI_RelicIcon_15049_1.webp',
        circlet: 'UI_RelicIcon_15049_3.webp',
      },
      EmpyreanSojourn: {
        flower: 'UI_RelicIcon_15050_4.webp',
        plume: 'UI_RelicIcon_15050_2.webp',
        sands: 'UI_RelicIcon_15050_5.webp',
        goblet: 'UI_RelicIcon_15050_1.webp',
        circlet: 'UI_RelicIcon_15050_3.webp',
      },
    },
  },
}

const CHAR_ELEMENTS: Record<string, string> = {
  Danica: 'electro',
  Anastasya: 'cryo',
}

const gameNamesPatch: BetaPackPlugin['gameNamesPatch'] = {
  characters: {
    Danica: { chs: '达妮卡', en: 'Danica', element: 'electro', weaponType: 'claymore', rarity: 5 },
    Anastasya: { chs: '安娜丝塔夏', en: 'Anastasya', element: 'cryo', weaponType: 'bow', rarity: 5 },
  },
  weapons: {
    TorrentsOfSpring: { chs: '春潮', en: 'Torrents of Spring', weaponType: 'claymore', rarity: 5 },
    Silverdawn: { chs: '银昼', en: 'Silverdawn', weaponType: 'bow', rarity: 5 },
    BlazingLionfang: { chs: '炎烈狮牙', en: 'Blazing Lionfang', weaponType: 'claymore', rarity: 4 },
  },
  artifactSets: {
    EpochalAdvent: {
      chs: '肇史之遗',
      en: 'Epochal Advent',
      rarity: 5,
      pieces: {
        flower: { chs: '恩典之华', en: 'Blossom of Grace' },
        plume: { chs: '承命之翎', en: 'Pinion of Ordained Duty' },
        sands: { chs: '含信之晷', en: 'Sundial of the Everfaithful' },
        goblet: { chs: '坚贞之盏', en: 'Chalice of Steadfastness' },
        circlet: { chs: '公义之冕', en: 'Crown of Righteousness' },
      },
    },
    EmpyreanSojourn: {
      chs: '遥天奉翠华引',
      en: 'Empyrean Sojourn',
      rarity: 5,
      pieces: {
        flower: { chs: '尘露一捻', en: 'Blossom of the Ephemeral Dawn' },
        plume: { chs: '清溪拾羽', en: 'Plume of the Crystal Rill' },
        sands: { chs: '玉漏眠迟', en: 'Sundial of the Lingering Hours' },
        goblet: { chs: '韶景倾杯', en: 'Goblet of Vernal Splendor' },
        circlet: { chs: '晴云选冠', en: 'Circlet of the Sunlit Firmament' },
      },
    },
  },
}

const condCatalogPatch: CondCatalogMap = {
  Danica: {
    anchorActive: {
      sheet: 'Danica',
      name: 'anchorActive',
      kind: 'char',
      type: 'bool',
      section: 'skill',
      teamBuff: true,
      label: { chs: '准雷定锚存在 (A1减雷抗15% / C6全队星超导擢升15%)', en: 'Anchor Active (-15% Electro RES / C6 +15% Elev.)' },
      sectionTitle: { chs: '元素战技 · 涤尘准锚', en: 'Elemental Skill · Scouring Anchor' },
    },
    gleamStellarConduct: {
      sheet: 'Danica',
      name: 'gleamStellarConduct',
      kind: 'char',
      type: 'bool',
      section: 'passive1',
      teamBuff: true,
      minAscension: 1,
      label: { chs: '辉映·星超导 (A1额外减雷抗15% · 减冰抗30%)', en: 'Gleam: Stellar-Conduct (A1 -15% Electro / -30% Cryo RES)' },
      sectionTitle: { chs: '固有天赋1 · 古海浪的咏歌', en: 'A1 Passive' },
    },
    form: {
      sheet: 'Danica',
      name: 'form',
      kind: 'char',
      type: 'list',
      list: ['none', 'guard', 'sweeper'],
      optionLabels: {
        none: { chs: '常规状态', en: 'None' },
        guard: { chs: '女仆·御前护卫 (A4 +20%攻 / Q全队加攻 / C6场上星超导增伤)', en: 'Guard Form' },
        sweeper: { chs: '女仆·清扫者 (Q强化荡除之志 / C2+500%攻羽毛 / C6双暴)', en: 'Sweeper Form' },
      },
      section: 'skill',
      teamBuff: true,
      label: { chs: '侍者形态', en: 'Attendant Form' },
      sectionTitle: { chs: '特殊元素战技形态', en: 'Special Skill Form' },
    },
    qEnhanced: {
      sheet: 'Danica',
      name: 'qEnhanced',
      kind: 'char',
      type: 'bool',
      section: 'burst',
      teamBuff: true,
      label: { chs: '施放元素爆发后强化 (御前护卫加攻 / 清扫者荡除之志星超导增伤)', en: 'Burst 20s Enhancement' },
      sectionTitle: { chs: '元素爆发 · 净世卫仪', en: 'Elemental Burst · Rite to Cleanse' },
    },
    c2HoldOrder: {
      sheet: 'Danica',
      name: 'c2HoldOrder',
      kind: 'char',
      type: 'bool',
      section: 'constellation2',
      teamBuff: false,
      minConstellation: 2,
      label: { chs: '清扫御令 · 长按普攻荡除之志 (独立150%伤害)', en: 'C2 Sweeping Order (150% DMG)' },
      sectionTitle: { chs: '2命 · 炽流砂的静心', en: 'C2' },
    },
    c2Hymn: {
      sheet: 'Danica',
      name: 'c2Hymn',
      kind: 'char',
      type: 'bool',
      section: 'constellation2',
      teamBuff: true,
      minConstellation: 2,
      label: { chs: '祝歌羽毛 (全队星超导+80%攻 / 自身清扫者+500%攻)', en: 'C2 Hymn Feather (+80% / +500% ATK)' },
      sectionTitle: { chs: '2命 · 炽流砂的静心', en: 'C2' },
    },
  },
  Anastasya: {
    blessing: {
      sheet: 'Anastasya',
      name: 'blessing',
      kind: 'char',
      type: 'list',
      list: ['none', 'mercy', 'glory'],
      optionLabels: {
        none: { chs: '无加护', en: 'None' },
        mercy: { chs: '慈爱加护 (后台副C / C2全队星烁暴伤+50% / C6凯旋×2+擢升10%)', en: 'Mercy Blessing' },
        glory: { chs: '荣耀加护 (站场枪技 / C2独立×1.3 / C6裁灭三段×2.5+擢升20%)', en: 'Glory Blessing' },
      },
      section: 'skill',
      teamBuff: true,
      label: { chs: '加护状态', en: 'Blessing State' },
      sectionTitle: { chs: '元素战技 · 极星圣裁', en: 'Elemental Skill' },
    },
    qBuffActive: {
      sheet: 'Anastasya',
      name: 'qBuffActive',
      kind: 'char',
      type: 'bool',
      section: 'burst',
      teamBuff: true,
      label: { chs: '致新世界 · 全队星烁反应增伤', en: 'Burst: To the New World (Team Stellar DMG%)' },
      sectionTitle: { chs: '元素爆发 · 致新世界', en: 'Elemental Burst' },
    },
    honorMode: {
      sheet: 'Anastasya',
      name: 'honorMode',
      kind: 'char',
      type: 'list',
      list: ['auto', 'none', '1', '1.33', '2', '3', '4'],
      optionLabels: {
        auto: { chs: '自动按4人队计算 (慈爱0命4/3层·C1=2层 / 荣耀=4层)', en: 'Auto (4-member team)' },
        none: { chs: '0 层', en: '0 Stacks' },
        '1': { chs: '1 层 (暴伤+12%)', en: '1 Stack' },
        '1.33': { chs: '4/3 层 (0命慈爱均分)', en: '4/3 Stacks' },
        '2': { chs: '2 层 (C1慈爱均分)', en: '2 Stacks' },
        '3': { chs: '3 层', en: '3 Stacks' },
        '4': { chs: '4 层 (满层)', en: '4 Stacks (Max)' },
      },
      section: 'passive1',
      teamBuff: true,
      minAscension: 1,
      label: { chs: '荣勋层数 (A1暴伤 / C1冰攻或精通 / C4×1.3)', en: 'Honor Stacks' },
      sectionTitle: { chs: '固有天赋1 · 煌夜的明威', en: 'A1 Passive' },
    },
  },
  TorrentsOfSpring: {
    lawActive: {
      sheet: 'TorrentsOfSpring',
      name: 'lawActive',
      kind: 'weapon',
      type: 'bool',
      section: 'passive',
      teamBuff: true,
      label: { chs: '侍者的律准 (场上角色星超导增伤 +20%~40%)', en: 'Law of the Attendant (On-field Stellar-Conduct DMG%)' },
      sectionTitle: { chs: '破浪的雷响', en: 'Wavebreaking Thunder' },
    },
    lawEnhanced: {
      sheet: 'TorrentsOfSpring',
      name: 'lawEnhanced',
      kind: 'weapon',
      type: 'bool',
      section: 'passive',
      teamBuff: true,
      label: { chs: '触发星超导后强化 (装备者攻+16%~32% & 星超导再+20%~40%)', en: 'Enhanced Law (+ATK% & +Stellar-Conduct DMG%)' },
      sectionTitle: { chs: '破浪的雷响', en: 'Wavebreaking Thunder' },
    },
  },
  Silverdawn: {
    whiteCrown: {
      sheet: 'Silverdawn',
      name: 'whiteCrown',
      kind: 'weapon',
      type: 'bool',
      section: 'passive',
      teamBuff: false,
      label: { chs: '白冕的遗礼 (攻击力 +40%~88% · 星烁暴伤 +40%~88%)', en: 'White Crown (+ATK% & +Stellar CRIT DMG)' },
      sectionTitle: { chs: '致白星的序礼', en: 'White Star Overture' },
    },
  },
  BlazingLionfang: {
    revivingSpark: {
      sheet: 'BlazingLionfang',
      name: 'revivingSpark',
      kind: 'weapon',
      type: 'bool',
      section: 'passive',
      teamBuff: false,
      label: { chs: '焕生星火 (后台5秒后攻击力 +20%~40%)', en: 'Reviving Spark (+ATK%)' },
      sectionTitle: { chs: '共愿的盟誓之歌', en: 'Song of Our Covenant' },
    },
  },
  EpochalAdvent: {
    starfireActive: {
      sheet: 'EpochalAdvent',
      name: 'starfireActive',
      kind: 'art',
      type: 'bool',
      section: 'set4',
      teamBuff: false,
      label: { chs: '4件套 · 不灭明光 (冰伤暴击+20%，冰系星烁再+20%)', en: '4pc: Cryo CRIT Rate +20% (+20% Cryo Stellar)' },
      sectionTitle: { chs: '肇史之遗 4件套', en: 'Epochal Advent 4pc' },
    },
  },
}

const formulaNamesPatch: BetaPackPlugin['formulaNamesPatch'] = {
  Danica: Object.fromEntries(DANICA_FORMULA_META.map((m) => [m.name, { chs: m.chs, en: m.en }])),
  Anastasya: Object.fromEntries(ANASTASYA_FORMULA_META.map((m) => [m.name, { chs: m.chs, en: m.en }])),
}

const specialReactionMetaPatch: BetaPackPlugin['specialReactionMetaPatch'] = {
  ...Object.fromEntries(
    DANICA_FORMULA_META.filter((m) => m.stellar).map((m) => [
      `Danica:${m.name}`,
      { variant: 'stellarconduct' as const, resist: 'electro' as const, reactionMult: 1 },
    ])
  ),
  ...Object.fromEntries(
    ANASTASYA_FORMULA_META.filter((m) => m.stellar).map((m) => [
      `Anastasya:${m.name}`,
      { variant: m.stellar!, resist: 'cryo' as const, reactionMult: 1 },
    ])
  ),
}

const betaPackPlugin: BetaPackPlugin = {
  manifest: BETA_MANIFEST,
  gameNamesPatch,
  condCatalogPatch,
  formulaNamesPatch,
  specialReactionMetaPatch,
  listCharacterFormulas(charKey) {
    if (charKey === 'Danica') return listDanicaFormulas()
    if (charKey === 'Anastasya') return listAnastasyaFormulas()
    return []
  },
  buildTeamEntries(ctx, sdk) {
    const out = []
    for (const m of ctx.members) {
      if (m.character.key === 'Danica') {
        out.push(...buildDanicaEntries(m, ctx.conditionals, sdk))
      } else if (m.character.key === 'Anastasya') {
        out.push(...buildAnastasyaEntries(m, ctx.conditionals, sdk, CHAR_ELEMENTS))
      }
      out.push(...buildBetaWeaponEntries(m, ctx.conditionals, sdk))
      out.push(...buildBetaArtifactEntries(m, ctx.conditionals, sdk))
    }
    return out
  },
  buildTargetNode(tag, ctx, sdk) {
    if (tag.sheet === 'Danica') {
      return buildDanicaTargetNode(tag, ctx.member0, ctx.conditionals, sdk, ctx.preset)
    }
    if (tag.sheet === 'Anastasya') {
      return buildAnastasyaTargetNode(tag, ctx.member0, ctx.conditionals, sdk, ctx.preset)
    }
    return null
  },
  getStellarExtraBuckets(variant, ctx, sdk) {
    const baseDmgNodes = []
    const specialDmgNodes = []
    const directDmgIncNodes = []
    for (const m of ctx.members) {
      if (m.character.key === 'Danica') {
        const b = getDanicaStellarBuckets(m, variant, ctx.activeMember, ctx.conditionals, sdk)
        baseDmgNodes.push(...b.baseDmgNodes)
        specialDmgNodes.push(...b.specialDmgNodes)
        directDmgIncNodes.push(...b.directDmgIncNodes)
      } else if (m.character.key === 'Anastasya') {
        const b = getAnastasyaStellarBuckets(m, variant, ctx.conditionals, sdk)
        baseDmgNodes.push(...b.baseDmgNodes)
        specialDmgNodes.push(...b.specialDmgNodes)
        directDmgIncNodes.push(...b.directDmgIncNodes)
      }
    }
    return { baseDmgNodes, specialDmgNodes, directDmgIncNodes }
  },
}

export default betaPackPlugin
