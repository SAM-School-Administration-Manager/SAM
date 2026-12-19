import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'
import { clearTokens } from '../lib/tokenStore'

if (!window.scrollTo || typeof window.scrollTo !== 'function') {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
}

afterEach(() => {
  cleanup()
  clearTokens()
  window.localStorage.clear()
})
