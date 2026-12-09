/** Memory kept free for the rest of the system before sizing investment threads by free memory. */
export const INVESTMENT_MEMORY_RESERVE_MB = 768
/** Threads every run may use (within the core count and the user's limit) however little memory is free. */
export const INVESTMENT_MIN_THREADS = 4

/**
 * Investment thread count. Free memory on a busy desktop is often only 2-3 GB while the OS can
 * still trim other processes, and one thread made large runs ~3x slower than four; measured
 * threads stay near 300-550 MB each and every thread has its own heap cap. So memory only adds
 * threads above a small floor, never takes the run below it.
 */
export function investmentThreadCount(options: { cpus: number; limit: number; freeMb: number; perThreadMb: number }): number {
  const ceiling = Math.max(1, Math.min(8, options.cpus, options.limit))
  const byMemory = Math.floor((options.freeMb - INVESTMENT_MEMORY_RESERVE_MB) / options.perThreadMb)
  return Math.max(1, Math.min(ceiling, Math.max(INVESTMENT_MIN_THREADS, byMemory)))
}
