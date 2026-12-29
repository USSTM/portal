// Starts the built website. Checking the settings here stops a misconfigured
// server from starting, instead of failing on its first visitor.
import { log } from 'node:console'
import process from 'node:process'

import { createPreviewServer, createPublicServer } from './listeners.mjs'
import { readSettings } from './settings.mjs'

const { previewPort } = readSettings(process.env)
// The adapter would otherwise start a server of its own.
process.env.ASTRO_NODE_AUTOSTART = 'disabled'
const { handler } = await import('./dist/server/entry.mjs')

const host = process.env.HOST || 'localhost'
const port = Number(process.env.PORT || 4321)
createPublicServer(handler).listen(port, host, () =>
  log(`Website listening on ${host}:${port}`),
)
// Without the setting there is no way to ask for a preview.
if (previewPort)
  createPreviewServer(handler).listen(previewPort, host, () =>
    log(`Previews listening on ${host}:${previewPort}`),
  )
