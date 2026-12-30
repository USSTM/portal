import {
  getPublicPage,
  listPublicPages,
} from '../src/features/pages/public-pages.js'

const cacheControl = 'public, max-age=60'
const listPath = '/api/v1/pages'

/** `GET /api/v1/pages` and `GET /api/v1/pages/{slug}`. */
export default async function publicPages(request: Request) {
  const headers = new Headers({
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': cacheControl,
  })
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    headers.set('Allow', 'GET, HEAD')
    return new Response(null, { headers, status: 405 })
  }
  const head = request.method === 'HEAD'

  // Read from the URL, which both of Nitro's route entries share.
  const { pathname } = new URL(request.url)
  const slug = pathname.slice(listPath.length + 1)
  if (pathname === listPath || pathname === `${listPath}/`) {
    return head
      ? new Response(null, { headers })
      : Response.json(await listPublicPages(), { headers })
  }

  const page = await getPublicPage(slug)
  if (!page) {
    const error = { code: 'not_found', message: 'Page not found' }
    return head
      ? new Response(null, { headers, status: 404 })
      : Response.json({ error }, { headers, status: 404 })
  }
  return head
    ? new Response(null, { headers })
    : Response.json(page, { headers })
}
