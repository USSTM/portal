import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import { CONTACT_TOPICS, readSettings } from '../settings.mjs'

const env = {
  PORTAL_API_URL: 'http://portal-web:3000/',
  WEBSITE_ORIGIN: 'https://usstm.ca',
}

describe('settings', () => {
  it('reads two addresses', () => {
    expect(readSettings(env)).toMatchObject({
      portalApiUrl: 'http://portal-web:3000',
      websiteOrigin: 'https://usstm.ca',
    })
  })

  it('has local defaults only in development', () => {
    expect(readSettings({ PORTAL_PORT: '3005' }, { dev: true })).toMatchObject({
      portalApiUrl: 'http://localhost:3005',
      websiteOrigin: 'http://localhost:4321',
    })
    expect(() => readSettings({})).toThrow('PORTAL_API_URL is required')
  })

  it('has no preview listener unless a port is set', () => {
    expect(readSettings(env).previewPort).toBeNull()
    expect(readSettings({ ...env, PREVIEW_PORT: '' }).previewPort).toBeNull()
    expect(readSettings({ ...env, PREVIEW_PORT: '4331' }).previewPort).toBe(
      4331,
    )
    expect(readSettings({}, { dev: true }).previewPort).toBe(4331)
  })

  it.each(['0', '65536', 'yes', '-1', '43.1'])(
    'rejects the preview port %s',
    (value) => {
      expect(() => readSettings({ ...env, PREVIEW_PORT: value })).toThrow(
        'PREVIEW_PORT must be a port number',
      )
    },
  )

  it('keeps the preview port apart from the public one', () => {
    expect(() =>
      readSettings({ ...env, PORT: '80', PREVIEW_PORT: '80' }),
    ).toThrow('PREVIEW_PORT must not be the public PORT')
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

  const serve = (env: Record<string, string>) =>
    spawnSync(process.execPath, ['server.mjs'], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: { PATH: process.env.PATH, ...env },
      encoding: 'utf8',
      timeout: 10_000,
    })

  it('stops the server from starting when one is missing', () => {
    const result = serve({})

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('PORTAL_API_URL is required')
  })

  it('stops the server from starting with half the mail settings', () => {
    const result = serve({ ...env, POSTMARK_SERVER_TOKEN: 'test-token' })

    expect(result.status).toBe(1)
    expect(result.stderr).toContain(
      'Missing: CONTACT_FROM_EMAIL, CONTACT_RECIPIENTS',
    )
    expect(result.stderr).not.toContain('test-token')
  })
})

describe('mail settings', () => {
  const recipients = Object.fromEntries(
    CONTACT_TOPICS.map(([topic]) => [topic, 'team@example.com']),
  )
  const mail = {
    ...env,
    POSTMARK_SERVER_TOKEN: 'test-token',
    CONTACT_FROM_EMAIL: 'website@example.com',
    CONTACT_RECIPIENTS: JSON.stringify(recipients),
  }

  it('may all be left out, which turns the form off', () => {
    expect(readSettings(env).mail).toBeNull()
    expect(readSettings({ ...env, POSTMARK_SERVER_TOKEN: '' }).mail).toBeNull()
  })

  it('send through Postmark', () => {
    expect(readSettings(mail).mail).toEqual({
      dryRun: false,
      token: 'test-token',
      from: 'website@example.com',
      recipients,
      apiUrl: 'https://api.postmarkapp.com',
    })
  })

  it('send nothing in development without a token', () => {
    expect(readSettings({}, { dev: true }).mail).toEqual({ dryRun: true })
    expect(
      readSettings({ ...mail, POSTMARK_SERVER_TOKEN: '' }, { dev: true }).mail,
    ).toEqual({ dryRun: true })
  })

  it.each([
    'POSTMARK_SERVER_TOKEN',
    'CONTACT_FROM_EMAIL',
    'CONTACT_RECIPIENTS',
  ])('need %s when the others are set', (name) => {
    expect(() => readSettings({ ...mail, [name]: '' })).toThrow(
      `Missing: ${name}`,
    )
  })

  const without = { ...recipients }
  delete without['Equity Request']

  it.each([
    ['CONTACT_FROM_EMAIL', 'not an address'],
    ['CONTACT_FROM_EMAIL', 'a@example.com,b@example.com'],
    ['CONTACT_PUBLIC_EMAIL', 'nobody'],
    ['CONTACT_RECIPIENTS', 'team@example.com'],
    ['CONTACT_RECIPIENTS', '[]'],
    ['CONTACT_RECIPIENTS', JSON.stringify(without)],
    [
      'CONTACT_RECIPIENTS',
      JSON.stringify({ ...recipients, 'Other Request': 'a@example.com' }),
    ],
    [
      'CONTACT_RECIPIENTS',
      JSON.stringify({ ...recipients, 'Equity Request': 'a@b.ca,c@d.ca' }),
    ],
    ['TRUSTED_PROXIES', 'caddy'],
    ['TRUSTED_PROXIES', '0.0.0.0/0'],
    ['TRUSTED_PROXIES', '10.0.0.0/'],
    ['TRUSTED_PROXIES', '10.0.0.0/33'],
  ])('reject %s as %s', (name, value) => {
    expect(() => readSettings({ ...mail, [name]: value })).toThrow(name)
  })

  it.each([
    'https://api.example.com',
    'http://api.example.com',
    'http://127.0.0.1.example.com',
    'http://127.0.0.1@example.com',
    'https://127.0.0.1:1',
  ])('never send the token to %s', (value) => {
    expect(() =>
      readSettings({ ...mail, POSTMARK_TEST_API_URL: value }),
    ).toThrow('only for tests')
  })
})

describe('where academic feedback goes', () => {
  const site = {
    PORTAL_API_URL: 'http://portal:3000',
    WEBSITE_ORIGIN: 'https://usstm.ca',
  }
  const real = readSettings(site).feedback.url

  it('is Apps Script, except in development', () => {
    expect(readSettings(site).feedback).toEqual({ dryRun: false, url: real })
    expect(real).toMatch(/^https:\/\/script\.google\.com\/macros\/s\//)
    expect(readSettings({}, { dev: true }).feedback.dryRun).toBe(true)
  })

  it.each([false, true])('can be a fake on this machine (dev: %s)', (dev) => {
    const env = { ...site, FEEDBACK_TEST_SCRIPT_URL: 'http://127.0.0.1:9' }
    expect(readSettings(env, { dev }).feedback).toEqual({
      dryRun: false,
      url: `http://127.0.0.1:9${new URL(real).pathname}`,
    })
  })

  it.each([
    'https://example.com',
    'http://example.com',
    'http://127.0.0.1.example.com',
    'http://127.0.0.1@example.com',
    'https://127.0.0.1:1',
    'http://127.0.0.1:9/path',
  ])('never %s', (value) => {
    expect(() =>
      readSettings({ ...site, FEEDBACK_TEST_SCRIPT_URL: value }),
    ).toThrow('only for tests')
  })
})
