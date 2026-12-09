import fs from 'node:fs'
import path from 'node:path'
import React from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { getGameNames } from '@giao/go-bridge'
import { SolverStatusPanel } from '../components/optimizer/SolverStatusPanel'
import { FullDamageSheetPanel } from '../components/optimizer/FullDamageSheetPanel'

const css = fs.readFileSync(path.resolve(__dirname, '../index.css'), 'utf8')
const motion = css.slice(css.indexOf('/* ===== 081 Motion'), css.indexOf('/* Shared hover polish'))

afterEach(cleanup)

const result = { elapsedMs: 200, baselineValue: 1000 }
const noop = async () => {}

test('the status dot pings only for a just-landed solve, never while still running', () => {
  const { rerender } = render(<SolverStatusPanel running={false} progress={null} result={result} locale="chs" onCancel={noop} compact justDone />)
  const panel = screen.getByRole('region', { name: '圣遗物求解状态' })
  expect(panel).toHaveAttribute('data-just-done', 'true')
  rerender(<SolverStatusPanel running progress={null} result={result} locale="chs" onCancel={noop} compact justDone />)
  expect(panel).not.toHaveAttribute('data-just-done')
  expect(panel).toHaveAttribute('data-running', 'true')
  rerender(<SolverStatusPanel running={false} progress={null} result={result} locale="chs" onCancel={noop} compact />)
  expect(panel).not.toHaveAttribute('data-just-done')
})

test('081 motion stays on the GPU, under budget, and honours reduced motion', () => {
  expect(motion.length).toBeGreaterThan(0)
  // Only transform and opacity are animated.
  for (const frames of motion.match(/@keyframes[^{]+\{[^@]*?\}\s*\}/g) ?? []) {
    const props = [...frames.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1])
    for (const prop of props) expect(['opacity', 'transform']).toContain(prop)
  }
  // No ease-in and no transition: all.
  expect(motion).not.toMatch(/ease-in[^-]/)
  expect(motion).not.toMatch(/transition:\s*all/)
  // Every moment has a reduced-motion fallback.
  const reduced = motion.slice(motion.indexOf('@media (prefers-reduced-motion: reduce)'))
  for (const hook of ['.optimizer-results[data-reveal="true"]', '.optimizer-constraints-body[data-enter="true"]', '.optimizer-saved-chip[data-fresh="true"]', '[role="status"]::after', '.giao-loading-hint']) {
    expect(reduced).toContain(hook)
  }
})

test('loading hints share the status rhythm, wait 150ms before showing, and never use animate-pulse', () => {
  const hint = motion.slice(motion.indexOf('.giao-loading-hint {'))
  expect(hint).toMatch(/giao-fade-in 150ms [^,]+ 150ms both/)
  expect(hint).toMatch(/giao-status-breathe 1\.4s ease-in-out 300ms infinite/)
  for (const file of ['components/optimizer/LiveStatsPanel.tsx', 'components/optimizer/FullDamageSheetPanel.tsx']) {
    const source = fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8')
    expect(source).not.toContain('animate-pulse')
    expect(source).toContain('giao-loading-hint')
  }
})

test('the full damage sheet uses semantic tokens instead of legacy amber/emerald/sky/indigo', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../components/optimizer/FullDamageSheetPanel.tsx'), 'utf8')
  expect(source).not.toMatch(/(amber|emerald|sky|indigo)-\d/)
  render(<FullDamageSheetPanel locale="chs" gameNames={getGameNames()} charKey="Arlecchino" mainElement="pyro" weaponKey="FavoniusLance" weaponLevel={90} refinement={1} equippedArtifacts={[]} sheet={null} loading critMode="avg" activeTargetIds={new Set()} />)
  expect(screen.getByRole('status')).toHaveClass('giao-loading-hint')
  expect(screen.getByRole('status')).toHaveTextContent('实时演算中')
})
