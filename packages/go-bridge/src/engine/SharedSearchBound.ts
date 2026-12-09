/** One buffer per search problem. Publish only lower bounds proved by feasible builds. */
export function createSharedSearchBound(): SharedArrayBuffer {
  const buffer = new SharedArrayBuffer(8)
  new Float64Array(buffer)[0] = -Infinity
  return buffer
}
export function readSharedSearchBound(buffer: SharedArrayBuffer): number {
  const bits = Atomics.load(new BigInt64Array(buffer), 0)
  const scratch = new ArrayBuffer(8)
  new BigInt64Array(scratch)[0] = bits
  return new Float64Array(scratch)[0]!
}
export function publishSharedSearchBound(buffer: SharedArrayBuffer, score: number): void {
  if (!Number.isFinite(score)) return
  // Keep numerical rounding at branch boundaries on the conservative side.
  const lower = score - Math.max(1e-7, Math.abs(score) * 1e-12)
  const view = new BigInt64Array(buffer), scratch = new ArrayBuffer(8)
  const floats = new Float64Array(scratch), bits = new BigInt64Array(scratch)
  floats[0] = lower
  const next = bits[0]!
  for (;;) {
    const previous = Atomics.load(view, 0)
    bits[0] = previous
    if (floats[0]! >= lower) return
    if (Atomics.compareExchange(view, 0, previous, next) === previous) return
  }
}

/** Only distinct, feasible builds from one search problem may enter this list. */
export function uniqueSearchBuilds<T extends { ids: readonly (string | number)[]; value: number }>(builds: readonly T[]): T[] {
  const found = new Map<string, T>()
  for (const build of builds) {
    if (!Number.isFinite(build.value)) continue
    const key = JSON.stringify(build.ids), previous = found.get(key)
    if (!previous || build.value > previous.value) found.set(key, build)
  }
  return [...found.values()].sort((a, b) => b.value - a.value)
}
export function publishTopNSearchBound(buffer: SharedArrayBuffer, builds: readonly { ids: readonly (string | number)[]; value: number }[], n: number): void {
  if (!Number.isInteger(n) || n < 1) return
  const sorted = uniqueSearchBuilds(builds)
  if (sorted.length >= n) publishSharedSearchBound(buffer, sorted[n - 1]!.value)
}
export function needsReferenceTieOrder(builds: readonly { ids: readonly (string | number)[]; value: number }[], n: number): boolean {
  const sorted = uniqueSearchBuilds(builds)
  for (let i = 0; i < Math.min(n, sorted.length - 1); i++) {
    const a = sorted[i]!.value, b = sorted[i + 1]!.value
    if (Math.abs(a - b) <= Math.max(1e-7, Math.abs(a) * 1e-12)) return true
  }
  return false
}

/** Conservative objective floor from an already-known Top-N frontier for tie re-runs. */
export function referenceRerunMinimum(
  baseMinimum: readonly number[],
  builds: readonly { ids: readonly (string | number)[]; value: number }[],
  n: number,
): number[] {
  const sorted = uniqueSearchBuilds(builds)
  const nth = sorted[Math.min(Math.max(1, n), sorted.length) - 1]
  if (!nth || !Number.isFinite(nth.value)) return [...baseMinimum]
  const lower = nth.value - Math.max(1e-7, Math.abs(nth.value) * 1e-12)
  const next = [...baseMinimum]
  next[0] = Math.max(next[0] ?? Number.NEGATIVE_INFINITY, lower)
  return next
}
