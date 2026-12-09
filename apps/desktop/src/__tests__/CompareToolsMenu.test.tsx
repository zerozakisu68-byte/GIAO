import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { CompareToolsMenu } from '../components/optimizer/CompareToolsMenu'

afterEach(cleanup)
test('outside pointer closes the menu, an inside pointer keeps it open, and choices close it', () => {
  const action = vi.fn()
  render(<><CompareToolsMenu label="对比工具"><button onClick={action}>武器对比</button><button disabled>不可用</button></CompareToolsMenu><button>外部按钮</button></>)
  const trigger = screen.getByRole('button', { name: '对比工具' })
  fireEvent.click(trigger)
  fireEvent.pointerDown(screen.getByText('武器对比'))
  expect(trigger).toHaveAttribute('aria-expanded', 'true')
  fireEvent.pointerDown(screen.getByText('外部按钮'))
  expect(screen.queryByText('武器对比')).toBeNull()
  fireEvent.click(trigger)
  fireEvent.click(screen.getByText('武器对比'))
  expect(action).toHaveBeenCalledTimes(1)
  expect(trigger).toHaveAttribute('aria-expanded', 'false')
})

test('Escape closes and restores trigger focus; opening a second menu dismisses the first', () => {
  render(<><CompareToolsMenu label="第一组"><button>工具一</button></CompareToolsMenu><CompareToolsMenu label="第二组"><button>工具二</button></CompareToolsMenu></>)
  const first = screen.getByRole('button', { name: '第一组' }), second = screen.getByRole('button', { name: '第二组' })
  fireEvent.click(first)
  screen.getByText('工具一').focus()
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(first).toHaveFocus()
  expect(screen.queryByText('工具一')).toBeNull()
  fireEvent.click(first)
  fireEvent.pointerDown(second); fireEvent.click(second)
  expect(first).toHaveAttribute('aria-expanded', 'false')
  expect(second).toHaveAttribute('aria-expanded', 'true')
})
