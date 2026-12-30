// Nitro's dependency tracing does not follow sharp's runtime `require` of its
// platform packages (@img/sharp-<platform> and libvips), so the build output
// would start without them. Copy whichever ones pnpm installed for the platform
// doing the build.

import { cpSync, existsSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const portalDirectory = fileURLToPath(new URL('..', import.meta.url))
const sharpDirectory = realpathSync(join(portalDirectory, 'node_modules/sharp'))
const modules = dirname(sharpDirectory)
const { optionalDependencies } = JSON.parse(
  readFileSync(join(sharpDirectory, 'package.json'), 'utf8'),
)

const installed = Object.keys(optionalDependencies).filter((name) =>
  existsSync(join(modules, name)),
)
for (const name of installed) {
  cpSync(
    join(modules, name),
    join(portalDirectory, '.output/server/node_modules', name),
    { dereference: true, recursive: true },
  )
}

if (!installed.some((name) => /^@img\/sharp-(?!libvips)/.test(name))) {
  console.error('copy-sharp-binaries: no sharp platform package is installed.')
  process.exit(1)
}
console.log(`copy-sharp-binaries: copied ${installed.join(', ')}.`)
