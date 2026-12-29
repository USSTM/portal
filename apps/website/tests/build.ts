// Builds the website once, apart from `dist` so that `pnpm build` can run at
// the same time.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export default function build() {
  const root = fileURLToPath(new URL('..', import.meta.url))
  execFileSync(
    process.execPath,
    ['node_modules/astro/bin/astro.mjs', 'build', '--outDir', '.test-dist'],
    {
      cwd: root,
      // Vitest's NODE_ENV would otherwise make a development build.
      env: {
        ...process.env,
        NODE_ENV: 'production',
        ASTRO_TELEMETRY_DISABLED: '1',
      },
      stdio: ['ignore', 'ignore', 'inherit'],
    },
  )
}
