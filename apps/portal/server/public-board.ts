import { listPublicBoard } from '../src/features/board/public-board.js'

const cacheControl = 'public, max-age=60'

export default async function publicBoard(request: Request) {
  const headers = new Headers({
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': cacheControl,
  })
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    headers.set('Allow', 'GET, HEAD')
    return new Response(null, { headers, status: 405 })
  }

  return request.method === 'HEAD'
    ? new Response(null, { headers })
    : Response.json(await listPublicBoard(), { headers })
}
