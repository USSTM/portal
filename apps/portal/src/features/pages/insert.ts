// Writes the tags the Page editor inserts. Used in the browser.

/** A quoted Markdoc attribute value, on one line. */
function quote(text: string) {
  const line = text.replace(/[\s\p{Cc}]+/gu, ' ').trim()
  return `"${line.replace(/[\\"]/g, '\\$&')}"`
}

/** An image with no `alt` is decorative. */
export function imageTag(src: string, alt: string | null, caption = '') {
  const description = alt === null ? 'decorative=true' : `alt=${quote(alt)}`
  const under = caption.trim() ? ` caption=${quote(caption)}` : ''
  return `{% image src=${quote(src)} ${description}${under} /%}`
}

export function fileTag(href: string, label: string) {
  return `{% file href=${quote(href)} label=${quote(label)} /%}`
}

/**
 * Puts a tag into the body at `at`, and says where to leave the cursor. With
 * `ownLine`, as `image` needs, the tag gets blank lines around it and the cursor
 * goes past them, so that whatever comes next is not on the tag's line.
 */
export function insertTag(
  body: string,
  at: number,
  tag: string,
  ownLine: boolean,
) {
  let before = body.slice(0, at)
  let after = body.slice(at)
  if (ownLine) {
    if (before) before = `${before.replace(/\n+$/, '')}\n\n`
    after = `\n\n${after.replace(/^\n+/, '')}`
  }
  return {
    body: `${before}${tag}${after}`,
    cursor: before.length + tag.length + (ownLine ? 2 : 0),
  }
}
