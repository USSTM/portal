// The website's only source of content: the Portal's public Pages API.
import { z } from 'zod'

const TIMEOUT_MS = 3000

const listSchema = z.object({
  pages: z.array(
    z.object({
      slug: z.string(),
      title: z.string(),
      navigation: z.enum(['hidden', 'top_level', 'about']),
    }),
  ),
})

const pageSchema = z.object({
  page: z.object({
    title: z.string(),
    description: z.string(),
    body: z.string(),
  }),
})

export type ListedPage = z.infer<typeof listSchema>['pages'][number]

/** The answer, or `null` for a 404. Anything else unexpected throws. */
async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (response.status === 404) {
    await response.body?.cancel()
    return null
  }
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error(`The Portal answered ${response.status}`)
  }
  return response.json()
}

export async function fetchPageList(portalApiUrl: string) {
  const data = await getJson(`${portalApiUrl}/api/v1/pages`)
  // The list always exists, so a 404 here is a failure too.
  return listSchema.parse(data).pages
}

/** `slug` must already have passed `isSlug`. */
export async function fetchPage(portalApiUrl: string, slug: string) {
  const data = await getJson(`${portalApiUrl}/api/v1/pages/${slug}`)
  return data === null ? null : pageSchema.parse(data).page
}
