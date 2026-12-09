import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { AppShell } from '../layouts/AppShell'
import { formatPanelNumber } from '../utils/formatPanelNumber'

afterEach(() => {
  cleanup()
  localStorage.removeItem('giao_ui_zoom')
  document.documentElement.style.zoom = ''
})

test('panel formatting groups large values and keeps the requested display precision without changing the source number', () => {
  const attack = 2684.56
  expect(formatPanelNumber(attack, 1)).toBe('2,684.6')
  expect(formatPanelNumber(18420)).toBe('18,420')
  expect(formatPanelNumber(450.32, 2)).toBe('450.32')
  expect(formatPanelNumber(0, 1)).toBe('0.0')
  expect(formatPanelNumber(-2684.5, 1)).toBe('-2,684.5')
  expect(formatPanelNumber(NaN)).toBe('—')
  expect(attack).toBe(2684.56)
})

test('automatic zoom stays at 100 percent across window widths while manual zoom remains selectable', () => {
  localStorage.setItem('giao_ui_zoom', 'auto')
  render(<AppShell><span>内容</span></AppShell>)
  expect(document.documentElement.style.zoom).toBe('1')
  const original = window.innerWidth
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1920 })
  fireEvent(window, new Event('resize'))
  expect(document.documentElement.style.zoom).toBe('1')
  const select = screen.getByRole('combobox', { name: '界面缩放' })
  fireEvent.change(select, { target: { value: '1.25' } })
  expect(document.documentElement.style.zoom).toBe('1.25')
  expect(localStorage.getItem('giao_ui_zoom')).toBe('1.25')
  fireEvent.change(select, { target: { value: '0.9' } })
  expect(document.documentElement.style.zoom).toBe('0.9')
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: original })
})

test('an existing manual zoom preference is retained during the typography upgrade', () => {
  localStorage.setItem('giao_ui_zoom', '1.15')
  render(<AppShell><span>内容</span></AppShell>)
  expect(document.documentElement.style.zoom).toBe('1.15')
  expect(screen.getByRole('combobox', { name: '界面缩放' })).toHaveValue('1.15')
  expect(screen.getByRole('option', { name: '115%' })).toBeInTheDocument()
})

test('the Windows caption buttons follow the UI zoom so they stay as tall as the header', () => {
  const calls: number[] = []
  const original = window.giao
  ;(window as unknown as { giao: unknown }).giao = { ...(original ?? {}), setTitleBarZoom: (z: number) => calls.push(z) }
  try {
    localStorage.setItem('giao_ui_zoom', 'auto')
    render(<AppShell><span>内容</span></AppShell>)
    expect(calls.at(-1)).toBe(1)
    fireEvent.change(screen.getByRole('combobox', { name: '界面缩放' }), { target: { value: '1.25' } })
    expect(calls.at(-1)).toBe(1.25)
    fireEvent.change(screen.getByRole('combobox', { name: '界面缩放' }), { target: { value: '0.9' } })
    expect(calls.at(-1)).toBe(0.9)
  } finally {
    ;(window as unknown as { giao: unknown }).giao = original
  }
})
