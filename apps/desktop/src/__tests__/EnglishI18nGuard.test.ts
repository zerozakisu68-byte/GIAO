import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { describe, expect, test } from 'vitest'

const CJK_RE = /[\u4e00-\u9fff]/
const DESKTOP_SRC = path.resolve(__dirname, '..')
const GO_BRIDGE_ENGINE = path.resolve(__dirname, '../../../../packages/go-bridge/src/engine')

/** Explicitly documented intentional bilingual or raw sidecar/engine protocol literals. */
const ALLOWLIST: Record<string, Set<string>> = {
  'layouts/AppShell.tsx': new Set(['切换语言 / Switch Language']),
  'components/scanner/CaptureImportPanel.tsx': new Set([
    '正在获取角色与背包数据',
    '采集已就绪',
  ]),
  'pages/OptimizerPage.tsx': new Set(['计算已被新设置替代', '实时计算已关闭']),
  'utils/formulaExplain.ts': new Set(['当前面板']),
}

function walkTsFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '__tests__' || entry.name === 'i18n' || entry.name === 'node_modules') continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walkTsFiles(full, out)
    else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) out.push(full)
  }
  return out
}

function collectChsBooleanNames(sf: ts.SourceFile): Set<string> {
  const names = new Set<string>(['chs', 'isChs', 'cn', 'isCn'])
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const init = node.initializer.getText(sf).replace(/\s+/g, '')
      if (
        /^(?:locale|loc|props\.locale|get\(\)\.locale)===['"]chs['"]$/.test(init) ||
        /^(?:locale|loc|props\.locale|get\(\)\.locale)!==['"]en['"]$/.test(init)
      ) {
        names.add(node.name.text)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return names
}

function isChsConditionText(condText: string, chsNames: Set<string>): boolean {
  const compact = condText.replace(/\s+/g, '')
  if (/(?:locale|loc|props\.locale|get\(\)\.locale)===['"]chs['"]/.test(compact)) return true
  if (/(?:locale|loc|props\.locale|get\(\)\.locale)!==['"]en['"]/.test(compact)) return true
  for (const name of chsNames) {
    if (new RegExp(`(^|[^A-Za-z0-9_$.!])${name}([^A-Za-z0-9_$]|$)`).test(compact)) return true
  }
  return false
}

function isEnConditionText(condText: string, chsNames: Set<string>): boolean {
  const compact = condText.replace(/\s+/g, '')
  if (/(?:locale|loc|props\.locale|get\(\)\.locale)===['"]en['"]/.test(compact)) return true
  if (/(?:locale|loc|props\.locale|get\(\)\.locale)!==['"]chs['"]/.test(compact)) return true
  for (const name of chsNames) {
    if (new RegExp(`!${name}([^A-Za-z0-9_$]|$)`).test(compact)) return true
  }
  return false
}

function hasSiblingEnProperty(obj: ts.ObjectLiteralExpression): boolean {
  return obj.properties.some((prop) => {
    if (!ts.isPropertyAssignment(prop)) return false
    const key = ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name) ? prop.name.text : ''
    return key === 'en' || /^en[A-Z]/.test(key) || /En$/.test(key)
  })
}

function isInsideBilingualTuple(node: ts.Node): boolean {
  // Matches bilingual tuples like ['火伤', 'Pyro'] or ['one', '换1人', 'Replace 1']
  let cur: ts.Node | undefined = node.parent
  while (cur) {
    if (ts.isArrayLiteralExpression(cur) && cur.elements.length >= 2) {
      const idx = cur.elements.findIndex((el) => el === node)
      if (idx >= 0) {
        const hasAsciiSibling = cur.elements.some(
          (el, i) => i !== idx && ts.isStringLiteral(el) && !CJK_RE.test(el.text)
        )
        if (hasAsciiSibling) return true
      }
    }
    cur = cur.parent
  }
  return false
}

function collectBilingualSelectorHelperNames(sf: ts.SourceFile, chsNames: Set<string>): Set<string> {
  // Matches helpers like `const label = (a: string, b: string) => chs ? a : b`
  const helpers = new Set<string>()
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && ts.isArrowFunction(node.initializer)) {
      const fn = node.initializer
      if (fn.parameters.length === 2 && ts.isConditionalExpression(fn.body)) {
        const p0 = ts.isIdentifier(fn.parameters[0]!.name) ? fn.parameters[0]!.name.text : ''
        const p1 = ts.isIdentifier(fn.parameters[1]!.name) ? fn.parameters[1]!.name.text : ''
        if (
          p0 &&
          p1 &&
          isChsConditionText(fn.body.condition.getText(sf), chsNames) &&
          fn.body.whenTrue.getText(sf) === p0 &&
          fn.body.whenFalse.getText(sf) === p1
        ) {
          helpers.add(node.name.text)
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return helpers
}

function isFirstArgOfBilingualHelper(node: ts.Node, helpers: Set<string>): boolean {
  if (helpers.size === 0) return false
  let cur: ts.Node | undefined = node
  while (cur && cur.parent) {
    const parent: ts.Node = cur.parent
    if (
      ts.isCallExpression(parent) &&
      ts.isIdentifier(parent.expression) &&
      helpers.has(parent.expression.text) &&
      parent.arguments.length === 2 &&
      parent.arguments[0] === cur
    ) {
      return true
    }
    cur = parent
  }
  return false
}

function collectChsOnlyVariableDecls(sf: ts.SourceFile, chsNames: Set<string>): Set<ts.VariableDeclaration> {
  const decls = new Set<ts.VariableDeclaration>()
  const candidates: Array<{ decl: ts.VariableDeclaration; name: string; scope: ts.Node }> = []

  const collect = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      if (CJK_RE.test(node.initializer.getText(sf))) {
        let scope: ts.Node = node.parent
        while (scope.parent && !ts.isBlock(scope) && !ts.isSourceFile(scope)) scope = scope.parent
        candidates.push({ decl: node, name: node.name.text, scope })
      }
    }
    ts.forEachChild(node, collect)
  }
  collect(sf)

  for (const cand of candidates) {
    let refs = 0
    let allGuarded = true
    const checkRefs = (node: ts.Node) => {
      if (node === cand.decl) return
      if (ts.isIdentifier(node) && node.text === cand.name) {
        // Ignore property access `.name` or property assignment key `{ name: ... }`
        const parent = node.parent
        if (ts.isPropertyAccessExpression(parent) && parent.name === node) return
        if (ts.isPropertyAssignment(parent) && parent.name === node) return
        refs++
        if (!isNodeDirectlyChsGuarded(node, sf, chsNames)) {
          // Also allow indirect var like `const fallback = generic[...]` if that var is only used under chs guard
          const pDecl = parent && ts.isVariableDeclaration(parent) ? parent : findEnclosingVarDecl(node)
          if (pDecl && ts.isIdentifier(pDecl.name) && pDecl.name.text !== cand.name) {
            if (!isIdentifierOnlyUsedInChs(pDecl.name.text, cand.scope, pDecl, sf, chsNames)) {
              allGuarded = false
            }
          } else {
            allGuarded = false
          }
        }
      }
      ts.forEachChild(node, checkRefs)
    }
    checkRefs(cand.scope)
    if (refs > 0 && allGuarded) decls.add(cand.decl)
  }
  return decls
}

function findEnclosingVarDecl(node: ts.Node): ts.VariableDeclaration | null {
  let cur: ts.Node | undefined = node.parent
  while (cur) {
    if (ts.isVariableDeclaration(cur)) return cur
    if (ts.isStatement(cur)) return null
    cur = cur.parent
  }
  return null
}

function isIdentifierOnlyUsedInChs(
  name: string,
  scope: ts.Node,
  decl: ts.VariableDeclaration,
  sf: ts.SourceFile,
  chsNames: Set<string>
): boolean {
  let refs = 0
  let ok = true
  const visit = (n: ts.Node) => {
    if (n === decl) return
    if (ts.isIdentifier(n) && n.text === name) {
      const parent = n.parent
      if (ts.isPropertyAccessExpression(parent) && parent.name === n) return
      if (ts.isPropertyAssignment(parent) && parent.name === n) return
      refs++
      if (!isNodeDirectlyChsGuarded(n, sf, chsNames)) ok = false
    }
    ts.forEachChild(n, visit)
  }
  visit(scope)
  return refs > 0 && ok
}

function isNodeDirectlyChsGuarded(node: ts.Node, sf: ts.SourceFile, chsNames: Set<string>): boolean {
  let cur: ts.Node | undefined = node
  while (cur && cur.parent) {
    const parent: ts.Node = cur.parent
    if (ts.isPropertyAssignment(parent) && parent.initializer === cur) {
      const key = ts.isIdentifier(parent.name) || ts.isStringLiteral(parent.name) ? parent.name.text : ''
      if (
        (key === 'chs' || /^chs[A-Z]/.test(key) || /Chs$/.test(key)) &&
        ts.isObjectLiteralExpression(parent.parent) &&
        hasSiblingEnProperty(parent.parent)
      ) {
        return true
      }
    }
    if (ts.isConditionalExpression(parent)) {
      const condText = parent.condition.getText(sf)
      if (parent.whenTrue === cur && isChsConditionText(condText, chsNames)) return true
      if (parent.whenFalse === cur && isEnConditionText(condText, chsNames)) return true
    }
    if (ts.isIfStatement(parent)) {
      const condText = parent.expression.getText(sf)
      if (parent.thenStatement === cur && isChsConditionText(condText, chsNames)) return true
      if (parent.elseStatement === cur && isEnConditionText(condText, chsNames)) return true
      // Also handle `if (locale === 'chs' && ...)` where `cur` is inside the `expression` after `&&`
      if (parent.expression === cur && isChsConditionText(condText, chsNames)) return true
    }
    if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
      if (parent.right === cur && isChsConditionText(parent.left.getText(sf), chsNames)) return true
    }
    cur = parent
  }
  return false
}

describe('English i18n AST & Contract Guard', () => {
  test('apps/desktop/src has zero unguarded Chinese UI literals', () => {
    const files = walkTsFiles(DESKTOP_SRC)
    const leaks: string[] = []

    for (const file of files) {
      const rel = path.relative(DESKTOP_SRC, file).replace(/\\/g, '/')
      const allowed = ALLOWLIST[rel]
      const src = fs.readFileSync(file, 'utf8')
      const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
      const chsNames = collectChsBooleanNames(sf)
      const chsOnlyDecls = collectChsOnlyVariableDecls(sf, chsNames)
      const bilingualHelpers = collectBilingualSelectorHelperNames(sf, chsNames)

      const isInsideChsOnlyDecl = (node: ts.Node) => {
        let cur: ts.Node | undefined = node.parent
        while (cur) {
          if (ts.isVariableDeclaration(cur) && chsOnlyDecls.has(cur)) return true
          cur = cur.parent
        }
        return false
      }

      const visit = (node: ts.Node) => {
        const isLiteral =
          ts.isStringLiteral(node) ||
          ts.isNoSubstitutionTemplateLiteral(node) ||
          ts.isTemplateHead(node) ||
          ts.isTemplateMiddle(node) ||
          ts.isTemplateTail(node) ||
          ts.isJsxText(node)

        if (isLiteral) {
          const text = node.text.trim()
          if (CJK_RE.test(text)) {
            const isAllowed = allowed?.has(text) ?? false
            const isGuarded =
              isAllowed ||
              isNodeDirectlyChsGuarded(node, sf, chsNames) ||
              isInsideChsOnlyDecl(node) ||
              isInsideBilingualTuple(node) ||
              isFirstArgOfBilingualHelper(node, bilingualHelpers)
            if (!isGuarded) {
              const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
              leaks.push(`${rel}:${line + 1}: ${text.slice(0, 80)}`)
            }
          }
        }
        ts.forEachChild(node, visit)
      }
      visit(sf)
    }

    expect(leaks).toEqual([])
  })

  test('apps/desktop/src avoids legacy mistranslated English terms (gold / 0g / 1g / Expected damage)', () => {
    const files = [
      ...walkTsFiles(DESKTOP_SRC),
      ...fs
        .readdirSync(path.join(DESKTOP_SRC, 'i18n'))
        .filter((f) => f.endsWith('.ts'))
        .map((f) => path.join(DESKTOP_SRC, 'i18n', f)),
    ]
    const forbidden = [
      /\bexpected damage\b/i,
      /\b[01]g\b/,
      /\b(?:0-gold|1-gold|gold cost|starts at 0 gold|c0 = 1 gold|one gold)\b/i,
    ]
    const violations: string[] = []

    for (const file of files) {
      const rel = path.relative(DESKTOP_SRC, file).replace(/\\/g, '/')
      const src = fs.readFileSync(file, 'utf8')
      const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
      const visit = (node: ts.Node) => {
        if (
          ts.isStringLiteral(node) ||
          ts.isNoSubstitutionTemplateLiteral(node) ||
          ts.isTemplateHead(node) ||
          ts.isTemplateMiddle(node) ||
          ts.isTemplateTail(node) ||
          ts.isJsxText(node)
        ) {
          const text = node.text
          for (const re of forbidden) {
            if (re.test(text)) {
              const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
              violations.push(`${rel}:${line + 1}: "${text.trim().slice(0, 90)}"`)
              break
            }
          }
        }
        ts.forEachChild(node, visit)
      }
      visit(sf)
    }

    expect(violations).toEqual([])
  })

  test('every Chinese damage breakdown stage label in go-bridge has an English mapping in inspectFormulaDebug', () => {
    const adapterPath = path.join(GO_BRIDGE_ENGINE, 'OptimizerAdapter.ts')
    const overlayPath = path.join(GO_BRIDGE_ENGINE, 'LunarStellarOverlay.ts')

    const stageLabels = new Set<string>()
    for (const filePath of [adapterPath, overlayPath]) {
      const src = fs.readFileSync(filePath, 'utf8')
      const sf = ts.createSourceFile(filePath, src, ts.ScriptTarget.Latest, true)
      const visit = (node: ts.Node) => {
        if (
          ts.isCallExpression(node) &&
          ts.isPropertyAccessExpression(node.expression) &&
          node.expression.name.text === 'push' &&
          node.expression.expression.getText(sf).endsWith('.explain')
        ) {
          for (const arg of node.arguments) {
            if (!ts.isObjectLiteralExpression(arg)) continue
            for (const prop of arg.properties) {
              if (
                ts.isPropertyAssignment(prop) &&
                ts.isIdentifier(prop.name) &&
                prop.name.text === 'stages' &&
                ts.isArrayLiteralExpression(prop.initializer)
              ) {
                for (const el of prop.initializer.elements) {
                  if (!ts.isObjectLiteralExpression(el)) continue
                  for (const sp of el.properties) {
                    if (
                      ts.isPropertyAssignment(sp) &&
                      ts.isIdentifier(sp.name) &&
                      sp.name.text === 'label' &&
                      ts.isStringLiteral(sp.initializer) &&
                      CJK_RE.test(sp.initializer.text)
                    ) {
                      stageLabels.add(sp.initializer.text)
                    }
                  }
                }
              }
            }
          }
        }
        ts.forEachChild(node, visit)
      }
      visit(sf)
    }

    // Extract keys of the English stage label map inside inspectFormulaDebug in OptimizerAdapter.ts
    const adapterSrc = fs.readFileSync(adapterPath, 'utf8')
    const adapterSf = ts.createSourceFile(adapterPath, adapterSrc, ts.ScriptTarget.Latest, true)
    const mappedKeys = new Set<string>()
    const findMap = (node: ts.Node) => {
      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.name.text === 'labels' &&
        node.initializer &&
        ts.isObjectLiteralExpression(node.initializer)
      ) {
        for (const prop of node.initializer.properties) {
          if (
            ts.isPropertyAssignment(prop) &&
            ts.isStringLiteral(prop.name) &&
            CJK_RE.test(prop.name.text) &&
            ts.isStringLiteral(prop.initializer) &&
            prop.initializer.text.trim()
          ) {
            mappedKeys.add(prop.name.text)
          }
        }
      }
      ts.forEachChild(node, findMap)
    }
    findMap(adapterSf)

    expect(stageLabels.size).toBeGreaterThan(10)
    const missing = [...stageLabels].filter((lbl) => !mappedKeys.has(lbl))
    expect(missing).toEqual([])
  })
})
