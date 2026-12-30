// A website that has never had an answer about Events or Clubs.
import { afterAll, beforeAll, expect, it } from 'vitest'

import { startPortal, startWebsite } from './servers'

let portal: Awaited<ReturnType<typeof startPortal>>
let website: Awaited<ReturnType<typeof startWebsite>>

beforeAll(async () => {
  portal = await startPortal()
  portal.liveFails = true
  portal.pages.set('home', { title: 'Home', body: '## What is USSTM?' })
  portal.pages.set('events', { title: 'Events', body: '{% events /%}' })
  website = await startWebsite(portal.url)
})

afterAll(() => {
  website.stop()
  portal.stop()
})

it('still serves the Pages', async () => {
  const home = await website.get('/')
  const events = await website.get('/events')

  for (const { status, text } of [home, events]) {
    expect(status).toBe(200)
    expect(text).toContain('Events are unavailable right now.')
  }
  expect(home.text).toContain('href="/clubs">See all clubs</a>')
  expect(home.text).not.toContain('<ul class="clubs">')
})

it('still serves the text around the lists', async () => {
  portal.pages.set('clubs', {
    title: 'Clubs',
    body: '{% clubs /%}\n\n## Start your own\n\nHow to.',
  })
  portal.pages.set('team', {
    title: 'Team',
    body: '{% board /%}\n\n## Committees\n\nSome of them.',
  })

  const clubs = await website.get('/clubs')
  const team = await website.get('/team')

  expect(clubs.status).toBe(200)
  expect(clubs.text).toContain('Clubs are unavailable right now.')
  expect(clubs.text).toContain('How to.')
  expect(team.status).toBe(200)
  expect(team.text).toContain('The board list is unavailable right now.')
  expect(team.text).toContain('Some of them.')
})
