// The contact form with no trusted proxy, and with no mail settings.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { FIELDS, mailEnv, post, startPostmark } from './contact-helpers'
import { startPortal, startWebsite } from './servers'

let portal: Awaited<ReturnType<typeof startPortal>>
let website: Awaited<ReturnType<typeof startWebsite>>
let postmark: Awaited<ReturnType<typeof startPostmark>>
const warnings: Array<string> = []

beforeAll(async () => {
  vi.spyOn(console, 'warn').mockImplementation((text) => {
    warnings.push(String(text))
  })
  portal = await startPortal()
  postmark = await startPostmark()
  portal.pages.set('contact', {
    title: 'Contact',
    body: '{% contact-form /%}',
  })
  website = await startWebsite(portal.url, mailEnv(postmark.url))
})

afterAll(() => {
  website.stop()
  portal.stop()
  postmark.stop()
  vi.restoreAllMocks()
})

describe('without a trusted proxy', () => {
  it('cannot be fooled by X-Forwarded-For, and says so once', async () => {
    const statuses = []
    for (let n = 1; n <= 7; n += 1) {
      const answer = await post(
        website,
        { ...FIELDS, subject: `Number ${n}` },
        { 'X-Forwarded-For': `198.51.100.${n}` },
      )
      statuses.push(answer.status)
    }

    expect(statuses).toEqual([303, 303, 303, 303, 303, 429, 429])
    expect(postmark.sent).toHaveLength(5)
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('TRUSTED_PROXIES')
    expect(warnings[0]).not.toContain('198.51.100')
  })
})
