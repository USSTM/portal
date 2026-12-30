// The website's two listeners: the public one, and an internal one that only
// renders previews for the Portal. It is here, and not in `src`, because
// `server.mjs` and `pnpm dev` start the listeners outside the built website.
import { AsyncLocalStorage } from 'node:async_hooks'
import { createServer } from 'node:http'

/**
 * Says whether a request came in on the preview listener. Nothing a visitor
 * sends can set it. It is shared through `globalThis`, because the built website
 * has its own copy of this module.
 *
 * @type {AsyncLocalStorage<true>}
 */
const fromPreview = (globalThis[Symbol.for('usstm.preview')] ??=
  new AsyncLocalStorage())

export const isPreviewRequest = () => fromPreview.getStore() === true

/**
 * Passes on `POST /preview`, marked as a preview, and nothing else.
 *
 * @param {import('node:http').RequestListener} handler the website
 */
export function createPreviewServer(handler) {
  return createServer((request, response) => {
    if (request.method !== 'POST' || request.url !== '/preview') {
      response.writeHead(404).end()
      return
    }
    fromPreview.run(true, () => handler(request, response))
  })
}

/**
 * The public website. A preview is shown in a frame with no origin of its own,
 * which may only load the fonts if any origin may.
 *
 * @param {import('node:http').RequestListener} handler the website
 */
export function createPublicServer(handler) {
  return createServer((request, response) => {
    if (/^\/_astro\/[^?]+\.woff2?($|\?)/.test(request.url ?? ''))
      response.setHeader('Access-Control-Allow-Origin', '*')
    handler(request, response)
  })
}
