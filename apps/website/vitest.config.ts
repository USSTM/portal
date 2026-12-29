import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // The HTTP tests run against a real build.
    globalSetup: ['./tests/build.ts'],
  },
})
