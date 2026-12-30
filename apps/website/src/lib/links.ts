/** Splits plain text so that its web addresses can be links. */
export function splitLinks(text: string) {
  return text.split(/(https?:\/\/[^\s<>"']+)/i).flatMap((part, index) => {
    if (index % 2 === 0) return part ? [{ text: part, href: null }] : []
    // Punctuation that ends a sentence is not part of the address.
    const address = part.replace(/[.,;:!?)\]}]+$/, '')
    const rest = part.slice(address.length)
    return [
      { text: address, href: URL.canParse(address) ? address : null },
      ...(rest ? [{ text: rest, href: null }] : []),
    ]
  })
}

/** An address safe to link to as a web page: `http` or `https` only. */
export function isWebAddress(url: string) {
  return /^https?:\/\/[^\s\\]+$/i.test(url) && URL.canParse(url)
}

/**
 * A `mailto:` link, or `null` if this is not an email address. It is encoded,
 * so that nothing in it can add a subject or more recipients.
 */
export function mailLink(email: string) {
  if (!/^[^\s@,;]+@[^\s@,;]+$/.test(email)) return null
  return `mailto:${encodeURIComponent(email).replace('%40', '@')}`
}
