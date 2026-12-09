import React, { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { getGameNames } from '@giao/go-bridge'
import { TeamBuffStudio, type TeamMemberState } from '../components/optimizer/TeamBuffStudio'
afterEach(cleanup)
const member: TeamMemberState = { charKey:'Sandrone',level:90,ascension:6,constellation:0,talentAuto:10,talentSkill:10,talentBurst:10,weaponKey:'FavoniusGreatsword',weaponLevel:90,refinement:1,set4:'',useDbEquipment:true }
function Harness({ eligible=true }) {
  const [values,setValues]=useState<Record<string,number|string>>({})
  return <TeamBuffStudio locale="chs" gameNames={getGameNames()} condCatalog={null} focusedSlot={0} focusedMember={eligible?member:{...member,charKey:'Diluc'}} activeMainSets={[]} teammateSlots={[]} condValues={values} buffImpacts={{}} customBuffs={{}} onCondChange={(key,value)=>setValues(prev=>({...prev,[key]:value}))} onCustomBuffChange={vi.fn()} onFocusSlot={vi.fn()} onPickSlotChar={vi.fn()} onRemoveSlot={vi.fn()} onUpdateSlot={vi.fn()} onPickSlotWeapon={vi.fn()} onSyncSlotFromDb={vi.fn()} />
}
test('resonance area lets the user manually enable field and select 0–12 layers with immediate effects', () => {
  render(<Harness />)
  const stacks=screen.getByLabelText('星辉领域层数')
  expect(stacks).toBeDisabled()
  fireEvent.click(screen.getByLabelText('处于星辉领域'))
  expect(stacks).toBeEnabled()
  expect(screen.getByText(/当前生效（仅场上角色）/)).toHaveTextContent('星超导倍率 +0% · 冰伤 +20% · 雷伤 +20%')
  fireEvent.change(stacks,{target:{value:'12'}})
  expect(screen.getByText(/当前生效（仅场上角色）/)).toHaveTextContent('星超导倍率 +100% · 冰伤 +40% · 雷伤 +40%')
  fireEvent.click(screen.getByLabelText('处于星辉领域'))
  expect(screen.queryByText(/当前生效（仅场上角色）/)).toBeNull()
  expect(stacks).toHaveValue('12')
})
test('field control is hidden without a character capable of stellarconduct', () => {
  render(<Harness eligible={false} />)
  expect(screen.queryByLabelText('处于星辉领域')).toBeNull()
})

test('team with Anastasya A4 displays automatic +1 effective stack capped at 12', () => {
  function AnaHarness() {
    const [values, setValues] = useState<Record<string, number | string>>({
      'all:reaction:polestarActive': 1,
      'all:reaction:polestarStacks': 6,
    })
    return (
      <TeamBuffStudio
        locale="chs"
        gameNames={getGameNames()}
        condCatalog={null}
        focusedSlot={0}
        focusedMember={member}
        activeMainSets={[]}
        teammateSlots={[
          {
            slotIdx: 1,
            displayNumber: 1,
            member: { ...member, charKey: 'Anastasya' as TeamMemberState['charKey'], ascension: 6 },
            dbArtCount: 0,
          },
        ]}
        condValues={values}
        buffImpacts={{}}
        customBuffs={{}}
        onCondChange={(key, value) => setValues((prev) => ({ ...prev, [key]: value }))}
        onCustomBuffChange={vi.fn()}
        onFocusSlot={vi.fn()}
        onPickSlotChar={vi.fn()}
        onRemoveSlot={vi.fn()}
        onUpdateSlot={vi.fn()}
        onPickSlotWeapon={vi.fn()}
        onSyncSlotFromDb={vi.fn()}
      />
    )
  }
  render(<AnaHarness />)
  const readout = screen.getByText(/当前生效（仅场上角色）/)
  expect(readout).toHaveTextContent('星超导倍率 +75% · 冰伤 +35% · 雷伤 +35%')
  expect(readout).toHaveTextContent('含安娜丝塔夏 A4 +1 → 有效 7/12 层')
  fireEvent.change(screen.getByLabelText('星辉领域层数'), { target: { value: '12' } })
  expect(readout).toHaveTextContent('星超导倍率 +100% · 冰伤 +40% · 雷伤 +40%')
  expect(readout).toHaveTextContent('已达 12 层上限')
})
