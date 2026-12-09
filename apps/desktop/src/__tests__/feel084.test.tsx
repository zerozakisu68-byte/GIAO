import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'

const src = path.resolve(__dirname, '..')
const read = (rel: string) => fs.readFileSync(path.resolve(src, rel), 'utf8')

test('the remove-member × shows up on keyboard focus and has a 20px hit area', () => {
  const page = read('pages/OptimizerPage.tsx')
  const button = page.match(/aria-label=\{locale === 'chs' \? '移除此角色' : 'Remove character'\}[\s\S]*?className="([^"]+)"/)
  expect(button).not.toBeNull()
  expect(button![1]).toMatch(/group-hover:opacity-100 focus-visible:opacity-100/)
  expect(button![1]).toMatch(/\bp-1 -m-0\.5\b/)
})

test('truncated names in the full damage sheet keep their full text as a tooltip', () => {
  const sheet = read('components/optimizer/FullDamageSheetPanel.tsx')
  expect(sheet).toMatch(/'text-giao-text-secondary'\}`\} title=\{label\}>/)
  expect(sheet).toMatch(/line-clamp-2 leading-tight" title=\{getWeaponName\(gameNames, weaponKey, locale\)\}/)
  expect(sheet).toMatch(/line-clamp-2 leading-tight font-medium text-giao-text" title=\{getSetName\(gameNames, art\.setKey, locale\)\}/)
})

test('the team picker delete icon uses the negative token at full strength', () => {
  const picker = read('components/pickers/TeamPickerModal.tsx')
  expect(picker).not.toMatch(/rose-/)
  expect(picker).toMatch(/text-giao-text-muted transition-colors hover:bg-giao-negative\/15 hover:text-giao-negative/)
  expect(picker).not.toMatch(/opacity-70/)
})
