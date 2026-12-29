// The built website, talking to a fake Portal, both over real HTTP.
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { ServerResponse } from 'node:http'

export const ORIGIN = 'https://usstm.example'

export interface FakePage {
  title: string
  description?: string
  body?: string
  navigation?: 'hidden' | 'top_level' | 'about'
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
export async function startWebsite(portalApiUrl: string) {
  Object.assign(process.env, {
    ASTRO_NODE_AUTOSTART: 'disabled',
    PORTAL_API_URL: portalApiUrl,
    WEBSITE_ORIGIN: ORIGIN,
  })
  const entry = new URL('../.test-dist/server/entry.mjs', import.meta.url)
  const { handler } = await import(/* @vite-ignore */ entry.href)
  const server = createServer(handler)
  const url = await listen(server)

  return {
    async get(path: string) {
      const response = await fetch(`${url}${path}`, { redirect: 'manual' })
      return {
        status: response.status,
        headers: response.headers,
        text: await response.text(),
      }
    },
    stop: () => {
      server.closeAllConnections()
      server.close()
    },
  }
}

export const count = (text: string, part: string) => text.split(part).length - 1
