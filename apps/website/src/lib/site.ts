// What the routes ask for: cached Pages and navigation.
import { renderContent } from '@usstm/content'
import { isSlug } from '@usstm/content/slugs'

import { readSettings } from '../../settings.mjs'
import { createCache } from './cache'
import { fetchPage, fetchPageList, type ListedPage } from './portal'

export const SITE_NAME = 'USSTM'
export const FULL_NAME = 'Undergraduate Science Society of Toronto Metropolitan'

export const settings = readSettings(process.env, { dev: import.meta.env.DEV })

function logFailure(what: string, error: unknown): never {
  console.warn(
    JSON.stringify({
      level: 'warn',
      service: 'website',
      message: `Could not load ${what} from the Portal: ${error instanceof Error ? error.message : error}`,
      timestamp: new Date().toISOString(),
    }),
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
