// Answers a request for a Page: reading it, or posting its contact form.
import type { AstroGlobal } from 'astro'

import { hasContactForm, postContact } from './contact/handle'
import { loadPage, type PageAnswer } from './site'

/** Returns a `Response` to send as it is, or what to render. */
export async function servePage(
  Astro: AstroGlobal,
  slug: string,
  path: string,
): Promise<Response | PageAnswer> {
  const answer = await loadPage(slug)
  Astro.response.status = answer.status
  if (answer.status === 503) Astro.response.headers.set('Retry-After', '60')

  const { method } = Astro.request
  Astro.locals.contact = {
    path,
    sent: method !== 'POST' && Astro.url.searchParams.has('sent'),
    values: {},
    errors: {},
  }
  if (answer.status !== 200 || method === 'GET' || method === 'HEAD')
    return answer

  // Only a Page with the form accepts anything.
  if (method !== 'POST' || !hasContactForm(answer.page.content))
    return new Response('Method not allowed', {
      status: 405,
      headers: { Allow: 'GET, HEAD' },
    })

  const result = await postContact(Astro, path)
  if (result instanceof Response) return result
  const { status, ...state } = result
  Object.assign(Astro.locals.contact, state)
  Astro.response.status = status
  if (state.wait) Astro.response.headers.set('Retry-After', String(state.wait))
  return answer
}
