import {
  FILE_CACHE_CONTROL,
  LOCAL_FILES_PATH,
  getLocalStorage,
} from '../src/features/files/storage.js'

/** Serves local file storage in development. Not found when S3 or unset. */
export default async function localFiles(event: { req: Request }) {
  const key = new URL(event.req.url).pathname.slice(LOCAL_FILES_PATH.length)
  const body = await getLocalStorage()?.read(key)
  if (body === undefined) return new Response(null, { status: 404 })
  return new Response(new Uint8Array(body), {
    headers: {
      'Cache-Control': FILE_CACHE_CONTROL,
      'Content-Type': key.endsWith('.pdf') ? 'application/pdf' : 'image/webp',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
