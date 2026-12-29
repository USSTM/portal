// The contact form on a website with no mail settings.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { FIELDS, post } from './contact-helpers'
import { startPortal, startWebsite } from './servers'

let portal: Awaited<ReturnType<typeof startPortal>>
let website: Awaited<ReturnType<typeof startWebsite>>

beforeAll(async () => {
  portal = await startPortal()
  portal.pages.set('contact', {
    title: 'Contact',
    body: 'Say hello.\n\n{% contact-form /%}',
  })
  website = await startWebsite(portal.url)
})

afterAll(() => {
  website.stop()
  portal.stop()
})

describe('without mail settings', () => {
  it('serves the Page, and says to email instead', async () => {
    const { status, text } = await website.get('/contact')

    expect(status).toBe(200)
    expect(text).toContain('Say hello.')
    expect(text).toContain('The contact form is unavailable right now.')
    expect(text).toMatch(/href="mailto:[^"@]+@[^"]+"/)
    expect(text).not.toContain('<form')
  })

  it('keeps the text of a form that was already open', async () => {
    const answer = await post(website, FIELDS)

    expect(answer.status).toBe(503)
    expect(answer.text).toContain('The contact form is unavailable right now.')
    expect(answer.text).toContain(FIELDS.message)
  })
})
