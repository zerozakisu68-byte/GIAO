import React, { lazy, Suspense } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { PageLoadBoundary } from '../components/PageLoadBoundary'
afterEach(cleanup)

test('a deferred page loads without replacing the shell and exposes a loading state', async () => {
  const Page = lazy(async () => ({ default: () => <div>实际页面</div> }))
  render(<><nav>导航保留</nav><PageLoadBoundary locale="chs"><Suspense fallback={<div role="status">正在加载页面</div>}><Page /></Suspense></PageLoadBoundary></>)
  expect(screen.getByText('导航保留')).toBeInTheDocument()
  expect(screen.getByRole('status')).toBeInTheDocument()
  expect(await screen.findByText('实际页面')).toBeInTheDocument()
})
test('a failed chunk has a reload action and does not take down navigation', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const reload = vi.fn(), Broken = () => { throw new Error('test chunk failed') }
  try {
    render(<><nav>导航保留</nav><PageLoadBoundary locale="chs" onReload={reload}><Broken /></PageLoadBoundary></>)
    expect(screen.getByText('导航保留')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('页面加载失败')
    fireEvent.click(screen.getByText('重新加载'))
    expect(reload).toHaveBeenCalledOnce()
  } finally { log.mockRestore() }
})
