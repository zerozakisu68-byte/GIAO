import path from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { createGoAliases } from '../../packages/go-bridge/goAliases.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..', '..')

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@giao/go-bridge': path.resolve(repoRoot, 'packages/go-bridge/src/index.ts'),
      ...createGoAliases(repoRoot),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/__tests__/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'electron/**/*.test.ts'],
    testTimeout: 30000,
  },
})
