import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import { readSettings } from '../settings.mjs'

const env = {
  PORTAL_API_URL: 'http://portal-web:3000/',
  WEBSITE_ORIGIN: 'https://usstm.ca',
}

describe('settings', () => {
  it('reads two addresses', () => {
    expect(readSettings(env)).toEqual({
      portalApiUrl: 'http://portal-web:3000',
      websiteOrigin: 'https://usstm.ca',
    })
  })

  it('has local defaults only in development', () => {
    expect(readSettings({ PORTAL_PORT: '3005' }, { dev: true })).toEqual({
      portalApiUrl: 'http://localhost:3005',
      websiteOrigin: 'http://localhost:4321',
    })
    expect(() => readSettings({})).toThrow('PORTAL_API_URL is required')
  })

  it.each([
    'usstm.ca',
    'ftp://usstm.ca',
    'https://usstm.ca/site',
    'https://usstm.ca?x=1',
    'https://user:secret@usstm.ca',
  ])('rejects %s', (value) => {
    expect(() => readSettings({ ...env, WEBSITE_ORIGIN: value })).toThrow(
      'WEBSITE_ORIGIN must be an address',
    )
  })

  it('stops the server from starting when one is missing', () => {
    const result = spawnSync(process.execPath, ['server.mjs'], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: { PATH: process.env.PATH },
      encoding: 'utf8',
      timeout: 10_000,
    })

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('PORTAL_API_URL is required')
  })
})
