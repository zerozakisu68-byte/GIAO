import { expect, test } from 'vitest'
import { investmentThreadCount } from '../investmentThreads'

test('investment threads keep a floor of four on a busy machine and grow with free memory', () => {
  const base = { cpus: 32, limit: 8, perThreadMb: 300 }
  expect(investmentThreadCount({ ...base, freeMb: 1900 })).toBe(4)
  expect(investmentThreadCount({ ...base, freeMb: 200 })).toBe(4)
  expect(investmentThreadCount({ ...base, freeMb: 2568 })).toBe(6)
  expect(investmentThreadCount({ ...base, freeMb: 64000 })).toBe(8)
  // The user's limit and the core count always win.
  expect(investmentThreadCount({ ...base, limit: 2, freeMb: 64000 })).toBe(2)
  expect(investmentThreadCount({ ...base, limit: 1, freeMb: 200 })).toBe(1)
  expect(investmentThreadCount({ ...base, cpus: 3, freeMb: 200 })).toBe(3)
})
