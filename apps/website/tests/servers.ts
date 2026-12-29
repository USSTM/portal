// The built website, talking to a fake Portal, both over real HTTP.
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { ServerResponse } from 'node:http'

import { createPreviewServer, createPublicServer } from '../listeners.mjs'
import type { PublicEvent } from '../src/lib/events'
import type { BoardMember, PublicClub } from '../src/lib/portal'

export const ORIGIN = 'https://usstm.example'

export interface FakePage {
  title: string
  description?: string
  body?: string
  navigation?: 'hidden' | 'top_level' | 'about'
}

/** An Event as the Portal's API gives it. */
export function fakeEvent(
  id: string,
  startAt: string,
  endAt: string,
  extra: Partial<PublicEvent> = {},
): PublicEvent {
  return {
    id,
    title: id,
    description: 'Come along.',
    location: 'KHE 127',
    address: '350 Victoria Street',
    startAt,
    endAt,
    owningClub: fakeClubName('USSTM'),
    organizingClubs: [],
    ...extra,
  }
}

export const fakeClubName = (name: string) => ({
  shortName: name,
  fullName: name,
})

export function fakeClub(
  name: string,
  logoUrl: string | null = null,
  extra: Partial<PublicClub> = {},
): PublicClub {
  return {
    id: name,
    ...fakeClubName(name),
    type: 'student_group',
    description: null,
    instagramUrl: null,
    linkUrl: null,
    publicEmail: null,
    logoUrl,
    ...extra,
  }
}

export function fakeBoardMember(
  name: string,
  extra: Partial<BoardMember> = {},
): BoardMember {
  return {
    name,
    position: 'Director',
    group: 'director',
    photoUrl: null,
    publicEmail: null,
    ...extra,
  }
}

type Failure = 'error' | 'network' | 'timeout' | 'html' | 'shape'

async function listen(server: Server) {
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}

export async function startPortal() {
  const pages = new Map<string, FakePage>()
  const requests: Array<string> = []
  const portal = {
    pages,
    requests,
    events: [] as Array<PublicEvent>,
    clubs: [] as Array<PublicClub>,
    boardMembers: [] as Array<BoardMember>,
    /** Only the lists of Events, Clubs, and Board Members fail. */
    liveFails: false,
    /** Applies to every request until set back to `undefined`. */
    failure: undefined as Failure | undefined,
    /** Only the list of Pages fails. */
    listFails: false,
    url: '',
    count: (path: string) => requests.filter((url) => url === path).length,
    stop: () => {
      server.closeAllConnections()
      server.close()
    },
  }

  function answer(request: IncomingMessage, response: ServerResponse) {
    const url = request.url!
    requests.push(url)
    const send = (status: number, body: string) => {
      response.writeHead(status, { 'Content-Type': 'application/json' })
      response.end(body)
    }
    if (portal.failure === 'timeout') return
    if (portal.failure === 'network') return void request.socket.destroy()
    if (portal.failure === 'error') return send(500, '{}')
    if (portal.failure === 'html') return send(200, '<html>Oops</html>')
    if (portal.failure === 'shape') return send(200, '{"page":{}}')

    const live = {
      '/api/v1/events': 'events',
      '/api/v1/clubs': 'clubs',
      '/api/v1/board': 'boardMembers',
    } as const
    if (url in live) {
      if (portal.liveFails) return send(500, '{}')
      const name = live[url as keyof typeof live]
      return send(200, JSON.stringify({ [name]: portal[name] }))
    }
    if (url === '/api/v1/pages') {
      if (portal.listFails) return send(500, '{}')
      const listed = [...pages].map(([slug, page]) => ({
        slug,
        title: page.title,
        description: page.description ?? 'About this.',
        navigation: page.navigation ?? 'hidden',
        navigationOrder: 0,
      }))
      return send(200, JSON.stringify({ pages: listed }))
    }
    const slug = url.replace('/api/v1/pages/', '')
    const page = pages.get(slug)
    if (!page) return send(404, '{"error":{"code":"not_found"}}')
    send(
      200,
      JSON.stringify({
        page: {
          slug,
          title: page.title,
          description: page.description ?? 'About this.',
          body: page.body ?? '',
          updatedAt: '2026-12-28T17:00:00.000Z',
        },
      }),
    )
  }

  const server = createServer(answer)
  portal.url = await listen(server)
  return portal
}

/** Starts the build from `tests/build.ts`. Once per test file. */
export async function startWebsite(
  portalApiUrl: string,
  env: Record<string, string> = {},
) {
  // Nothing about mail may come from the shell that runs the tests.
  for (const name of [
    'POSTMARK_SERVER_TOKEN',
    'CONTACT_FROM_EMAIL',
    'CONTACT_RECIPIENTS',
    'CONTACT_PUBLIC_EMAIL',
    'POSTMARK_TEST_API_URL',
    'TRUSTED_PROXIES',
  ])
    delete process.env[name]
  Object.assign(process.env, {
    ASTRO_NODE_AUTOSTART: 'disabled',
    PORTAL_API_URL: portalApiUrl,
    WEBSITE_ORIGIN: ORIGIN,
    // No test may reach the real Apps Script. Nothing listens here.
    FEEDBACK_TEST_SCRIPT_URL: 'http://127.0.0.1:9',
    ...env,
  })
  const entry = new URL('../.test-dist/server/entry.mjs', import.meta.url)
  const { handler } = await import(/* @vite-ignore */ entry.href)
  const server = createPublicServer(handler)
  const url = await listen(server)
  const previews = createPreviewServer(handler)
  const previewUrl = await listen(previews)

  async function internal(path: string, init: RequestInit) {
    const response = await fetch(`${previewUrl}${path}`, init)
    return {
      status: response.status,
      headers: response.headers,
      text: await response.text(),
    }
  }

  return {
    internal,
    /** As the Portal asks for one. */
    preview: (input: unknown) =>
      internal('/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    async send(path: string, init: RequestInit) {
      const response = await fetch(`${url}${path}`, {
        redirect: 'manual',
        ...init,
      })
      return {
        status: response.status,
        headers: response.headers,
        text: await response.text(),
      }
    },
    async get(path: string) {
      const response = await fetch(`${url}${path}`, { redirect: 'manual' })
      return {
        status: response.status,
        headers: response.headers,
        text: await response.text(),
      }
    },
    stop: () => {
      for (const each of [server, previews]) {
        each.closeAllConnections()
        each.close()
      }
    },
  }
}

export const count = (text: string, part: string) => text.split(part).length - 1
