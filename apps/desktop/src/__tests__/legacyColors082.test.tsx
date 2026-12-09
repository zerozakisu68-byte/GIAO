import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'

const src = path.resolve(__dirname, '..')
// 100: every Tailwind palette is off limits in components; colour comes from --giao-* tokens only.
const legacy =
  /\b[\w:-]*(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b[\w/.-]*/g

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(full)
    return /\.(tsx?|html)$/.test(entry.name) ? [full] : []
  })
}

test('no component uses a raw Tailwind palette colour', () => {
  const offenders: string[] = []
  for (const file of [...sourceFiles(src), path.resolve(src, '../index.html')]) {
    const rel = path.relative(src, file).replace(/\\/g, '/')
    fs.readFileSync(file, 'utf8').split(/\r?\n/).forEach((line, i) => {
      const hits = line.match(legacy)
      if (hits) offenders.push(`${rel}:${i + 1} ${hits.join(' ')}`)
    })
  }
  expect(offenders).toEqual([])
})

test('modal backdrops take their colour from .giao-modal-backdrop, not a bg utility', () => {
  const offenders: string[] = []
  for (const file of sourceFiles(src)) {
    fs.readFileSync(file, 'utf8').split(/\r?\n/).forEach((line, i) => {
      // Only the backdrop's own class list: a one-line modal may put its panel on the same line.
      for (const m of line.matchAll(/className=["'`{]+([^"'`]*giao-modal-backdrop[^"'`]*)/g)) {
        if (/(^|\s)bg-[\w/[\]-]+/.test(m[1])) offenders.push(`${path.relative(src, file)}:${i + 1}`)
      }
    })
  }
  expect(offenders).toEqual([])
  const css = fs.readFileSync(path.resolve(src, 'index.css'), 'utf8')
  expect(css).toMatch(/\.giao-modal-backdrop \{\n  background-color: var\(--giao-scrim\);/)
})

test('the amber compatibility bridge and the amber/emerald palette remaps are gone', () => {
  const css = fs.readFileSync(path.resolve(src, 'index.css'), 'utf8')
  expect(css).not.toMatch(/--color-(amber|emerald)-\d/)
  expect(css).not.toMatch(/bg-amber/)
})
