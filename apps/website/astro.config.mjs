import { join } from 'node:path'
import process from 'node:process'
import { URL, fileURLToPath } from 'node:url'

import node from '@astrojs/node'
import { defineConfig, passthroughImageService } from 'astro/config'
import { config as loadDotenv } from 'dotenv'

import { createPreviewServer } from './listeners.mjs'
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

/**
 * `pnpm dev` reads the repository's environment files, like the Portal, and
 * stands in for `server.mjs` and the Portal's file storage.
 */
let settings
const localEnvironment = {
  name: 'local-environment',
  hooks: {
    'astro:config:setup': ({ command, updateConfig }) => {
      if (command !== 'dev') return
      loadDotenv({
        path: [join(repoRoot, '.env.local'), join(repoRoot, '.env')],
        quiet: true,
      })
      settings = readSettings(process.env, { dev: true })
      // Without S3, uploads are files that the Portal serves at this path.
      updateConfig({
        vite: {
          server: { proxy: { '/local-files': settings.portalApiUrl } },
        },
      })
    },
    'astro:server:setup': ({ server, logger }) => {
      // The preview's frame has no origin, so to the dev server its fonts, photo,
      // and uploaded files come from another site, which it refuses. Let those
      // through. This goes first once Astro has added its own middleware.
      server.httpServer?.once('listening', () =>
        server.middlewares.stack.unshift({
          route: '',
          handle: (request, response, next) => {
            if (
              /^\/local-files\/|\.(woff2?|avif)($|\?)/.test(request.url ?? '')
            ) {
              response.setHeader('Access-Control-Allow-Origin', '*')
              delete request.headers['sec-fetch-site']
            }
            next()
          },
        }),
      )
      const preview = createPreviewServer(server.middlewares)
      preview.on('error', (error) =>
        logger.warn(`Previews are unavailable: ${error.message}`),
      )
      preview.listen(settings.previewPort, '127.0.0.1')
      server.httpServer?.once('close', () => preview.close())
    },
  },
}

export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  integrations: [localEnvironment, selfContainedBuild],
  devToolbar: { enabled: false },
  // `src/middleware.ts` refuses cross-site posts, and works behind a proxy.
  security: { checkOrigin: false },
  // Page images are shown as written, so no image processing is needed.
  image: { service: passthroughImageService() },
  // Keep styles and fonts in files, for a strict content security policy.
  build: { inlineStylesheets: 'never' },
  vite: { build: { assetsInlineLimit: 0 } },
})
