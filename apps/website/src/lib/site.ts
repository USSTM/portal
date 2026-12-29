// What the routes ask for: cached Pages and navigation.
import { renderContent } from '@usstm/content'
import { isSlug } from '@usstm/content/slugs'

import { readSettings } from '../../settings.mjs'
import { createCache } from './cache'
import { toEvents, type SiteEvent } from './events'
import { log } from './log'
import {
  fetchBoard,
  fetchClubs,
  fetchEvents,
  fetchPage,
  fetchPageList,
  type BoardMember,
  type ListedPage,
  type PublicClub,
} from './portal'

export const SITE_NAME = 'USSTM'
export const FULL_NAME = 'Undergraduate Science Society of Toronto Metropolitan'

// Compared with `true`: a build run with a `DEV` variable set would otherwise
// inline its text here, and the built website would throw messages away.
export const settings = readSettings(process.env, {
  dev: import.meta.env.DEV === true,
})

function logFailure(what: string, error: unknown): never {
  log(
    'warn',
    `Could not load ${what} from the Portal: ${error instanceof Error ? error.message : error}`,
  )
  throw error
}

const pages = createCache(async (slug) => {
  try {
    const page = await fetchPage(settings.portalApiUrl, slug)
    // Checked and parsed here, so that a body this website cannot render
    // counts as a failure and leaves the last good copy in place.
    return (
      page && {
        title: page.title,
        description: page.description,
        content: renderContent(page.body),
      }
    )
  } catch (error) {
    return logFailure(`/${slug}`, error)
  }
})

const lists = createCache(async () => {
  try {
    const listed = await fetchPageList(settings.portalApiUrl)
    return listed.filter((page) => isSlug(page.slug))
  } catch (error) {
    return logFailure('the list of Pages', error)
  }
})

const events = createCache(async () => {
  try {
    return toEvents(await fetchEvents(settings.portalApiUrl))
  } catch (error) {
    return logFailure('Events', error)
  }
})

const clubs = createCache(async () => {
  try {
    return await fetchClubs(settings.portalApiUrl)
  } catch (error) {
    return logFailure('Clubs', error)
  }
})

const board = createCache(async () => {
  try {
    return await fetchBoard(settings.portalApiUrl)
  } catch (error) {
    return logFailure('the board', error)
  }
})

export type SitePage = NonNullable<Awaited<ReturnType<typeof pages>>>

export type PageAnswer = { status: 200; page: SitePage } | { status: 404 | 503 }

export async function loadPage(slug: string): Promise<PageAnswer> {
  if (!isSlug(slug)) return { status: 404 }
  try {
    const page = await pages(slug)
    return page ? { status: 200, page } : { status: 404 }
  } catch {
    return { status: 503 }
  }
}

/** Every published Page, or `null` if the Portal has never answered. */
export async function loadPageList(): Promise<Array<ListedPage> | null> {
  try {
    return await lists('pages')
  } catch {
    return null
  }
}

/** The navigation, empty rather than failing: the Page matters more. */
export async function loadNavigation() {
  const listed = (await loadPageList()) ?? []
  return {
    top: listed.filter((page) => page.navigation === 'top_level'),
    about: listed.filter((page) => page.navigation === 'about'),
  }
}

/** Every published Event, or `null` if the Portal has never answered. */
export async function loadEvents(): Promise<Array<SiteEvent> | null> {
  try {
    return await events('events')
  } catch {
    return null
  }
}

/** Active Clubs, or `null` if the Portal has never answered. */
export async function loadClubs(): Promise<Array<PublicClub> | null> {
  try {
    return await clubs('clubs')
  } catch {
    return null
  }
}

/** The Board Members on the website, or `null` if the Portal never answered. */
export async function loadBoard(): Promise<Array<BoardMember> | null> {
  try {
    return await board('board')
  } catch {
    return null
  }
}
