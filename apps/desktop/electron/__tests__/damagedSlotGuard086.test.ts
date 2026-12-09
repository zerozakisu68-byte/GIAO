// @vitest-environment node
import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'

// main.ts boots Electron, so its wiring is checked from source; the registry behaviour itself is covered in go-bridge.
const main = fs.readFileSync(path.resolve(__dirname, '..', 'main.ts'), 'utf8')

function handlerBody(channel: string): string {
  const start = main.indexOf(`'${channel}'`)
  expect(start, channel).toBeGreaterThan(-1)
  return main.slice(start, start + 900)
}

test('every inventory write goes through the damaged-slot check first', () => {
  const wrapper = main.slice(main.indexOf('function registerInventoryWrite'), main.indexOf('function registerInventoryWrite') + 400)
  expect(wrapper).toMatch(/guardInventoryMutation\(diffOrigins, \(\.\.\.args\) => \{\s*assertActiveSlotReadable\(\)/)
})

test('snapshot, scan, capture and import entries refuse a damaged slot before doing anything', () => {
  for (const channel of ['db:createSnapshot', 'capture:start', 'capture:filter', 'good:computeDiff', 'scanner:start', 'scanner:scanImageFiles']) {
    expect(handlerBody(channel), channel).toContain('assertActiveSlotReadable()')
  }
  const apply = handlerBody('good:applyDiff')
  expect(apply.indexOf('assertActiveSlotReadable()')).toBeLessThan(apply.indexOf("createSnapshot(slotId, 'pre_diff_merge')"))
  const parse = main.slice(main.indexOf('function parseGoodAndComputeDiff'), main.indexOf('function parseGoodAndComputeDiff') + 300)
  expect(parse).toContain('assertActiveSlotReadable()')
})

test('the overview of a damaged slot is read-only and reports the damage', () => {
  const overview = main.slice(main.indexOf('function buildSlotOverview'), main.indexOf('async function minimizeMainWindowForGame'))
  const damagedBranch = overview.slice(overview.indexOf("if (fileStatus.kind !== 'ok')"), overview.indexOf('adoptSharedCharacterDefaults'))
  expect(damagedBranch).toContain('slotDamage:')
  expect(damagedBranch).not.toMatch(/registry\.(openSlot|createSnapshot|saveSlot|getSlotBetaOverlay|adoptSharedCharacterDefaults)\(/)
  // The damaged branch returns before any write-capable step runs.
  expect(overview.indexOf("if (fileStatus.kind !== 'ok')")).toBeLessThan(overview.indexOf('adoptSharedCharacterDefaults'))
})
