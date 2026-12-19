import { defineConfig } from 'vitest/config'
import { TEST_ENV } from './tests/test-env.js'

export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: './tests/global-setup.ts',
    setupFiles: ['./tests/setup.ts'],
    fileParallelism: false,
    env: TEST_ENV,
  },
})
