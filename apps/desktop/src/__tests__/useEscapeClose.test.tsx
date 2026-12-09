import React, { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test } from 'vitest'
import { useEscapeClose } from '../utils/useEscapeClose'

afterEach(() => {
  cleanup()
})

function NestedModalsHarness() {
  const [outerOpen, setOuterOpen] = useState(true)
  const [innerOpen, setInnerOpen] = useState(false)

  useEscapeClose(outerOpen, () => setOuterOpen(false))
  useEscapeClose(innerOpen, () => setInnerOpen(false))

  return (
    <div>
      {outerOpen && (
        <div data-testid="outer">
          <button type="button" onClick={() => setInnerOpen(true)}>
            Open Inner
          </button>
        </div>
      )}
      {innerOpen && <div data-testid="inner">Inner Modal</div>}
    </div>
  )
}

describe('useEscapeClose', () => {
  test('dismisses only the topmost modal on Escape in LIFO order', () => {
    render(<NestedModalsHarness />)
    expect(screen.getByTestId('outer')).toBeTruthy()
    expect(screen.queryByTestId('inner')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Open Inner' }))
    expect(screen.getByTestId('inner')).toBeTruthy()

    // First Escape closes only the inner modal
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByTestId('inner')).toBeNull()
    expect(screen.getByTestId('outer')).toBeTruthy()

    // Second Escape closes the outer modal
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByTestId('outer')).toBeNull()
  })
})
