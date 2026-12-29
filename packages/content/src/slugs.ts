/** The home Page. The website serves it at `/`, never at `/home`. */
export const HOME_SLUG = 'home'

/** Where the website serves the Page with this slug. */
export function pagePath(slug: string) {
  return slug === HOME_SLUG ? '/' : `/${slug}`
}

/** Pages the website always has. They are seeded by Portal migrations. */
export const BUILT_IN_SLUGS = [
  HOME_SLUG,
  'events',
  'clubs',
  'team',
  'governance',
  'elections',
  'funding',
  'academics',
  'lounge',
  'resources',
  'contact',
] as const

/**
 * Addresses no new Page may take: the built-in Pages and everything the website
 * serves itself. Add to this list when the website gains a route.
 */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  ...BUILT_IN_SLUGS,
  'index',
  'api',
  'assets',
  'beta',
  'preview',
  'admin',
  '_astro',
  '_image',
  'health',
  'robots',
  'sitemap',
  'sitemap-index',
  'sitemap-0',
  'favicon',
  '404',
  '500',
])

export const SLUG_MAX_LENGTH = 80

const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** Whether text has the shape of a Page address, reserved or not. */
export function isSlug(slug: string) {
  return slug.length <= SLUG_MAX_LENGTH && SLUG_PATTERN.test(slug)
}

/** Why a new or renamed Page cannot use this address, or `null` if it can. */
export function slugError(slug: string) {
  if (!isSlug(slug))
    return `Use lowercase letters, digits, and single hyphens, up to ${SLUG_MAX_LENGTH} characters.`
  if (RESERVED_SLUGS.has(slug))
    return 'That address is used by the website. Choose another.'
  return null
}
