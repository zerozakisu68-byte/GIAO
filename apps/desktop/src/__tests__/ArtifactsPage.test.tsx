import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test } from 'vitest'
import { getGameNames, type IArtifact, type ICachedArtifact } from '@giao/go-bridge'
import { ArtifactsPage, calcArtifactSubstatCV } from '../pages/ArtifactsPage'
import { useAppStore } from '../stores/appStore'

const initialStoreState = useAppStore.getState()

afterEach(() => {
  cleanup()
  useAppStore.setState(initialStoreState, true)
})

function makeArt(
  overrides: Pick<IArtifact, 'setKey' | 'slotKey' | 'mainStatKey' | 'substats'> & {
    id: string
    rarity?: ICachedArtifact['rarity']
    level?: number
  }
): ICachedArtifact {
  return {
    id: overrides.id,
    setKey: overrides.setKey,
    slotKey: overrides.slotKey,
    mainStatKey: overrides.mainStatKey,
    mainStatVal: 0,
    rarity: overrides.rarity ?? 5,
    level: overrides.level ?? 20,
    location: '',
    lock: false,
    astralMark: false,
    substats: overrides.substats.map((s) => ({
      ...s,
      rolls: [],
      efficiency: 0,
      accurateValue: s.value,
    })),
    unactivatedSubstats: [],
  }
}

describe('ArtifactsPage substat CV sorting', () => {
  test('calcArtifactSubstatCV counts substats only and excludes crit circlet main stat', () => {
    const flower = makeArt({
      id: 'a1',
      setKey: 'FragmentOfHarmonicWhimsy',
      slotKey: 'flower',
      mainStatKey: 'hp',
      substats: [
        { key: 'critRate_', value: 10.5 },
        { key: 'critDMG_', value: 24.9 },
      ],
    })
    const critCirclet = makeArt({
      id: 'a2',
      setKey: 'EmblemOfSeveredFate',
      slotKey: 'circlet',
      mainStatKey: 'critRate_',
      substats: [
        { key: 'critDMG_', value: 20.2 },
        { key: 'atk_', value: 9.3 },
      ],
    })
    const noCrit = makeArt({
      id: 'a3',
      setKey: 'ViridescentVenerer',
      slotKey: 'sands',
      mainStatKey: 'eleMas',
      substats: [
        { key: 'enerRech_', value: 22.0 },
        { key: 'hp_', value: 14.0 },
      ],
    })

    expect(calcArtifactSubstatCV(flower)).toBe(45.9)
    expect(calcArtifactSubstatCV(critCirclet)).toBe(20.2)
    expect(calcArtifactSubstatCV(noCrit)).toBe(0)
  })

  test('defaults to CV descending sort and resets back to CV sort', () => {
    const highCvFlower = makeArt({
      id: 'high_cv',
      setKey: 'FragmentOfHarmonicWhimsy',
      slotKey: 'flower',
      mainStatKey: 'hp',
      substats: [
        { key: 'critRate_', value: 10.5 },
        { key: 'critDMG_', value: 24.9 },
        { key: 'def', value: 21 },
        { key: 'hp', value: 269 },
      ],
    })
    const critCirclet = makeArt({
      id: 'crit_circlet',
      setKey: 'NoblesseOblige',
      slotKey: 'circlet',
      mainStatKey: 'critRate_',
      substats: [
        { key: 'critDMG_', value: 14.0 },
        { key: 'atk_', value: 5.3 },
        { key: 'def', value: 39 },
        { key: 'hp', value: 538 },
      ],
    })
    const highRvLowCv = makeArt({
      id: 'high_rv',
      setKey: 'ViridescentVenerer',
      slotKey: 'plume',
      mainStatKey: 'atk',
      substats: [
        { key: 'eleMas', value: 65 },
        { key: 'enerRech_', value: 17.5 },
        { key: 'atk_', value: 11.1 },
        { key: 'critRate_', value: 3.5 },
      ],
    })

    useAppStore.setState({
      locale: 'chs',
      gameNames: getGameNames(),
      artifacts: [critCirclet, highRvLowCv, highCvFlower],
    })

    const { container } = render(<ArtifactsPage />)
    const sortSelect = screen.getByDisplayValue('双暴分 CV ↓') as HTMLSelectElement
    expect(sortSelect.value).toBe('cvDesc')

    // Switch to table view to inspect deterministic row ordering
    fireEvent.click(screen.getByRole('button', { name: '表格' }))
    const getRowTexts = () =>
      Array.from(container.querySelectorAll('tbody tr')).map((tr) => tr.textContent ?? '')

    const cvOrder = getRowTexts()
    expect(cvOrder[0]).toContain('谐律异想断章')
    expect(cvOrder[0]).toContain('45.9')
    expect(cvOrder[1]).toContain('昔日宗室之仪')
    expect(cvOrder[1]).toContain('14.0')
    expect(cvOrder[2]).toContain('翠绿之影')
    expect(cvOrder[2]).toContain('7.0')

    // Switch to Current RV -> Viridescent high-RV piece rises above the 2-dead-stat high-CV flower
    fireEvent.change(sortSelect, { target: { value: 'currentRV' } })
    const rvOrder = getRowTexts()
    expect(rvOrder[0]).toContain('翠绿之影')

    // Reset filters returns to CV descending default
    fireEvent.click(screen.getByRole('button', { name: '重置筛选' }))
    expect(sortSelect.value).toBe('cvDesc')
    expect(getRowTexts()[0]).toContain('谐律异想断章')
  })

  test('pressing Escape with DupArtifactsModal open over artifact editor closes only the modal and keeps unsaved draft', () => {
    const sample = makeArt({
      id: 'draft_target',
      setKey: 'FragmentOfHarmonicWhimsy',
      slotKey: 'flower',
      mainStatKey: 'hp',
      level: 12,
      substats: [
        { key: 'critRate_', value: 10.5 },
        { key: 'critDMG_', value: 21.0 },
        { key: 'atk_', value: 5.3 },
        { key: 'eleMas', value: 23 },
      ],
    })

    useAppStore.setState({
      locale: 'chs',
      gameNames: getGameNames(),
      artifacts: [sample],
    })

    render(<ArtifactsPage />)

    // 1. Open artifact editor in wide layout and edit level draft from 12 -> 16
    fireEvent.click(screen.getByText('谐律异想断章'))
    expect(screen.getByText('编辑圣遗物')).toBeTruthy()
    const levelInput = screen.getByDisplayValue('12') as HTMLInputElement
    fireEvent.change(levelInput, { target: { value: '16' } })
    expect(levelInput.value).toBe('16')

    // 2. Open Duplicate/Upgraded detector modal on top of the editor
    fireEvent.click(screen.getByRole('button', { name: /重复\/强化体检/ }))
    expect(screen.getByText('圣遗物重复 / 强化升级件体检')).toBeTruthy()

    // 3. First Escape dismisses only DupArtifactsModal, keeping the editor & draft intact
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByText('圣遗物重复 / 强化升级件体检')).toBeNull()
    expect(screen.getByText('编辑圣遗物')).toBeTruthy()
    expect((screen.getByDisplayValue('16') as HTMLInputElement).value).toBe('16')

    // 4. Second Escape closes the underlying artifact editor panel
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByText('编辑圣遗物')).toBeNull()
  })
})


test('bulk deletion remains visually dangerous while the fodder preset stays a non-destructive filter',()=>{
 const sample=makeArt({id:'delete-color',setKey:'GladiatorsFinale',slotKey:'flower',mainStatKey:'hp',substats:[{key:'critRate_',value:3.9},{key:'critDMG_',value:7.8}]})
 useAppStore.setState({locale:'chs',gameNames:getGameNames(),artifacts:[sample]})
 render(<ArtifactsPage/>)
 expect(screen.getByText('一键找狗粮').closest('button')).toHaveClass('text-giao-accent')
 fireEvent.click(screen.getByText('多选模式'))
 fireEvent.click(screen.getByText('角斗士的终幕礼'))
 const deletion=screen.getByRole('button',{name:'批量删除'})
 expect(deletion).toHaveClass('text-giao-negative','border-giao-negative/35')
 expect(deletion).not.toHaveClass('text-giao-accent')
})
