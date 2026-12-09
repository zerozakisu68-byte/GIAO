import React from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { getGameNames, type ICachedWeapon } from '@giao/go-bridge'
import { RosterPage, clampWeaponAscensionForLevel } from '../pages/RosterPage'
import { useAppStore } from '../stores/appStore'

const initialStoreState = useAppStore.getState()

afterEach(() => {
  cleanup()
  useAppStore.setState(initialStoreState, true)
})

describe('RosterPage weapon edit preservation', () => {
  test('saving an unchanged locked 80/90 weapon preserves ascension=6 and lock=true', async () => {
    const upsertWeapon = vi.fn().mockResolvedValue(undefined)
    const weapon: ICachedWeapon = {
      id: 'wep_80_90',
      key: 'SplendorOfTranquilWaters',
      level: 80,
      ascension: 6,
      refinement: 1,
      location: 'Furina',
      lock: true,
    }

    useAppStore.setState({
      locale: 'chs',
      gameNames: getGameNames(),
      artifacts: [],
      characters: [],
      weapons: [weapon],
      builds: [],
      upsertWeapon,
    })

    render(<RosterPage />)
    fireEvent.click(screen.getByRole('button', { name: /武器库/ }))

    expect(screen.getByText(/Lv\.80\/90/)).toBeTruthy()
    expect(screen.getByLabelText('已锁定')).toBeTruthy()

    fireEvent.click(screen.getByTitle('编辑武器'))
    fireEvent.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(() => {
      expect(upsertWeapon).toHaveBeenCalledOnce()
    })
    expect(upsertWeapon).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'SplendorOfTranquilWaters',
        level: 80,
        ascension: 6,
        refinement: 1,
        location: 'Furina',
        lock: true,
      }),
      'wep_80_90'
    )
  })

  test('editing weapon ascension and lock persists updated values', async () => {
    const upsertWeapon = vi.fn().mockResolvedValue(undefined)
    const weapon: ICachedWeapon = {
      id: 'wep_80_80',
      key: 'PeakPatrolSong',
      level: 80,
      ascension: 5,
      refinement: 1,
      location: 'Xilonen',
      lock: false,
    }

    useAppStore.setState({
      locale: 'chs',
      gameNames: getGameNames(),
      artifacts: [],
      characters: [],
      weapons: [weapon],
      builds: [],
      upsertWeapon,
    })

    render(<RosterPage />)
    fireEvent.click(screen.getByRole('button', { name: /武器库/ }))
    expect(screen.getByText(/Lv\.80\/80/)).toBeTruthy()

    fireEvent.click(screen.getByTitle('编辑武器'))
    const ascSelect = screen.getByLabelText(/突破/) as HTMLSelectElement
    fireEvent.change(ascSelect, { target: { value: '6' } })
    const lockCheckbox = screen.getByLabelText('锁定武器') as HTMLInputElement
    fireEvent.click(lockCheckbox)
    fireEvent.click(screen.getByRole('button', { name: '保存' }))

    await waitFor(() => {
      expect(upsertWeapon).toHaveBeenCalledOnce()
    })
    expect(upsertWeapon).toHaveBeenCalledWith(
      expect.objectContaining({
        level: 80,
        ascension: 6,
        lock: true,
      }),
      'wep_80_80'
    )
  })

  test('clampWeaponAscensionForLevel keeps legal boundary ascensions and clamps illegal ones', () => {
    expect(clampWeaponAscensionForLevel(80, 6)).toBe(6)
    expect(clampWeaponAscensionForLevel(80, 5)).toBe(5)
    expect(clampWeaponAscensionForLevel(70, 6)).toBe(5)
    expect(clampWeaponAscensionForLevel(90, 5)).toBe(6)
    expect(clampWeaponAscensionForLevel(20, 1)).toBe(1)
    expect(clampWeaponAscensionForLevel(20, 0)).toBe(0)
    expect(clampWeaponAscensionForLevel(1, 2)).toBe(0)
  })
})
