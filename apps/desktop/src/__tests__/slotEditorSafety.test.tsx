import React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { getGameNames, type ICachedArtifact } from '@giao/go-bridge'
import { ArtifactsPage } from '../pages/ArtifactsPage'
import { RosterPage } from '../pages/RosterPage'
import { useAppStore } from '../stores/appStore'
import type { GiaoApi, SlotOverviewPayload } from '../../electron/types'

const initial = useAppStore.getState(), previousApi = window.giao
afterEach(() => { cleanup(); useAppStore.setState(initial, true); window.giao = previousApi })
const artifact: ICachedArtifact = { id: 'artifact_0', setKey: 'GladiatorsFinale', slotKey: 'flower', rarity: 5, level: 20, mainStatKey: 'hp', mainStatVal: 4780,
  location: '', lock: false, substats: [], unactivatedSubstats: [] }
function overview(activeSlotId: string): SlotOverviewPayload { return { activeSlotId, slots: [], snapshots: [], artifacts: [], characters: [], weapons: [], teams: [], builds: [] } }

test('switching slots closes artifact editor and clears batch selection', () => {
  const save = vi.fn()
  useAppStore.setState({ activeSlotId: 'A', gameNames: getGameNames(), locale: 'chs', artifacts: [artifact], upsertArtifact: save })
  const { container } = render(<ArtifactsPage />)
  fireEvent.click(screen.getByText('角斗士的终幕礼').closest('[data-artifact-card]')!)
  expect(screen.getByRole('button', { name: '保存更改' })).toBeTruthy()
  act(() => useAppStore.setState({ activeSlotId: 'B', artifacts: [{ ...artifact, setKey: 'WanderersTroupe' }] }))
  expect(screen.queryByRole('button', { name: '保存更改' })).toBeNull()
  expect(save).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: '多选模式' }))
  fireEvent.click(container.querySelector('[data-artifact-card]')!)
  act(() => useAppStore.setState({ activeSlotId: 'A', artifacts: [artifact] }))
  expect(screen.queryByRole('button', { name: '批量删除' })).toBeNull()
})

test('switching slots closes the weapon editor instead of saving the previous slot weapon', () => {
  const save = vi.fn()
  useAppStore.setState({ activeSlotId: 'A', gameNames: getGameNames(), locale: 'chs', artifacts: [], weapons: [{ id: 'weapon_0', key: 'AquilaFavonia', level: 90, ascension: 6, refinement: 1, location: '', lock: false }], upsertWeapon: save })
  render(<RosterPage />)
  fireEvent.click(screen.getByRole('button', { name: /武器库/ }))
  fireEvent.click(screen.getByTitle('编辑武器'))
  expect(screen.getByRole('button', { name: '保存' })).toBeTruthy()
  act(() => useAppStore.setState({ activeSlotId: 'B', weapons: [] }))
  expect(screen.queryByRole('button', { name: '保存' })).toBeNull()
  expect(save).not.toHaveBeenCalled()
})

test('inventory writes carry the source slot and ignore replies after switching to a different slot', async () => {
  for (const destination of ['B', 'A']) for (const operation of ['upsertArtifact', 'deleteArtifacts', 'batchUpdateArtifacts', 'upsertWeapon', 'deleteWeapon'] as const) {
    let reply!: (state: SlotOverviewPayload | { id: string; state: SlotOverviewPayload }) => void
    const ipc = vi.fn(() => new Promise<SlotOverviewPayload | { id: string; state: SlotOverviewPayload }>(resolve => { reply = resolve }))
    window.giao = { ...previousApi, [operation]: ipc } as GiaoApi
    useAppStore.setState({ ...initial, activeSlotId: 'A' }, true)
    const store = useAppStore.getState()
    const pending = operation === 'upsertArtifact' ? store.upsertArtifact(artifact, artifact.id) :
      operation === 'deleteArtifacts' ? store.deleteArtifacts([artifact.id]) :
      operation === 'batchUpdateArtifacts' ? store.batchUpdateArtifacts([artifact.id], { lock: true }) :
      operation === 'upsertWeapon' ? store.upsertWeapon({ key: 'DullBlade', level: 1, ascension: 0, refinement: 1, location: '', lock: false }, 'weapon_0') : store.deleteWeapon('weapon_0')
    expect(ipc.mock.calls[0]!.at(-1)).toBe('A')
    useAppStore.setState({ activeSlotId: 'B', artifacts: [artifact] })
    if (destination === 'A') useAppStore.setState({ activeSlotId: 'A' })
    reply(operation === 'upsertArtifact' ? { id: artifact.id, state: overview('A') } : overview('A'))
    await pending
    expect(useAppStore.getState().activeSlotId).toBe(destination)
    expect(useAppStore.getState().artifacts).toEqual([artifact])
    expect(useAppStore.getState().toasts).toEqual(initial.toasts)
  }
})
