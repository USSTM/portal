import { isSlug } from '@usstm/content'
import { and, asc, eq } from 'drizzle-orm'

import { getDb } from '../../db/index.js'
import { pages } from '../../db/schema.js'

// Columns are listed one by one so that nothing else is ever published.

export async function listPublicPages() {
  return {
    pages: await getDb()
      .select({
        slug: pages.slug,
        title: pages.title,
        description: pages.description,
        navigation: pages.navigation,
        navigationOrder: pages.navigationOrder,
      })
      .from(pages)
      .where(eq(pages.published, true))
      .orderBy(asc(pages.navigationOrder), asc(pages.title), asc(pages.slug)),
  }
}

/** A published Page, or `null` for anything else. */
export async function getPublicPage(slug: string) {
  if (!isSlug(slug)) return null
  const found = await getDb()
    .select({
      slug: pages.slug,
      title: pages.title,
      description: pages.description,
      body: pages.body,
      updatedAt: pages.updatedAt,
    })
    .from(pages)
    .where(and(eq(pages.slug, slug), eq(pages.published, true)))
  const page = found.at(0)
  return page
    ? { page: { ...page, updatedAt: page.updatedAt.toISOString() } }
    : null
}
