import type { APIRoute } from 'astro'

// Says only that the website is running. It must not depend on the Portal, or
// a Portal outage would take down the cached copies with it.
export const GET: APIRoute = () =>
  Response.json({ service: 'website', status: 'ok' })
