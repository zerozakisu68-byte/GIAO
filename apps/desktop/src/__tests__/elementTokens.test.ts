import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { ELEMENT_RGB } from '../utils/elementAccent'

const css = fs.readFileSync(path.resolve(__dirname, '..', 'index.css'), 'utf8')

describe('element and rarity tokens', () => {
  test('--giao-<element> CSS tokens mirror ELEMENT_RGB', () => {
    for (const [el, rgb] of Object.entries(ELEMENT_RGB)) {
      expect(css, el).toContain(`--giao-${el}: rgb(${rgb});`)
      expect(css, el).toContain(`--color-giao-${el}: var(--giao-${el});`)
      expect(css, el).toContain(`--color-giao-${el}-soft: var(--giao-${el}-soft);`)
    }
  })

  test('no element token reuses the Petronas primary teal', () => {
    for (const rgb of Object.values(ELEMENT_RGB)) expect(rgb).not.toBe('0 210 190')
  })

  test('5★ rarity stays champagne gold', () => {
    expect(css).toContain('--giao-rarity-5: #facc15;')
    expect(css).toContain('--color-giao-rarity-5: var(--giao-rarity-5);')
  })
})
