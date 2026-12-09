import React from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { CompareSourceBadge, compareSourceCaption, compareSourceLabel, CURRENT_BUILD_SOURCE } from '../components/optimizer/CompareSource'

afterEach(cleanup)

test('compare tools say which build they start from, in both languages', () => {
  expect(compareSourceLabel(CURRENT_BUILD_SOURCE, 'chs')).toBe('当前配装')
  expect(compareSourceLabel({ kind: 'result', rank: 3 }, 'chs')).toBe('方案 #3')
  expect(compareSourceLabel({ kind: 'result', rank: 3 }, 'en')).toBe('Result #3')
  expect(compareSourceCaption(CURRENT_BUILD_SOURCE, 'chs')).toBe('基于当前配装')
  expect(compareSourceCaption(CURRENT_BUILD_SOURCE, 'en')).toBe('Based on current build')
  expect(compareSourceCaption({ kind: 'result', rank: 1 }, 'en')).toBe('Based on Result #1')
  render(<CompareSourceBadge source={{ kind: 'result', rank: 1 }} locale="chs" />)
  expect(screen.getByText('基准：方案 #1')).toHaveAttribute('data-kind', 'result')
})
