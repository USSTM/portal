import { pagePath } from '@usstm/content/slugs'
import type { APIRoute } from 'astro'

import { PATH as FEEDBACK_PATH } from '../lib/feedback/questions'
import { loadPageList, settings } from '../lib/site'

// Every published Page, including those hidden from the navigation, as Home is.
export const GET: APIRoute = async () => {
  const pages = await loadPageList()
  if (!pages)
    return new Response('The sitemap is unavailable. Try again shortly.\n', {
      status: 503,
      headers: { 'Retry-After': '60' },
    })
  // Slugs are letters, digits, and hyphens, so nothing needs escaping.
  // The feedback form is a page in code, not one the Portal lists.
  const urls = [...pages.map((page) => pagePath(page.slug)), FEEDBACK_PATH]
    .map((path) => `  <url><loc>${settings.websiteOrigin}${path}</loc></url>`)
    .sort()
  return new Response(
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...urls,
      '</urlset>',
      '',
    ].join('\n'),
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
  )
}
