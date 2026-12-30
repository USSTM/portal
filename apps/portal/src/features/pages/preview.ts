import type { PortalIdentity } from '../../auth/access.js'

import { requirePageAuthority } from './authority.js'
import { checkPreview } from './pages.js'
import type { PageFailure, PreviewFields } from './pages.js'

export const PREVIEW_TIMEOUT_MS = 10_000

export type PreviewResult = { ok: true; html: string } | PageFailure

/**
 * The website's preview listener, on the internal network. Development assumes
 * the one `pnpm dev` starts; production has none until it is set.
 */
function previewUrl() {
  if (process.env.WEBSITE_PREVIEW_URL) return process.env.WEBSITE_PREVIEW_URL
  return process.env.NODE_ENV === 'production'
    ? undefined
    : `http://127.0.0.1:${process.env.PREVIEW_PORT || 4331}`
}

/** The unsaved Page as the website would show it. Saves nothing. */
export async function previewPage(
  { actor, ...input }: PreviewFields & { actor: PortalIdentity },
  { url = previewUrl(), timeoutMs = PREVIEW_TIMEOUT_MS } = {},
): Promise<PreviewResult> {
  await requirePageAuthority(actor)
  const checked = checkPreview(input)
  if (!checked.ok) return checked
  if (!url)
    return {
      ok: false,
      message: 'Preview is not set up on this server. You can still save.',
    }
  try {
    const response = await fetch(new URL('/preview', url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(checked.fields),
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw new Error(`The website answered ${response.status}`)
    }
    return { ok: true, html: await response.text() }
  } catch (error) {
    console.warn(
      JSON.stringify({
        level: 'warn',
        message: 'Unable to preview a page',
        error: String(error),
        service: 'portal',
        timestamp: new Date().toISOString(),
      }),
    )
    return {
      ok: false,
      message:
        'The website did not answer, so there is no preview. Try again in a minute. You can still save.',
    }
  }
}
