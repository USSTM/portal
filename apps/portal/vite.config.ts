import { defineConfig, loadEnv } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import { fileURLToPath } from 'node:url'

import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { nitro } from 'nitro/vite'

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))

const config = defineConfig(({ mode }) => {
  const environment = loadEnv(mode, repoRoot, '')
  for (const [name, value] of Object.entries(environment)) {
    process.env[name] ??= value
  }

  return {
    envDir: repoRoot,
    resolve: { tsconfigPaths: true },
    ssr: { external: ['pg', 'sharp', '@aws-sdk/client-s3'] },
    server: {
      proxy: {
        '/auth': {
          target: `http://127.0.0.1:${process.env.AUTH_PORT ?? '3001'}`,
          bypass(request) {
            return request.method === 'POST' &&
              request.url?.startsWith('/auth/logout')
              ? request.url
              : undefined
          },
        },
      },
    },
    plugins: [
      tanstackStart(),
      nitro({
        config: {
          plugins: ['./server/request-logging.ts'],
          handlers: [
            {
              route: '/room-b/display',
              handler: './server/room-b-display-page.ts',
            },
            {
              route: '/api/v1/room-b/display',
              handler: './server/room-b-display.ts',
            },
            {
              route: '/health/live',
              method: 'GET',
              handler: './server/health-live.ts',
            },
            {
              route: '/health/ready',
              method: 'GET',
              handler: './server/health-ready.ts',
            },
            {
              route: '/api/v1/events',
              handler: './server/public-events.ts',
            },
            {
              route: '/api/v1/clubs',
              handler: './server/public-clubs.ts',
            },
            {
              route: '/api/v1/board',
              handler: './server/public-board.ts',
            },
            {
              route: '/api/v1/pages',
              handler: './server/public-pages.ts',
            },
            {
              route: '/api/v1/pages/**',
              handler: './server/public-pages.ts',
            },
            {
              route: '/api/uploads',
              handler: './server/uploads.ts',
            },
            {
              route: '/local-files/**',
              method: 'GET',
              handler: './server/local-files.ts',
            },
            {
              route: '/auth/logout',
              method: 'POST',
              handler: './server/logout.ts',
            },
          ],
        },
      }),
      tailwindcss(),
      viteReact(),
    ],
  }
})

export default config
