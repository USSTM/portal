// Sends what a form was given: once however often it is posted, and not too
// often.
import { createHash } from 'node:crypto'

import type { AstroGlobal } from 'astro'

import { log } from '../log'
import { settings } from '../site'
import { clientKey, isTrusted } from './client'
import { createRateLimit } from './limit'

/**
 * `rejected` means it was certainly not sent. `unconfirmed` means it may have
 * been, so it must not be sent again without the visitor asking.
 */
export type Outcome = 'sent' | 'rejected' | 'unconfirmed'

/** How long the same thing is not sent twice. */
const REPEAT_MS = 5 * 60_000

let warned = false

function visitor({ clientAddress, request }: AstroGlobal) {
  const forwarded = request.headers.get('x-forwarded-for')
  if (
    forwarded &&
    !warned &&
    !isTrusted(clientAddress, settings.trustedProxies)
  ) {
    warned = true
    log(
      'warn',
      'Ignoring X-Forwarded-For. If this website is behind a proxy, add it to TRUSTED_PROXIES, or all visitors share one rate limit',
    )
  }
  return clientKey(clientAddress, forwarded, settings.trustedProxies)
}

/** One for each form, each with its own rate limit. */
export function createSubmitter() {
  const take = createRateLimit()
  // Without JavaScript, two clicks on the button post the form twice. Entries
  // are only made for posts the rate limit allowed, which bounds this.
  const recent = new Map<string, { at: number; outcome: Promise<Outcome> }>()

  /**
   * Calls `deliver` unless the same `content` was just sent. Returns how it
   * went, or the seconds to wait if the limit is reached.
   */
  return async function submit(
    context: AstroGlobal,
    content: unknown,
    deliver: () => Promise<Outcome>,
  ): Promise<Outcome | { wait: number }> {
    const key = createHash('sha256')
      .update(JSON.stringify(content))
      .digest('base64')
    for (const [old, { at }] of recent)
      if (Date.now() - at >= REPEAT_MS) recent.delete(old)

    let outcome = recent.get(key)?.outcome
    if (!outcome) {
      const wait = take(visitor(context))
      if (wait) return { wait }
      outcome = deliver()
      recent.set(key, { at: Date.now(), outcome })
    }
    const result = await outcome
    // A failure may be tried again.
    if (result !== 'sent') recent.delete(key)
    return result
  }
}
