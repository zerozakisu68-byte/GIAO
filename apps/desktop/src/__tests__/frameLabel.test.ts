import { describe, expect, test } from 'vitest'
import type { FormulaTargetOption } from '@giao/go-bridge'
import { buildFrameLabelMap, resolveFrameLabel } from '../utils/frameLabel'

const mualaniC1 = {
  id: 'Mualani:c1',
  sheet: 'Mualani',
  name: 'c1',
  dim: 'dmg',
  category: 'character',
  group: 'skill',
  tag: {},
} as unknown as FormulaTargetOption

const byId = new Map([[mualaniC1.id, mualaniC1]])
const CHS = '1命强化 · 首次巨浪鲨鲨撕咬伤害'
const EN = 'C1 Enhanced First Surging Bite DMG'

describe('resolveFrameLabel', () => {
  test('re-resolves a label saved in Chinese when the UI is English', () => {
    const frame = { formulaId: mualaniC1.id, label: CHS }
    expect(resolveFrameLabel(frame, byId, null, 'en')).toBe(EN)
    expect(resolveFrameLabel(frame, byId, null, 'chs')).toBe(CHS)
  })

  test('re-resolves an older label saved without the constellation prefix', () => {
    expect(resolveFrameLabel({ formulaId: mualaniC1.id, label: '首次巨浪鲨鲨撕咬伤害' }, byId, null, 'en')).toBe(EN)
  })

  test('re-resolves an English label, a raw formula key and an empty label', () => {
    expect(resolveFrameLabel({ formulaId: mualaniC1.id, label: EN }, byId, null, 'chs')).toBe(CHS)
    expect(resolveFrameLabel({ formulaId: mualaniC1.id, label: 'c1' }, byId, null, 'en')).toBe(EN)
    expect(resolveFrameLabel({ formulaId: mualaniC1.id, label: '' }, byId, null, 'en')).toBe(EN)
  })

  test('keeps a user-written description', () => {
    expect(resolveFrameLabel({ formulaId: mualaniC1.id, label: 'Opener bite' }, byId, null, 'chs')).toBe('Opener bite')
  })

  test('falls back to the stored label when the formula is unknown', () => {
    expect(resolveFrameLabel({ formulaId: 'Nobody:x', label: '旧标签' }, byId, null, 'en')).toBe('旧标签')
    expect(resolveFrameLabel({ formulaId: 'Nobody:x', label: '' }, byId, null, 'en')).toBe('Nobody:x')
  })

  test('buildFrameLabelMap keys labels by frame id', () => {
    const map = buildFrameLabelMap([{ id: 'fr1', formulaId: mualaniC1.id, label: CHS }], [mualaniC1], null, 'en')
    expect(map.get('fr1')).toBe(EN)
  })
})
