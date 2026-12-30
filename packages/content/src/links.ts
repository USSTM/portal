// Every check works on the address exactly as written. Nothing is trimmed or
// decoded first, so what passes here is what ends up in the page.

/** Whitespace, control, and invisible characters, and backslashes. */
const UNSAFE_CHARACTERS = /[\s\p{Cc}\p{Cf}\p{Z}\\]/u
/** Percent-encoded control characters and backslashes. */
const UNSAFE_ESCAPES = /%(?:[01][0-9a-f]|7f|5c)/i

const EMBED_HOSTS: ReadonlySet<string> = new Set([
  'www.youtube-nocookie.com',
  'www.youtube.com',
  'docs.google.com',
  'calendar.google.com',
  'drive.google.com',
])

function isClean(url: string) {
  return !UNSAFE_CHARACTERS.test(url) && !UNSAFE_ESCAPES.test(url)
}

/** A path on the website itself, not `//host` or a disguise of it. */
function isSitePath(url: string) {
  return /^\/(?!\/|%2f)/i.test(url)
}

function parseHttps(url: string) {
  if (!/^https:\/\/[^/?#]/i.test(url)) return null
  try {
    const parsed = new URL(url)
    return parsed.username || parsed.password ? null : parsed
  } catch {
    return null
  }
}

/** For images and files: `https:` or a same-site path. */
export function isSafeFileUrl(url: string) {
  return isClean(url) && (isSitePath(url) || parseHttps(url) !== null)
}

/** For links: also `mailto:`, `tel:`, and `#anchors`. */
export function isSafeLink(url: string) {
  return (
    isSafeFileUrl(url) ||
    (isClean(url) && (url.startsWith('#') || /^(mailto|tel):./i.test(url)))
  )
}

/** The normalized address of an allowed embed, or `null`. */
export function embedUrl(url: string) {
  if (!isClean(url)) return null
  const parsed = parseHttps(url)
  if (!parsed || parsed.port || !EMBED_HOSTS.has(parsed.hostname)) return null
  if (
    parsed.hostname === 'www.youtube.com' &&
    !parsed.pathname.startsWith('/embed/')
  )
    return null
  return parsed.href
}
