import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..', '..', '..')
const goRoot = path.join(repoRoot, 'vendor', 'genshin-optimizer')

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'))
}

function readJsonOptional(filePath) {
  if (!fs.existsSync(filePath)) return null
  return readJson(filePath)
}

function main() {
  const goPkg = readJson(path.join(goRoot, 'package.json'))
  const dmLocRoot = path.join(goRoot, 'libs', 'gi', 'dm-localization', 'assets', 'locales')
  const locRoot = path.join(goRoot, 'libs', 'gi', 'localization', 'assets', 'locales')
  const allStatPath = path.join(goRoot, 'libs', 'gi', 'stats', 'src', 'allStat_gen.json')

  const chsArtNames = readJson(path.join(dmLocRoot, 'chs', 'artifactNames_gen.json'))
  const chtArtNames = readJsonOptional(path.join(dmLocRoot, 'cht', 'artifactNames_gen.json')) ?? {}
  const enArtNames = readJson(path.join(dmLocRoot, 'en', 'artifactNames_gen.json'))
  const chsCharNames = readJson(path.join(dmLocRoot, 'chs', 'charNames_gen.json'))
  const chtCharNames = readJsonOptional(path.join(dmLocRoot, 'cht', 'charNames_gen.json')) ?? {}
  const enCharNames = readJson(path.join(dmLocRoot, 'en', 'charNames_gen.json'))
  const chsWepNames = readJson(path.join(dmLocRoot, 'chs', 'weaponNames_gen.json'))
  const chtWepNames = readJsonOptional(path.join(dmLocRoot, 'cht', 'weaponNames_gen.json')) ?? {}
  const enWepNames = readJson(path.join(dmLocRoot, 'en', 'weaponNames_gen.json'))
  const chsStatKeys = readJson(path.join(dmLocRoot, 'chs', 'statKey_gen.json'))
  const chtStatKeys = readJsonOptional(path.join(dmLocRoot, 'cht', 'statKey_gen.json')) ?? {}
  const enStatKeys = readJson(path.join(dmLocRoot, 'en', 'statKey_gen.json'))
  const chsArtLoc = readJson(path.join(locRoot, 'chs', 'artifact.json'))
  const chtArtLoc = readJsonOptional(path.join(locRoot, 'cht', 'artifact.json')) ?? {}
  const enArtLoc = readJson(path.join(locRoot, 'en', 'artifact.json'))
  const allStats = readJson(allStatPath)

  const chtSlotFallback = {
    flower: '生之花',
    plume: '死之羽',
    sands: '時之沙',
    goblet: '空之杯',
    circlet: '理之冠',
  }
  const slots = {}
  for (const slotKey of ['flower', 'plume', 'sands', 'goblet', 'circlet']) {
    slots[slotKey] = {
      chs: chsArtLoc.slotName?.[slotKey] ?? slotKey,
      cht: chtArtLoc.slotName?.[slotKey] ?? chtSlotFallback[slotKey] ?? slotKey,
      en: enArtLoc.slotName?.[slotKey] ?? slotKey,
    }
  }

  const statKeys = {}
  for (const key of Object.keys(enStatKeys)) {
    statKeys[key] = {
      chs: chsStatKeys[key] ?? enStatKeys[key],
      cht: chtStatKeys[key] ?? chsStatKeys[key] ?? enStatKeys[key],
      en: enStatKeys[key],
      isPercent: key.endsWith('_'),
    }
  }

  const artifactSets = {}
  for (const setKey of Object.keys(enArtNames)) {
    const chsDetail = readJsonOptional(path.join(dmLocRoot, 'chs', `artifact_${setKey}_gen.json`))
    const chtDetail = readJsonOptional(path.join(dmLocRoot, 'cht', `artifact_${setKey}_gen.json`))
    const enDetail = readJsonOptional(path.join(dmLocRoot, 'en', `artifact_${setKey}_gen.json`))
    const pieces = {}
    for (const slotKey of ['flower', 'plume', 'sands', 'goblet', 'circlet']) {
      const chsPiece = chsDetail?.pieces?.[slotKey]?.name
      const chtPiece = chtDetail?.pieces?.[slotKey]?.name
      const enPiece = enDetail?.pieces?.[slotKey]?.name
      if (chsPiece || chtPiece || enPiece) {
        pieces[slotKey] = {
          chs: chsPiece ?? '',
          cht: chtPiece ?? chsPiece ?? '',
          en: enPiece ?? '',
        }
      }
    }
    const artMeta = allStats.art?.data?.[setKey]
    const rarities = Array.isArray(artMeta?.rarities) && artMeta.rarities.length > 0 ? artMeta.rarities : [5]
    const maxRarity = Math.max(...rarities)
    artifactSets[setKey] = {
      chs: chsArtNames[setKey] ?? enArtNames[setKey],
      cht: chtArtNames[setKey] ?? chsArtNames[setKey] ?? enArtNames[setKey],
      en: enArtNames[setKey],
      rarities,
      maxRarity,
      setEffects: {
        chs: chsDetail?.setEffects ?? {},
        en: enDetail?.setEffects ?? {},
      },
      pieces,
    }
  }

  function inferTravelerElement(charKey) {
    const lower = charKey.toLowerCase()
    for (const ele of ['anemo', 'geo', 'electro', 'dendro', 'hydro', 'pyro', 'cryo']) {
      if (lower.includes(ele)) return ele
    }
    return 'anemo'
  }

  const formulaCharDir = path.join(goRoot, 'libs', 'gi', 'formula', 'src', 'data', 'char')
  const talentBoostByChar = {}
  if (fs.existsSync(formulaCharDir)) {
    for (const file of fs.readdirSync(formulaCharDir)) {
      if (!file.endsWith('.ts') || file === 'index.ts' || file === 'util.ts') continue
      const ck = file.slice(0, -3)
      const srcText = fs.readFileSync(path.join(formulaCharDir, file), 'utf-8')
      const boost = {}
      for (const m of srcText.matchAll(/ownBuff\.char\.(auto|skill|burst)\.add\(\s*cmpGE\(\s*constellation\s*,\s*(3|5)\s*,\s*3/g)) {
        if (m[2] === '3') boost.c3 = m[1]
        else if (m[2] === '5') boost.c5 = m[1]
      }
      if (boost.c3 || boost.c5) {
        talentBoostByChar[ck] = boost
      }
    }
  }

  const characters = {}
  const uiCharacters = {}
  for (const charKey of Object.keys(enCharNames)) {
    if (charKey === 'Somnia') continue
    const chs = chsCharNames[charKey] ?? enCharNames[charKey]
    const cht = chtCharNames[charKey] ?? chs
    const en = enCharNames[charKey]
    characters[charKey] = { chs, cht, en }

    const isTraveler = charKey.startsWith('Traveler')
    const statRec = allStats.char?.data?.[charKey]
    const tb =
      talentBoostByChar[charKey] ??
      (charKey === 'TravelerAnemoF' || charKey === 'TravelerAnemoM'
        ? talentBoostByChar.TravelerAnemo
        : charKey === 'TravelerGeoF' || charKey === 'TravelerGeoM'
          ? talentBoostByChar.TravelerGeo
          : charKey === 'TravelerElectroF' || charKey === 'TravelerElectroM'
            ? talentBoostByChar.TravelerElectro
            : charKey === 'TravelerDendroF' || charKey === 'TravelerDendroM'
              ? talentBoostByChar.TravelerDendro
              : charKey === 'TravelerHydroF' || charKey === 'TravelerHydroM'
                ? talentBoostByChar.TravelerHydro
                : charKey === 'TravelerPyroF' || charKey === 'TravelerPyroM'
                  ? talentBoostByChar.TravelerPyro
                  : undefined)
    uiCharacters[charKey] = {
      chs,
      en,
      element: isTraveler ? inferTravelerElement(charKey) : (statRec?.ele ?? 'anemo'),
      weaponType: isTraveler ? 'sword' : (statRec?.weaponType ?? 'sword'),
      rarity: isTraveler ? 5 : (statRec?.rarity ?? 5),
      ...(tb ? { talentBoost: tb } : {}),
    }
  }

  const weapons = {}
  for (const wepKey of Object.keys(enWepNames)) {
    const statRec = allStats.weapon?.data?.[wepKey]
    weapons[wepKey] = {
      chs: chsWepNames[wepKey] ?? enWepNames[wepKey],
      en: enWepNames[wepKey],
      weaponType: statRec?.weaponType ?? 'sword',
      rarity: statRec?.rarity ?? 4,
    }
  }

  // Convert raw decimal percentages in allStat_gen to display values matching in-game UI
  const mainStatDisplay = {}
  for (const [rarity, statMap] of Object.entries(allStats.art.main)) {
    mainStatDisplay[rarity] = {}
    for (const [statKey, arr] of Object.entries(statMap)) {
      const isPercent = statKey.endsWith('_')
      mainStatDisplay[rarity][statKey] = arr.map((v) =>
        isPercent ? Number((v * 100).toFixed(1)) : Math.round(v)
      )
    }
  }

  const substatRolls = {}
  const substatValidValues = {}
  for (const [rarity, statMap] of Object.entries(allStats.art.sub)) {
    substatRolls[rarity] = {}
    substatValidValues[rarity] = {}
    for (const [statKey, values] of Object.entries(statMap)) {
      const isPercent = statKey.endsWith('_')
      substatRolls[rarity][statKey] = values.map((v) =>
        isPercent ? Number((v * 100).toFixed(2)) : Number(v.toFixed(2))
      )
      const rollTable = allStats.art.subRoll?.[rarity]?.[statKey] ?? {}
      substatValidValues[rarity][statKey] = Object.keys(rollTable)
        .map((k) => Number.parseFloat(k))
        .sort((a, b) => a - b)
    }
  }

  const scannerDict = {
    schemaVersion: 1,
    goVersion: goPkg.version,
    generatedAt: new Date().toISOString(),
    slots,
    statKeys,
    artifactSets,
    characters,
    mainStatDisplay,
    substatRolls,
    substatValidValues,
  }

  const uiGameNames = {
    goVersion: goPkg.version,
    slots,
    statKeys,
    artifactSets,
    characters: uiCharacters,
    weapons,
  }

  const scannerOut = path.join(repoRoot, 'scanner', 'resources', 'gi_dict.json')
  fs.mkdirSync(path.dirname(scannerOut), { recursive: true })
  fs.writeFileSync(scannerOut, JSON.stringify(scannerDict, null, 2), 'utf-8')

  const uiOut = path.join(repoRoot, 'packages', 'go-bridge', 'src', 'generated', 'game_names.json')
  fs.mkdirSync(path.dirname(uiOut), { recursive: true })
  fs.writeFileSync(uiOut, JSON.stringify(uiGameNames), 'utf-8')

  console.log(
    `Exported scanner dictionary (GO v${goPkg.version}): ` +
      `${Object.keys(artifactSets).length} artifact sets, ` +
      `${Object.keys(characters).length} characters, ` +
      `${Object.keys(weapons).length} weapons, ` +
      `${Object.keys(statKeys).length} stat keys.`
  )
  console.log(`  -> ${scannerOut}`)
  console.log(`  -> ${uiOut}`)
}

main()
