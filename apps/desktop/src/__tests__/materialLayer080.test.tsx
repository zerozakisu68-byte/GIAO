import fs from 'node:fs'
import path from 'node:path'
import React from 'react'
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { AppShell } from '../layouts/AppShell'
import { useAppStore } from '../stores/appStore'

const initialStoreState = useAppStore.getState()
const css = fs.readFileSync(path.resolve(__dirname, '../index.css'), 'utf8')

afterEach(() => {
  cleanup()
  useAppStore.setState(initialStoreState, true)
})

test('the 080 material layer applies to every page except the dashboard', () => {
  act(() => useAppStore.setState({ activeTab: 'dashboard' }))
  const { container } = render(<AppShell><span>内容</span></AppShell>)
  const main = container.querySelector('main')!
  expect(main).toHaveAttribute('data-page', 'dashboard')
  expect(main).not.toHaveClass('giao-material')

  for (const tab of ['artifacts', 'roster', 'optimizer', 'scanner', 'databases'] as const) {
    act(() => useAppStore.setState({ activeTab: tab }))
    expect(main).toHaveAttribute('data-page', tab)
    expect(main).toHaveClass('giao-material')
  }
})

test('material rules stay scoped so the dashboard and shell keep their 0.7 look', () => {
  const start = css.indexOf('/* ===== 080 Titanium material layer')
  const end = css.indexOf('/* Shared hover polish')
  expect(start).toBeGreaterThan(-1)
  const layer = css.slice(start, end)
  // Utility retints must not leak outside the material scope or the modal panels.
  const utilities = layer.slice(layer.indexOf('@layer utilities'), layer.indexOf('/* Selection chips'))
  for (const selector of utilities.match(/^\s+[^\s@/}][^{]*\{/gm) ?? []) {
    expect(selector).toMatch(/:where\(\.giao-material/)
  }
  // The shell is never restyled by the material layer.
  expect(layer).not.toMatch(/giao-chrome-(topbar|sidebar)/)
})
