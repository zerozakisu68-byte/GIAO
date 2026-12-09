import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..', '..', '..')
const goRoot = path.join(repoRoot, 'vendor', 'genshin-optimizer')
const locRoot = path.join(goRoot, 'libs', 'gi', 'localization', 'assets', 'locales')
const dmLocRoot = path.join(goRoot, 'libs', 'gi', 'dm-localization', 'assets', 'locales')

const jsonCache = new Map()
function readLocJson(locale, ns) {
  const cacheKey = `${locale}:${ns}`
  if (jsonCache.has(cacheKey)) return jsonCache.get(cacheKey)
  const resolvedNs = /^char_Traveler(?:Anemo|Geo|Electro|Dendro|Hydro|Pyro|Cryo)_gen$/.test(ns) ? ns.replace('_gen', 'M_gen') : ns
  const dmPath = path.join(dmLocRoot, locale, `${resolvedNs}.json`)
  const locPath = path.join(locRoot, locale, `${ns}.json`)
  let obj = null
  if (fs.existsSync(locPath)) {
    obj = JSON.parse(fs.readFileSync(locPath, 'utf-8'))
  } else if (fs.existsSync(dmPath)) {
    obj = JSON.parse(fs.readFileSync(dmPath, 'utf-8'))
  }
  jsonCache.set(cacheKey, obj)
  return obj
}

function getNested(obj, dottedKey) {
  if (!obj || typeof obj !== 'object') return undefined
  if (Object.prototype.hasOwnProperty.call(obj, dottedKey)) return obj[dottedKey]
  const parts = dottedKey.split('.')
  let cur = obj
  for (const p of parts) {
    if (cur == null || typeof cur !== 'object') return undefined
    cur = cur[p]
  }
  return cur
}

function flattenTextValue(val) {
  if (typeof val === 'string') return val
  if (typeof val === 'number') return String(val)
  if (Array.isArray(val)) return val.map(flattenTextValue).filter(Boolean).join(' ')
  if (val && typeof val === 'object') {
    return Object.values(val).map(flattenTextValue).filter(Boolean).join(' ')
  }
  return ''
}

function cleanI18nText(raw, values) {
  let out = flattenTextValue(raw)
  if (!out) return ''
  if (values && typeof values === 'object') {
    for (const [k, v] of Object.entries(values)) {
      out = out.replaceAll(`{{${k}}}`, String(v))
    }
  }
  out = out
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?[a-zA-Z0-9_-]+(?:\s+[^>]*)?>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return out
}

function resolveRef(locale, ref) {
  if (!ref || !ref.ns || !ref.key) return ''
  const data = readLocJson(locale, ref.ns)
  const raw = getNested(data, ref.key)
  if (raw !== undefined) {
    const cleaned = cleanI18nText(raw, ref.values)
    if (cleaned) return cleaned
  }
  if (locale !== 'en') {
    const enData = readLocJson('en', ref.ns)
    const enRaw = getNested(enData, ref.key)
    if (enRaw !== undefined) {
      return cleanI18nText(enRaw, ref.values)
    }
  }
  return ''
}

function parseTsFile(filePath) {
  const code = fs.readFileSync(filePath, 'utf-8')
  return ts.createSourceFile(filePath, code, ts.ScriptTarget.Latest, true)
}

function getPropName(nameNode) {
  if (!nameNode) return undefined
  if (ts.isIdentifier(nameNode) || ts.isStringLiteral(nameNode) || ts.isNumericLiteral(nameNode)) {
    return nameNode.text
  }
  return undefined
}

function evalNumExpr(expr, env) {
  if (!expr) return undefined
  if (ts.isNumericLiteral(expr)) return Number(expr.text)
  if (ts.isIdentifier(expr) && env[expr.text] !== undefined) return env[expr.text]
  if (ts.isParenthesizedExpression(expr)) return evalNumExpr(expr.expression, env)
  if (ts.isBinaryExpression(expr)) {
    const l = evalNumExpr(expr.left, env)
    const r = evalNumExpr(expr.right, env)
    if (typeof l === 'number' && typeof r === 'number') {
      if (expr.operatorToken.kind === ts.SyntaxKind.PlusToken) return l + r
      if (expr.operatorToken.kind === ts.SyntaxKind.MinusToken) return l - r
      if (expr.operatorToken.kind === ts.SyntaxKind.AsteriskToken) return l * r
    }
  }
  if (ts.isPrefixUnaryExpression(expr) && expr.operator === ts.SyntaxKind.MinusToken) {
    const v = evalNumExpr(expr.operand, env)
    return typeof v === 'number' ? -v : undefined
  }
  return undefined
}

function evalStrExpr(expr, env, charKey, locale, helperFns) {
  if (!expr) return ''
  while (
    ts.isAsExpression(expr) ||
    ts.isSatisfiesExpression(expr) ||
    ts.isParenthesizedExpression(expr) ||
    ts.isTypeAssertionExpression(expr)
  ) {
    expr = expr.expression
  }
  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
    return expr.text
  }
  if (ts.isTemplateExpression(expr)) {
    let out = expr.head.text
    for (const span of expr.templateSpans) {
      const val = evalAnyExpr(span.expression, env, charKey, locale, helperFns)
      out += val !== undefined ? String(val) : ''
      out += span.literal.text
    }
    return out
  }
  if (ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const l = evalAnyExpr(expr.left, env, charKey, locale, helperFns)
    const r = evalAnyExpr(expr.right, env, charKey, locale, helperFns)
    if (l !== undefined && r !== undefined) return `${l}${r}`
  }
  if (ts.isConditionalExpression(expr)) {
    // Evaluate simple numeric/boolean condition if possible
    const c = expr.condition
    let condVal
    if (ts.isBinaryExpression(c)) {
      const l = evalNumExpr(c.left, env)
      const r = evalNumExpr(c.right, env)
      if (typeof l === 'number' && typeof r === 'number') {
        switch (c.operatorToken.kind) {
          case ts.SyntaxKind.EqualsEqualsEqualsToken:
          case ts.SyntaxKind.EqualsEqualsToken:
            condVal = l === r
            break
          case ts.SyntaxKind.GreaterThanToken:
            condVal = l > r
            break
          case ts.SyntaxKind.GreaterThanEqualsToken:
            condVal = l >= r
            break
          case ts.SyntaxKind.LessThanToken:
            condVal = l < r
            break
          case ts.SyntaxKind.LessThanEqualsToken:
            condVal = l <= r
            break
        }
      }
    }
    if (condVal === true) return evalStrExpr(expr.whenTrue, env, charKey, locale, helperFns)
    if (condVal === false) return evalStrExpr(expr.whenFalse, env, charKey, locale, helperFns)
  }
  if (ts.isCallExpression(expr)) {
    const fnName = ts.isIdentifier(expr.expression)
      ? expr.expression.text
      : ts.isPropertyAccessExpression(expr.expression)
        ? expr.expression.name.text
        : ''
    const arg0 = expr.arguments[0] ? evalStrExpr(expr.arguments[0], env, charKey, locale, helperFns) : ''
    if (fnName === 'st') return resolveRef(locale, { ns: 'sheet', key: arg0 })
    if (fnName === 'stg') return resolveRef(locale, { ns: 'sheet_gen', key: arg0 })
    if (fnName === 'ch') return resolveRef(locale, { ns: `char_${charKey}`, key: arg0 })
    if (fnName === 'chg') return resolveRef(locale, { ns: `char_${charKey}_gen`, key: arg0 })
    if (helperFns[fnName] && expr.arguments.length >= 1) {
      const numArg = evalNumExpr(expr.arguments[0], env)
      if (typeof numArg === 'number') {
        const res = helperFns[fnName](numArg)
        if (res !== undefined) return String(res)
      }
    }
  }
  return ''
}

function evalAnyExpr(expr, env, charKey, locale, helperFns) {
  const n = evalNumExpr(expr, env)
  if (typeof n === 'number') return n
  if (ts.isCallExpression(expr)) {
    const fnName = ts.isIdentifier(expr.expression) ? expr.expression.text : ''
    if (helperFns[fnName] && expr.arguments.length >= 1) {
      const numArg = evalNumExpr(expr.arguments[0], env)
      if (typeof numArg === 'number') {
        const res = helperFns[fnName](numArg)
        if (res !== undefined) return res
      }
    }
  }
  return evalStrExpr(expr, env, charKey, locale, helperFns)
}

function extractFormulaNameFromTagExpr(expr) {
  if (!expr) return null
  // formula.foo.tag -> 'foo'
  if (
    ts.isPropertyAccessExpression(expr) &&
    expr.name.text === 'tag' &&
    ts.isPropertyAccessExpression(expr.expression) &&
    ts.isIdentifier(expr.expression.expression) &&
    expr.expression.expression.text === 'formula'
  ) {
    return expr.expression.name.text
  }
  return null
}

function extractTopLevelFormulaKeys(metaPath) {
  const sf = parseTsFile(metaPath)
  const charFormulas = {}
  function visit(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && ['formulas', 'formulaCatalog'].includes(node.name.text)) {
      let initializer = node.initializer
      while (initializer && (ts.isAsExpression(initializer) || ts.isSatisfiesExpression(initializer) || ts.isParenthesizedExpression(initializer))) initializer = initializer.expression
      if (initializer && ts.isObjectLiteralExpression(initializer)) {
        for (const prop of initializer.properties) {
          if (ts.isPropertyAssignment(prop)) {
            const sheetKey = getPropName(prop.name)
            if (!sheetKey || sheetKey === 'stat' || !ts.isObjectLiteralExpression(prop.initializer)) continue
            const names = []
            for (const fProp of prop.initializer.properties) {
              if (ts.isPropertyAssignment(fProp)) {
                const fn = getPropName(fProp.name)
                if (fn) names.push(fn)
              }
            }
            charFormulas[sheetKey] = names
          }
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return charFormulas
}

function extractSimpleHelpers(sf) {
  const helpers = {}
  for (const stmt of sf.statements) {
    if (!ts.isFunctionDeclaration(stmt) || !stmt.name || stmt.parameters.length !== 1 || !stmt.body) continue
    const paramName = stmt.parameters[0].name.text
    helpers[stmt.name.text] = (val) => {
      for (const s of stmt.body.statements) {
        if (ts.isReturnStatement(s) && s.expression) {
          const num = evalNumExpr(s.expression, { [paramName]: val })
          if (typeof num === 'number') return num
          if (ts.isStringLiteral(s.expression)) return s.expression.text
        } else if (ts.isIfStatement(s) && ts.isReturnStatement(s.thenStatement) && s.thenStatement.expression) {
          const cond = s.expression
          if (ts.isBinaryExpression(cond)) {
            const l = evalNumExpr(cond.left, { [paramName]: val })
            const r = evalNumExpr(cond.right, { [paramName]: val })
            if (typeof l === 'number' && typeof r === 'number') {
              let ok = false
              if (cond.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken) ok = l === r
              else if (cond.operatorToken.kind === ts.SyntaxKind.GreaterThanToken) ok = l > r
              else if (cond.operatorToken.kind === ts.SyntaxKind.LessThanToken) ok = l < r
              if (ok) {
                const ret = s.thenStatement.expression
                const num = evalNumExpr(ret, { [paramName]: val })
                if (typeof num === 'number') return num
                if (ts.isStringLiteral(ret)) return ret.text
              }
            }
          }
        }
      }
      return undefined
    }
  }
  return helpers
}

function parseFormulaUiSheet(charKey, filePath) {
  const sf = parseTsFile(filePath)
  const helperFns = extractSimpleHelpers(sf)
  const titleExprByFormula = new Map() // formulaName -> { titleExpr, env }

  function recordTitle(formulaName, titleExpr, env) {
    if (!formulaName || !titleExpr) return
    if (!titleExprByFormula.has(formulaName)) {
      titleExprByFormula.set(formulaName, { titleExpr, env })
    }
  }

  function visit(node) {
    // Pattern A: [formula.normal_0, formula.normal_1, ...].map(({ tag }, i) => ({ title: ..., fieldRef: tag }))
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === 'map' &&
      ts.isArrayLiteralExpression(node.expression.expression)
    ) {
      const items = node.expression.expression.elements
      const formulaNames = items.map((el) => {
        if (
          ts.isPropertyAccessExpression(el) &&
          ts.isIdentifier(el.expression) &&
          el.expression.text === 'formula'
        ) {
          return el.name.text
        }
        return null
      })
      const cb = node.arguments[0]
      if (cb && (ts.isArrowFunction(cb) || ts.isFunctionExpression(cb)) && formulaNames.some(Boolean)) {
        const indexParam = cb.parameters[1]?.name
        const indexName = indexParam && ts.isIdentifier(indexParam) ? indexParam.text : 'i'
        let objLit = cb.body
        while (ts.isParenthesizedExpression(objLit)) objLit = objLit.expression
        if (ts.isObjectLiteralExpression(objLit)) {
          let titleExpr = null
          let usesTagRef = false
          for (const prop of objLit.properties) {
            if (ts.isPropertyAssignment(prop)) {
              const pn = getPropName(prop.name)
              if (pn === 'title') titleExpr = prop.initializer
              if (pn === 'fieldRef' && ts.isIdentifier(prop.initializer) && prop.initializer.text === 'tag') {
                usesTagRef = true
              }
            }
          }
          if (titleExpr && usesTagRef) {
            formulaNames.forEach((fname, idx) => {
              if (fname) recordTitle(fname, titleExpr, { [indexName]: idx })
            })
          }
        }
      }
    }

    // Pattern B: { title: ..., fieldRef: formula.foo.tag }
    if (ts.isObjectLiteralExpression(node)) {
      let titleExpr = null
      let formulaName = null
      for (const prop of node.properties) {
        if (ts.isPropertyAssignment(prop)) {
          const pn = getPropName(prop.name)
          if (pn === 'title') titleExpr = prop.initializer
          else if (pn === 'fieldRef') formulaName = extractFormulaNameFromTagExpr(prop.initializer)
        }
      }
      if (formulaName && titleExpr) {
        recordTitle(formulaName, titleExpr, {})
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(sf)

  const out = {}
  for (const [formulaName, { titleExpr, env }] of titleExprByFormula.entries()) {
    const chs = cleanI18nText(evalStrExpr(titleExpr, env, charKey, 'chs', helperFns))
    const en = cleanI18nText(evalStrExpr(titleExpr, env, charKey, 'en', helperFns))
    if (chs || en) {
      out[formulaName] = { chs: chs || en, en: en || chs }
    }
  }
  return out
}

// Resolve renamed Pando formula identifiers through the exact skill-parameter table
// they consume. This avoids guessing skill names from camelCase identifiers.
function parseEngineFormulaLabels(charKey) {
  const file = path.join(goRoot, 'libs', 'gi', 'formula', 'src', 'data', 'char', `${charKey}.ts`)
  if (!fs.existsSync(file)) return {}
  const sf = parseTsFile(file), counters = {}, refs = new Map(), labels = {}
  let dmNode
  function scanVars(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      if (node.initializer && ts.isNumericLiteral(node.initializer)) counters[node.name.text] = Number(node.initializer.text)
      if (node.name.text === 'dm') dmNode = node.initializer
    }
    ts.forEachChild(node, scanVars)
  }
  scanVars(sf)
  while (dmNode && (ts.isAsExpression(dmNode) || ts.isSatisfiesExpression(dmNode))) dmNode = dmNode.expression
  function readParam(node) {
    if (!node) return null
    if (ts.isElementAccessExpression(node) && ts.isPropertyAccessExpression(node.expression) &&
        ts.isIdentifier(node.expression.expression) && node.expression.expression.text === 'skillParam_gen') {
      const section = node.expression.name.text, arg = node.argumentExpression
      let idx
      if (arg && ts.isPostfixUnaryExpression(arg) && ts.isIdentifier(arg.operand)) {
        idx = counters[arg.operand.text] ?? 0
        counters[arg.operand.text] = idx + 1
      } else idx = evalNumExpr(arg, counters)
      return typeof idx === 'number' ? `${section}.skillParams.${idx}` : null
    }
    let result = null
    ts.forEachChild(node, child => { const value = readParam(child); if (!result && value) result = value })
    return result
  }
  function scanDm(node, prefix) {
    if (ts.isObjectLiteralExpression(node)) {
      for (const prop of node.properties) if (ts.isPropertyAssignment(prop)) scanDm(prop.initializer, `${prefix}.${getPropName(prop.name)}`)
    } else if (ts.isArrayLiteralExpression(node)) node.elements.forEach((el, i) => scanDm(el, `${prefix}.${i}`))
    else { const ref = readParam(node); if (ref) refs.set(prefix, ref) }
  }
  if (dmNode) scanDm(dmNode, 'dm')
  function visitCall(node) {
    if (ts.isCallExpression(node) && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
      const fname = node.arguments[0].text
      let ref
      function scanRef(n) {
        if (!ref && ts.isPropertyAccessExpression(n)) ref = refs.get(n.getText(sf))
        if (!ref) ts.forEachChild(n, scanRef)
      }
      for (const arg of node.arguments.slice(1)) { scanRef(arg); if (ref) break }
      if (ref) {
        const chs = cleanI18nText(getNested(readLocJson('chs', `char_${charKey}_gen`), ref))
        const en = cleanI18nText(getNested(readLocJson('en', `char_${charKey}_gen`), ref))
        if (chs && /[\u4e00-\u9fff]/.test(chs)) labels[fname] = { chs, en: en || chs }
      }
    }
    ts.forEachChild(node, visitCall)
  }
  visitCall(sf)
  return labels
}

const ELE_LABELS = {
  pyro: { chs: '火元素', en: 'Pyro' },
  hydro: { chs: '水元素', en: 'Hydro' },
  electro: { chs: '雷元素', en: 'Electro' },
  cryo: { chs: '冰元素', en: 'Cryo' },
  anemo: { chs: '风元素', en: 'Anemo' },
  geo: { chs: '岩元素', en: 'Geo' },
  dendro: { chs: '草元素', en: 'Dendro' },
}

function fallbackFormulaName(charKey, formulaName) {
  const genChs = readLocJson('chs', `char_${charKey}_gen`)
  const genEn = readLocJson('en', `char_${charKey}_gen`)

  const elementalVariant = /^(.*)_(pyro|hydro|electro|cryo|anemo|geo|dendro)$/.exec(formulaName)
  if (elementalVariant) {
    const base = fallbackFormulaName(charKey, elementalVariant[1])
    if (base) {
      const ele = ELE_LABELS[elementalVariant[2]]
      return { chs: `${ele.chs}附魔 · ${base.chs}`, en: `${ele.en} Infusion · ${base.en}` }
    }
  }
  const normMatch = /^normal_(\d+)$/.exec(formulaName)
  if (normMatch) {
    const idx = Number(normMatch[1])
    const chs = cleanI18nText(getNested(genChs, `auto.skillParams.${idx}`)) || `普通攻击 · 第${idx + 1}段伤害`
    const en = cleanI18nText(getNested(genEn, `auto.skillParams.${idx}`)) || `Normal Hit ${idx + 1} DMG`
    return { chs, en }
  }
  if (formulaName === 'charged' || formulaName === 'charged_dmg') {
    return {
      chs: cleanI18nText(getNested(readLocJson('chs', 'sheet_gen'), 'charged.dmg')) || '重击伤害',
      en: cleanI18nText(getNested(readLocJson('en', 'sheet_gen'), 'charged.dmg')) || 'Charged Attack DMG',
    }
  }
  if (formulaName === 'plunging_dmg') {
    return {
      chs: cleanI18nText(getNested(readLocJson('chs', 'sheet_gen'), 'plunging.dmg')) || '下坠期间伤害',
      en: cleanI18nText(getNested(readLocJson('en', 'sheet_gen'), 'plunging.dmg')) || 'Plunge DMG',
    }
  }
  if (formulaName === 'plunging_low') {
    return {
      chs: cleanI18nText(getNested(readLocJson('chs', 'sheet_gen'), 'plunging.low')) || '低空坠地冲击伤害',
      en: cleanI18nText(getNested(readLocJson('en', 'sheet_gen'), 'plunging.low')) || 'Low Plunge DMG',
    }
  }
  if (formulaName === 'plunging_high') {
    return {
      chs: cleanI18nText(getNested(readLocJson('chs', 'sheet_gen'), 'plunging.high')) || '高空坠地冲击伤害',
      en: cleanI18nText(getNested(readLocJson('en', 'sheet_gen'), 'plunging.high')) || 'High Plunge DMG',
    }
  }
  if (formulaName === 'skill') {
    return {
      chs: cleanI18nText(getNested(genChs, 'skill.skillParams.0')) || '元素战技 · 技能伤害',
      en: cleanI18nText(getNested(genEn, 'skill.skillParams.0')) || 'Skill DMG',
    }
  }
  if (formulaName === 'burst') {
    return {
      chs: cleanI18nText(getNested(genChs, 'burst.skillParams.0')) || '元素爆发 · 技能伤害',
      en: cleanI18nText(getNested(genEn, 'burst.skillParams.0')) || 'Burst DMG',
    }
  }
  if (formulaName === 'burst_dot') {
    return {
      chs: cleanI18nText(getNested(genChs, 'burst.skillParams.1')) || '元素爆发 · 持续伤害',
      en: cleanI18nText(getNested(genEn, 'burst.skillParams.1')) || 'Burst DoT',
    }
  }
  const burstEle = /^burst_(pyro|hydro|electro|cryo)$/.exec(formulaName)
  if (burstEle) {
    const e = ELE_LABELS[burstEle[1]]
    return {
      chs: `附加${e.chs}伤害`,
      en: `Additional ${e.en} DMG`,
    }
  }
  const cMatch = /^c([1-6])(?:$|_)/.exec(formulaName)
  if (cMatch) {
    const n = cMatch[1]
    const cn = cleanI18nText(getNested(genChs, `constellation${n}.name`))
    const en = cleanI18nText(getNested(genEn, `constellation${n}.name`))
    if (cn || en) {
      return {
        chs: cn ? `命之座 第${n}层 · ${cn}` : `Constellation ${n}`,
        en: en ? `C${n} · ${en}` : `Constellation ${n}`,
      }
    }
  }
  if (formulaName === 'a1' || formulaName.startsWith('a1_')) {
    const cn = cleanI18nText(getNested(genChs, 'passive1.name'))
    const en = cleanI18nText(getNested(genEn, 'passive1.name'))
    if (cn || en) return { chs: cn || en, en: en || cn }
  }
  if (formulaName === 'a4' || formulaName.startsWith('a4_')) {
    const cn = cleanI18nText(getNested(genChs, 'passive2.name'))
    const en = cleanI18nText(getNested(genEn, 'passive2.name'))
    if (cn || en) return { chs: cn || en, en: en || cn }
  }
  return null
}

const CHS_SUPPLEMENT_FORMULA_NAME = {
  'Arlecchino:bloodfireDmg': '厄月血火伤害',
  'Diona:c2_pressShield': '点按护盾伤害吸收量',
  'Diona:c2_pressCryoShield': '点按护盾冰元素伤害吸收量',
  'Durin:a4Stack_burstPeriodic_mult_': '元素爆发持续伤害倍率提升',
  'Kirara:skill_maxDendroShield': '护盾最大草元素伤害吸收量',
  'Kirara:c4': '猫草小豆蔻伤害',
  'Klee:a1_charged': '爆裂火花重击伤害',
  'Mitya:skillDetonationMult_': '稳态炉心引爆伤害倍率',
  'Mitya:a0_stellarconduct_baseDmg_': '星超导基础伤害提升',
  'Mualani:skill_stack1Dmg': '1 层浪势撕咬伤害',
  'Mualani:skill_stack2Dmg': '2 层浪势撕咬伤害',
  'Mualani:skill_surgingDmg': '鲨鲨撕咬·巨浪伤害',
  'Mualani:c1': '首次巨浪鲨鲨撕咬伤害',
  'Neuvillette:c6': '洪流伤害',
  'Odette:skill_codaStellarconductDmg': '破晓终章 · 星超导伤害',
  'Odette:skill_codaStellarswirlDmg': '破晓终章 · 星扩散伤害',
  'Odette:skill_plumeStellarconductDmg': '「羽」舞步 · 星超导伤害',
  'Odette:skill_plumeStellarswirlDmg': '「羽」舞步 · 星扩散伤害',
  'Odette:skill_wingStellarconductDmg': '「翼」舞步 · 星超导伤害',
  'Odette:skill_wingStellarswirlDmg': '「翼」舞步 · 星扩散伤害',
  'SangonomiyaKokomi:c4_energy': '每次命中恢复元素能量',
  'Vesna:a1Stacks_spiritMult_': '灵剑伤害倍率',
  'Vesna:constellation6_transposeDmg': '翔风剑·移调伤害',
  'Vesna:constellation6_swordDmg': '翔风剑·移调灵剑伤害',
  'Vesna:constellation6_swordStellarswirlDmg': '翔风剑·移调灵剑星扩散伤害',
  'Vodyanitsa:skillSong_burst_mult_': '元素爆发伤害倍率',
  'Vodyanitsa:c4State_heal_': '遥久之歌治疗倍率',
  'Xilonen:plunging_ns_dmg': '夜魂下坠期间伤害',
  'Xilonen:plunging_ns_low': '夜魂低空坠地冲击伤害',
  'Xilonen:plunging_ns_high': '夜魂高空坠地冲击伤害',
  'YaeMiko:a1': '落雷伤害',
  'YaeMiko:a1_stellar': '落雷·星超导伤害',
  'YaeMiko:lock_stellar': '额外星超导伤害',
}

// Names generated by helper functions have no direct static DM-table reference.
// Keep these semantic labels in the exporter so regeneration cannot lose them.
function supplementalFormulaName(charKey, name) {
  const exact = {
    Lisa: { skill_stack0:'无引雷点按伤害', skill_stack1:'一层引雷伤害', skill_stack2:'二层引雷伤害', skill_stack3:'三层引雷伤害' },
    Beidou:{skill_hold1:'一层反击伤害',skill_hold2:'二层反击伤害'},
    Qiqi:{burst_stellar:'仙法·救苦度厄 · 星烁伤害'},
    Diona:{pressShield:'点按护盾吸收量',pressCryoShield:'点按护盾冰元素吸收量',holdShield:'长按护盾吸收量',holdCryoShield:'长按护盾冰元素吸收量'},
    Xinyan:{normShield1:'一级护盾吸收量',normShield2:'二级护盾吸收量',normShield3:'三级护盾吸收量',pyroShield1:'一级护盾火元素吸收量',pyroShield2:'二级护盾火元素吸收量',pyroShield3:'三级护盾火元素吸收量',lvl3Dmg:'三级护盾持续伤害'},
    Eula:{burst_lightfall:'光降之剑伤害'}, Sayu:{darumaHeal:'不倒貉貉治疗量'},
    Kirara:{skill_strike:'猫爪飞踢伤害'},
    Nilou:{charged_1:'重击第一段伤害',charged_2:'重击第二段伤害',skill_skill:'七域舞步技能伤害',skill_dance1:'剑舞第一段伤害',skill_dance2:'剑舞第二段伤害',skill_whirl1:'旋舞第一段伤害',skill_whirl2:'旋舞第二段伤害',skill_wheel:'水轮伤害',skill_moon:'水月伤害',burst_skill:'浮莲舞步技能伤害',burst_aeon:'永世流沔伤害'},
    Candace:{skill_basic:'战技点按伤害',skill_charged:'战技蓄力伤害',burst_skill:'圣仪·灰鸰衒潮技能伤害',burst_wave:'水波冲击伤害'},
    Nahida:{skill_press:'所闻遍计点按伤害',skill_hold:'所闻遍计长按伤害'},
    Layla:{skillShield:'安眠帷幕护盾吸收量',skillCryoShield:'安眠帷幕冰元素吸收量'},
    Kaveh:{a1Heal:'营构者的责任治疗量'},Freminet:{level4Dmg:'四阶高压粉碎伤害'},
    Wriothesley:{charged_rebuke:'凌跃拳伤害'},Xianyun:{skill_leap3:'三段步天梯伤害'},
    YumemizukiMizuki:{skill_contSsDmg:'梦浮持续星扩散伤害'},Iansan:{passive2_heal:'固有天赋持续治疗量'},
    Varka:{charged_1:'重击第一段伤害',charged_2:'重击第二段伤害'},
    Lohen:{skill_plunging_dmg:'战技下落攻击期间伤害',skill_plunging_low:'战技低空坠地伤害',skill_plunging_high:'战技高空坠地伤害'},
    TravelerAnemo:{a2_heal:'复苏之风治疗量'},TravelerElectro:{lockedPassive_lightning:'特殊天赋落雷伤害'},TravelerDendro:{lockedPassive_vinecore:'特殊天赋藤核伤害'},TravelerHydro:{lockedPassive_heal:'特殊天赋治疗量'},
    Somnia:{burst_initial:'元素爆发初始伤害',burst_multDot:'元素爆发持续伤害倍率',burst_sunder:'元素爆发碎裂伤害',burst_addDot:'元素爆发追加持续伤害',burst_supernova:'超新星伤害',burst_subDot:'元素爆发次级持续伤害'},
  }
  let chs = exact[charKey]?.[name] ?? CHS_SUPPLEMENT_FORMULA_NAME[`${charKey}:${name}`]
  const eleMatch = /^(.*)_(hydro|pyro|cryo|electro)$/.exec(name)
  if (!chs && eleMatch) {
    const base = eleMatch[1], ele = ELE_LABELS[eleMatch[2]].chs
    const labels = { burst_iris:'聚风真眼',burst_shot:'惊奇猫猫盒彩练术弹',skill_shiningShellDmg:'焕光追影弹',burst_radiantDmg:'溢光索魂弹',skill_clang:'战技协同',skill_initial_ele:'战技初始转化',skill_max_ele:'战技最大转化',skill_storm_ele:'战技风暴转化',skill_storm_ele_max:'战技风暴最大转化',burst_absorb:'元素爆发转化',lockedPassive:'特殊天赋' }
    if (labels[base]) chs = `${labels[base]} · ${ele}元素伤害`
    if (charKey === 'Varka') {
      const b = supplementalFormulaName(charKey, base)
      if (b) chs = `${b.chs} · ${ele}元素`
    }
  }
  const patterns = [
    [/^normal_(\d+)$/,m=>`普通攻击第${+m[1]+1}段伤害`],
    [/^companionDmg([1-4])$/, m=>`狼魂第${m[1]}段伤害`],
    [/^normal_(\d+)_rush$/,m=>`冰驰普攻第${+m[1]+1}段伤害`],
    [/^skill_dmg([0-2])$/,m=>`瞬水剑第${+m[1]+1}段伤害`],
    [/^burst_normal_(\d+)$/,m=>`爆发状态普攻第${+m[1]+1}段伤害`],
    [/^dusk_(\d+)$/,m=>`瞑弦矢第${+m[1]+1}段伤害`],
    [/^skill_normal_(\d+)$/,m=>`战技状态普攻第${+m[1]+1}段伤害`],
    [/^normal_fp(\d+)$/,m=>`炽热激情普攻第${+m[1]+1}段伤害`],
    [/^skill_na(\d)(\d)?$/,m=>`战技状态普攻第${m[1]}段${m[2]?`第${m[2]}击`:''}伤害`],
    [/^skill_fourWind1$/,()=> '四风连斩伤害'],[/^skill_azure1$/,()=> '苍风斩伤害'],[/^burst_dmg1$/,()=> '元素爆发第一段伤害'],
    [/^skill_(\d+)$/,m=>`战技第${+m[1]+1}段伤害`],
  ]
  if (!chs) for (const [re, label] of patterns) { const m = re.exec(name); if (m) {chs=label(m);break} }
  return chs ? {chs, en: name.replace(/_/g,' ')} : null
}

function main() {
  const metaPath = path.join(goRoot, 'libs', 'gi', 'formula', 'src', 'formulaCatalog.ts')
  const metaFormulas = extractTopLevelFormulaKeys(metaPath)

  const sheetsDir = path.join(goRoot, 'libs', 'gi', 'formula-ui', 'src', 'char', 'sheets')
  const sheetFiles = fs.readdirSync(sheetsDir).filter((f) => f.endsWith('.tsx') && f !== 'index.ts')

  const result = {}
  let totalMapped = 0
  let totalFromSheet = 0

  for (const file of sheetFiles) {
    const charKey = file.replace(/\.tsx$/, '')
    const parsed = parseFormulaUiSheet(charKey, path.join(sheetsDir, file))
    const engineLabels = parseEngineFormulaLabels(charKey)
    const allNames = metaFormulas[charKey] ?? Object.keys(parsed)
    const charOut = {}

    for (const fname of allNames) {
      if (parsed[fname]) {
        charOut[fname] = parsed[fname]
        totalFromSheet++
        totalMapped++
      } else {
        const elementMatch = /^(.*)_(pyro|hydro|electro|cryo|anemo|geo|dendro)$/.exec(fname)
        const elementBase = elementMatch && engineLabels[elementMatch[1]]
        const fb = engineLabels[fname] ?? (elementBase ? { chs: `${ELE_LABELS[elementMatch[2]].chs}附魔 · ${elementBase.chs}`, en: `${ELE_LABELS[elementMatch[2]].en} · ${elementBase.en}` } : fallbackFormulaName(charKey, fname)) ?? supplementalFormulaName(charKey, fname)
        if (fb) {
          charOut[fname] = fb
          totalMapped++
        }
      }
    }

    // Also include any sheet keys not in metaFormulas (if any)
    for (const [fname, entry] of Object.entries(parsed)) {
      if (!charOut[fname]) {
        charOut[fname] = entry
        totalFromSheet++
        totalMapped++
      }
    }

    if (Object.keys(charOut).length > 0) {
      for (const [fname, entry] of Object.entries(charOut)) {
        const sup = CHS_SUPPLEMENT_FORMULA_NAME[`${charKey}:${fname}`]
        const missingLabel = !/[\u4e00-\u9fff]/.test(entry.chs ?? '')
        if (sup || missingLabel) {
          charOut[fname] = { ...entry, chs: sup ?? supplementalFormulaName(charKey, fname)?.chs ?? entry.chs }
        }
      }
      // Localization skillParams indices can differ from raw formula parameter indices.
      // A damage formula must not inherit cost/healing labels from that table.
      for (const [fname, entry] of Object.entries(charOut)) {
        if (!/体力消耗|持续时间|治疗量/.test(entry.chs)) continue
        let chs, en
        const segment=/^charged_([12])(?:_|$)/.exec(fname)
        if(segment){chs=`重击第${segment[1]}段伤害`;en=`Charged Attack Hit ${segment[1]} DMG`}
        else if(fname==='charged_judgment'){chs='重击·衡平推裁伤害';en='Charged Attack: Equitable Judgment DMG'}
        else if(/^charged_final(?:_|$)/.test(fname)){chs='重击终结伤害';en='Charged Attack Final DMG'}
        else if(/^lockedPassive_(?:dmg2|stellarconductDmg2|stellarswirlDmg2)$/.test(fname)){chs=fname.includes('stellarconduct')?'特殊天赋第二段星超导伤害':fname.includes('stellarswirl')?'特殊天赋第二段星扩散伤害':'特殊天赋第二段伤害';en='Special Passive Second Hit DMG'}
        else if(fname==='skill_charged'){chs='战技状态重击伤害';en='Skill-state Charged Attack DMG'}
        else if(fname==='burstDmg'){chs='元素爆发伤害';en='Elemental Burst DMG'}
        else if(fname==='darumaDmg'){chs='不倒貉貉伤害';en='Muji-Muji Daruma DMG'}
        if(chs){const ele=/_(pyro|electro|anemo)$/.exec(fname);charOut[fname]={chs:ele?`${ELE_LABELS[ele[1]].chs}附魔 · ${chs}`:chs,en:ele?`${ELE_LABELS[ele[1]].en} · ${en}`:en}}
      }
      result[charKey] = charOut
    }
  }

  // Fix TravelerHydro skill_surge/skill_dewdrop index mismatch (skillParam[0]=dewdrop, skillParam[1]=surge; DM skillParams[0]=surge, [1]=dewdrop)
  if (result.TravelerHydro) {
    result.TravelerHydro.skill_surge = { chs: '喷发激流伤害', en: 'Torrent Surge DMG' }
    result.TravelerHydro.skill_dewdrop = { chs: '露滴伤害', en: 'Dewdrop DMG' }
    result.TravelerHydro.lockedPassive_dmg1 = { chs: '重击·水狱 第一段伤害', en: 'Charged Attack: Tidebound Hit 1 DMG' }
    result.TravelerHydro.lockedPassive_dmg2 = { chs: '重击·水狱 第二段伤害', en: 'Charged Attack: Tidebound Hit 2 DMG' }
    result.TravelerHydro.lockedPassive_heal = { chs: '重击·水狱 治疗量', en: 'Charged Attack: Tidebound Healing' }
  }

  const outPath = path.join(repoRoot, 'packages', 'go-bridge', 'src', 'generated', 'formula_names.json')
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  fs.writeFileSync(outPath, JSON.stringify(result), 'utf-8')
  console.log(
    `Exported localized formula names: ${Object.keys(result).length} characters, ${totalMapped} formulas (${totalFromSheet} direct from formula-ui sheets).`
  )
  console.log(`  -> ${outPath}`)
}

main()
