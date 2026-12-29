// Starts the built website. Checking the settings here stops a misconfigured
// server from starting, instead of failing on its first visitor.
import process from 'node:process'

import { readSettings } from './settings.mjs'

readSettings(process.env)
await import('./dist/server/entry.mjs')
