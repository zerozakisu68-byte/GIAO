/// <reference types="vite/client" />
import type { GiaoApi } from '../electron/types'

declare global {
  interface Window {
    giao: GiaoApi
  }
}

export {}
