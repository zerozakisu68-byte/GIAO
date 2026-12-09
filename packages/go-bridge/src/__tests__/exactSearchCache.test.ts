import { expect, test } from 'vitest'
import { rememberExactSearch } from '../engine/ExactSearchCache'
test('exact search cache bounds entry count and key volume without discarding a valid new result', () => {
  const cache = new Map<string, number>()
  for (let i = 0; i < 40; i++) rememberExactSearch(cache, `key${i}`, i)
  expect(cache.size).toBe(32); expect(cache.has('key0')).toBe(false); expect(cache.get('key39')).toBe(39)
  const small = new Map<string, number>()
  rememberExactSearch(small, 'aaaaaa', 1, 10)
  rememberExactSearch(small, 'bbbbbb', 2, 10)
  expect([...small]).toEqual([['bbbbbb', 2]])
  rememberExactSearch(small, 'oversized-key', 3, 10)
  expect([...small]).toEqual([['bbbbbb', 2]])
})
