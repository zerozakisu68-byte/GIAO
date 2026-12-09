import React from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { getGameNames, type ICachedArtifact } from '@giao/go-bridge'
import { isPlausibleUpgrade, strictDupGroups } from '../utils/artifactUpgradeCheck'
import { DupArtifactsModal } from '../components/artifacts/DupArtifactsModal'
import { useAppStore } from '../stores/appStore'

afterEach(cleanup)

const art = (id: string, level: number, subs: [string, number][], extra: Partial<ICachedArtifact> = {}): ICachedArtifact =>
  ({ id, setKey: 'GladiatorsFinale', slotKey: 'flower', rarity: 5, level, mainStatKey: 'hp', location: '', lock: false, substats: subs.map(([key, value]) => ({ key, value })), ...extra }) as never

const realBefore = art('before', 0, [['critRate_', 3.1], ['critDMG_', 6.2], ['atk_', 4.7], ['enerRech_', 5.8]])
// Five rolls: crit rate +3.5, crit DMG +7.0 +6.2, ATK% +5.2, ER +5.8.
const realAfter = art('after', 20, [['critRate_', 6.6], ['critDMG_', 19.4], ['atk_', 9.9], ['enerRech_', 11.6]])

test('a real +0 → +20 upgrade passes the strict check', () => {
  expect(isPlausibleUpgrade(realBefore, realAfter)).toBe(true)
})

test('a +0 fodder piece and an unrelated +20 piece with the same substats are not an upgrade', () => {
  const fodder = art('fodder', 0, [['critRate_', 2.7], ['critDMG_', 5.4], ['atk_', 4.1], ['enerRech_', 4.5]])
  const other = art('other', 20, [['critRate_', 7.0], ['critDMG_', 14.0], ['atk_', 9.9], ['enerRech_', 5.2]])
  expect(isPlausibleUpgrade(fodder, other)).toBe(false)
})

test('one +4 step cannot add 16.9% crit rate', () => {
  const a = art('a', 16, [['critRate_', 3.1], ['critDMG_', 5.4], ['atk_', 4.1], ['enerRech_', 4.5]])
  const b = art('b', 20, [['critRate_', 20.0], ['critDMG_', 5.4], ['atk_', 4.1], ['enerRech_', 4.5]])
  expect(isPlausibleUpgrade(a, b)).toBe(false)
})

test('a three-substat piece gaining its fourth substat at +4 is a plausible upgrade, and every step must be used', () => {
  const a = art('a', 0, [['critRate_', 2.7], ['critDMG_', 5.4], ['hp_', 4.1]])
  expect(isPlausibleUpgrade(a, art('b', 4, [['critRate_', 2.7], ['critDMG_', 5.4], ['hp_', 4.1], ['atk_', 4.7]]))).toBe(true)
  // +8 means two rolls, but only one shows up.
  expect(isPlausibleUpgrade(a, art('c', 8, [['critRate_', 2.7], ['critDMG_', 5.4], ['hp_', 4.1], ['atk_', 4.7]]))).toBe(false)
})

test('strictDupGroups keeps exact duplicates and drops implausible upgrade pairings', () => {
  const groups = strictDupGroups([
    { id: 'd', kind: 'duplicate', keepId: 'x', dropIds: ['y'], reasonChs: '', reasonEn: '', artifacts: [] },
    { id: 'u1', kind: 'upgraded', keepId: 'after', dropIds: ['before'], reasonChs: '', reasonEn: '', artifacts: [realAfter, realBefore] },
    { id: 'u2', kind: 'upgraded', keepId: 'other', dropIds: ['fodder'], reasonChs: '', reasonEn: '', artifacts: [
      art('other', 20, [['critRate_', 7.0], ['critDMG_', 14.0], ['atk_', 9.9], ['enerRech_', 5.2]]),
      art('fodder', 0, [['critRate_', 2.7], ['critDMG_', 5.4], ['atk_', 4.1], ['enerRech_', 4.5]]),
    ] },
  ])
  expect(groups.map((g) => g.id)).toEqual(['d', 'u1'])
})

function renderModal(onDeleteIds = vi.fn().mockResolvedValue(undefined)) {
  const dupA = art('dupA', 20, [['critRate_', 10.5], ['critDMG_', 21.0], ['atk_', 9.9], ['enerRech_', 6.5]], { setKey: 'EmblemOfSeveredFate' } as never)
  const dupB = { ...dupA, id: 'dupB' }
  render(
    <DupArtifactsModal open locale="chs" gameNames={getGameNames()} artifacts={[dupA, dupB, realBefore, realAfter]} onDeleteIds={onDeleteIds} onClose={vi.fn()} />
  )
  return onDeleteIds
}

test('bulk clean-up only takes exact duplicates, lists them, and deletes nothing until confirmed', async () => {
  const onDeleteIds = renderModal()
  expect(screen.getByText('疑似强化前后 (1)')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /一键清理完全重复件 \(1\)/ }))
  const dialog = await screen.findByRole('alertdialog')
  expect(within(dialog).getByText('确认删除 1 件圣遗物')).toBeInTheDocument()
  expect(within(dialog).getAllByRole('listitem')).toHaveLength(1)
  expect(onDeleteIds).not.toHaveBeenCalled()
  fireEvent.click(within(dialog).getAllByRole('button', { name: '取消' }).find((b) => b.textContent === '取消')!)
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
  // Cancelling the confirm leaves the checker open.
  expect(screen.getByText('圣遗物重复 / 强化升级件体检')).toBeInTheDocument()
  expect(onDeleteIds).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: /一键清理完全重复件 \(1\)/ }))
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '删除 1 件' }))
  await waitFor(() => expect(onDeleteIds).toHaveBeenCalledWith(['dupB']))
})

test('deleting a suspected-upgrade group warns that it is a guess', async () => {
  const onDeleteIds = renderModal()
  fireEvent.click(screen.getByText('疑似强化前后 (1)'))
  // Bulk clean-up never offers suspected upgrades.
  expect(screen.getByRole('button', { name: /一键清理完全重复件 \(0\)/ })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: '删除此组旧件 (1)' }))
  const dialog = await screen.findByRole('alertdialog')
  expect(within(dialog).getByText(/「疑似强化前后」是按词条推测的/)).toBeInTheDocument()
  expect(onDeleteIds).not.toHaveBeenCalled()
})

beforeEach(() => {
  useAppStore.setState({ locale: 'chs', toasts: [] })
})

test('a failed GOOD file export shows an error instead of failing silently', async () => {
  window.giao = { ...(window.giao ?? {}), exportGOODToFile: vi.fn().mockRejectedValue(new Error("Error invoking remote method 'good:exportFile': Error: 存档的库存文件已损坏，无法导出。")) } as never
  await useAppStore.getState().exportGoodFile()
  const toast = useAppStore.getState().toasts.at(-1)!
  expect(toast.kind).toBe('error')
  expect(toast.text).toBe('导出 GOOD 文件失败：存档的库存文件已损坏，无法导出。')
})
