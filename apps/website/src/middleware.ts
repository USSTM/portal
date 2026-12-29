// Refuses forms posted from other websites, and keeps answers to posts out of
// caches.
//
// This replaces Astro's `checkOrigin`, which compares `Origin` with the address
// of the request. Behind a proxy that ends TLS, that is not the website's
// address, so here it is compared with `WEBSITE_ORIGIN`.
import { defineMiddleware } from 'astro:middleware'

import { isPreviewRequest } from '../listeners.mjs'
import { previewHead } from './lib/preview'
import { settings } from './lib/site'

const SAFE = ['GET', 'HEAD', 'OPTIONS']

/** Browsers say where a post came from; anything that does not is refused. */
function fromThisSite(headers: Headers) {
  const site = headers.get('sec-fetch-site')
  if (site) return site === 'same-origin' || site === 'none'
  return headers.get('origin') === settings.websiteOrigin
}

export const onRequest = defineMiddleware(async (context, next) => {
  const { request } = context
  // The Portal posts previews, from no website. `preview.astro` answers 404 to
  // anyone else.
  if (context.routePattern === '/preview') {
    const response = await next()
    if (!isPreviewRequest()) return response
    const html = (await response.text()).replace(
      '<head>',
      `<head>${previewHead()}`,
    )
    const headers = new Headers(response.headers)
    headers.set('Cache-Control', 'no-store')
    return new Response(html, { status: response.status, headers })
  }
  if (SAFE.includes(request.method)) return next()
  const response = fromThisSite(request.headers)
    ? await next()
    : new Response('Forms can only be sent from this website.', { status: 403 })
  response.headers.set('Cache-Control', 'no-store')
  return response
})
