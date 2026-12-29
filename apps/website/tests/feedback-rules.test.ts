// What is not reachable through the built website: where replies may be
// fetched from, and development. `fetch` is replaced: nothing is sent.
import type { AstroGlobal } from 'astro'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { readSettings } from '../settings.mjs'
import { relay } from '../src/lib/feedback/relay'
import { answers, fixture, PRIVATE } from './feedback-helpers'

afterEach(() => vi.restoreAllMocks())

const script = readSettings(
  { PORTAL_API_URL: 'http://a', WEBSITE_ORIGIN: 'http://b' },
  {},
).feedback

describe('the Apps Script address', () => {
  it('is the old form’s', () => {
    expect(script).toEqual({ dryRun: false, url: fixture.action })
  })

  it.each([
    ['https://script.googleusercontent.com/macros/echo?k=1', true],
    ['http://script.googleusercontent.com/macros/echo', false],
    ['https://script.googleusercontent.com:444/macros/echo', false],
    ['https://user@script.googleusercontent.com/macros/echo', false],
    ['https://script.googleusercontent.com.example.com/', false],
    ['https://accounts.google.com/ServiceLogin', false],
    ['http://127.0.0.1:9/reply', false],
    ['/macros/echo', false],
    [null, false],
  ])('follows a redirect to %s: %s', async (location, followed) => {
    const requests: Array<[string, RequestInit]> = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      requests.push([String(url), init!])
      return requests.length === 1
        ? new Response(null, {
            status: 302,
            headers: location ? { Location: location } : {},
          })
        : new Response('{"result":"success"}')
    })

    const outcome = await relay(answers(), script.url, () => {})

    expect(outcome).toBe(followed ? 'sent' : 'unconfirmed')
    expect(requests).toHaveLength(followed ? 2 : 1)
    expect(requests[0][0]).toBe(fixture.action)
    for (const [, init] of requests) expect(init.redirect).toBe('manual')
    if (followed) {
      expect(requests[1][0]).toBe(location)
      expect(requests[1][1].method).toBeUndefined()
      expect(requests[1][1].body).toBeUndefined()
    }
  })
})

describe('in development', () => {
  it('sends nothing, and logs no content', async () => {
    const logged: Array<string> = []
    for (const method of ['info', 'warn'] as const)
      vi.spyOn(console, method).mockImplementation((text) => {
        logged.push(String(text))
      })
    const sent = vi.spyOn(globalThis, 'fetch')
    vi.stubEnv('FEEDBACK_TEST_SCRIPT_URL', '')
    const { postFeedback } = await import('../src/lib/feedback/handle')

    const answer = await postFeedback({
      clientAddress: '127.0.0.1',
      redirect: (url: string) => new Response(null, { headers: { url } }),
      request: new Request('http://localhost/', {
        method: 'POST',
        body: new URLSearchParams(answers()),
      }),
    } as unknown as AstroGlobal)

    expect(answer).toBeInstanceOf(Response)
    expect(sent).not.toHaveBeenCalled()
    expect(logged).toHaveLength(1)
    expect(logged[0]).toContain('would have been sent')
    for (const secret of PRIVATE) expect(logged[0]).not.toContain(secret)
    vi.unstubAllEnvs()
  })
})
