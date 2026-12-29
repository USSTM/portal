// A preview: a Page that has not been saved, rendered like a saved one. Only the
// preview listener in `listeners.mjs` gets here.
import { renderContent } from '@usstm/content'
import { isSlug, pagePath } from '@usstm/content/slugs'
import { z } from 'zod'

import { settings, type SitePage } from './site'

/** Room for the longest body in any script, once written as JSON. */
const BODY_LIMIT = 1024 * 1024

const inputSchema = z.object({
  slug: z.string().refine(isSlug),
  title: z.string().max(1000),
  description: z.string().max(2000),
  body: z.string(),
})

async function readText(request: Request) {
  const chunks: Array<Uint8Array> = []
  let size = 0
  for await (const chunk of request.body ?? []) {
    size += chunk.length
    if (size > BODY_LIMIT) return null
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** What to render, or a `Response` saying why not. */
export async function readPreview(
  request: Request,
): Promise<Response | { path: string; page: SitePage }> {
  const text = await readText(request)
  if (text === null) return new Response('Too large', { status: 413 })
  try {
    const { slug, title, description, body } = inputSchema.parse(
      JSON.parse(text),
    )
    return {
      path: pagePath(slug),
      page: { title, description, content: renderContent(body) },
    }
  } catch {
    // The Portal checks first, with the same rules, and shows what is wrong.
    return new Response('Invalid preview', { status: 422 })
  }
}

/**
 * What the preview's `<head>` needs. The Portal shows it in a frame with no
 * address, so files come from the website's public one. Scripts and forms are
 * off, and `target="_blank"` leaves links with nowhere to go in that frame.
 */
export function previewHead() {
  const origin = settings.websiteOrigin
  // The dev server writes styles into the page.
  // Compared with `true`, as in `site.ts`.
  const inline = import.meta.env.DEV === true ? " 'unsafe-inline'" : ''
  const policy = [
    "default-src 'none'",
    `style-src ${origin}${inline}`,
    `font-src ${origin}`,
    `img-src ${origin} https:`,
    `base-uri ${origin}`,
    "form-action 'none'",
  ].join('; ')
  return `<meta http-equiv="Content-Security-Policy" content="${policy}"><base href="${origin}/" target="_blank">`
}
