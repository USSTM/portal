// The website's only source of content: the Portal's public APIs.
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

const clubName = z.object({ shortName: z.string(), fullName: z.string() })
const timestamp = z.iso.datetime({ offset: true })

const eventsSchema = z.object({
  events: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      description: z.string(),
      location: z.string(),
      address: z.string(),
      startAt: timestamp,
      endAt: timestamp,
      owningClub: clubName,
      organizingClubs: z.array(clubName),
    }),
  ),
})

const clubsSchema = z.object({
  clubs: z.array(
    clubName.extend({
      id: z.string(),
      type: z.enum(['student_group', 'course_union']).nullable(),
      description: z.string().nullable(),
      instagramUrl: z.string().nullable(),
      linkUrl: z.string().nullable(),
      publicEmail: z.string().nullable(),
      logoUrl: z.string().nullable(),
    }),
  ),
})

const boardSchema = z.object({
  boardMembers: z.array(
    z.object({
      name: z.string(),
      position: z.string(),
      group: z.enum(['executive', 'director', 'staff']).nullable(),
      photoUrl: z.string().nullable(),
      publicEmail: z.string().nullable(),
    }),
  ),
})

export type BoardMember = z.infer<typeof boardSchema>['boardMembers'][number]
export type PublicClub = z.infer<typeof clubsSchema>['clubs'][number]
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

// These lists always exist too, so a 404 fails to parse.

export async function fetchEvents(portalApiUrl: string) {
  return eventsSchema.parse(await getJson(`${portalApiUrl}/api/v1/events`))
    .events
}

export async function fetchClubs(portalApiUrl: string) {
  return clubsSchema.parse(await getJson(`${portalApiUrl}/api/v1/clubs`)).clubs
}

export async function fetchBoard(portalApiUrl: string) {
  return boardSchema.parse(await getJson(`${portalApiUrl}/api/v1/board`))
    .boardMembers
}
