import { join } from 'node:path'
import process from 'node:process'
import { URL, fileURLToPath } from 'node:url'

import node from '@astrojs/node'
import { defineConfig, passthroughImageService } from 'astro/config'
import { config as loadDotenv } from 'dotenv'

import { readSettings } from './settings.mjs'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))

/**
 * Bundles every dependency into the built server, so that `dist`, `server.mjs`,
 * and `settings.mjs` run on their own, without `node_modules`.
 */
const selfContainedBuild = {
  name: 'self-contained-build',
  hooks: {
    'astro:config:setup': ({ command, updateConfig }) => {
      if (command === 'build')
        updateConfig({ vite: { ssr: { noExternal: true } } })
    },
  },
}

/** `pnpm dev` reads the repository's environment files, like the Portal. */
const localEnvironment = {
  name: 'local-environment',
  hooks: {
    'astro:config:setup': ({ command }) => {
      if (command !== 'dev') return
      loadDotenv({
        path: [join(repoRoot, '.env.local'), join(repoRoot, '.env')],
        quiet: true,
      })
      readSettings(process.env, { dev: true })
    },
  },
}

export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  integrations: [localEnvironment, selfContainedBuild],
  devToolbar: { enabled: false },
  // Page images are shown as written, so no image processing is needed.
  image: { service: passthroughImageService() },
  // Keep styles and fonts in files, for a strict content security policy.
  build: { inlineStylesheets: 'never' },
  vite: { build: { assetsInlineLimit: 0 } },
})
