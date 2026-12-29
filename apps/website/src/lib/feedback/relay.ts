// Sends the answers to the Google Apps Script, as the old page did: a
// multipart form. Apps Script runs, then redirects to where its reply is.
// https://developers.google.com/apps-script/guides/content#redirects
import type { Outcome } from '../forms/submit'

/** Scripts can be slow. This covers the post and fetching the reply. */
const TIMEOUT_MS = 30_000
const REPLY_HOST = 'script.googleusercontent.com'
const LOOPBACK = ['127.0.0.1', 'localhost', '[::1]']

/** Where a reply may be fetched from. Loopback only when testing. */
function replyUrl(location: string | null, scriptUrl: string) {
  const url = URL.parse(location ?? '', scriptUrl)
  if (!location || !url || url.username || url.password) return null
  const testing = new URL(scriptUrl).protocol === 'http:'
  return (url.protocol === 'https:' && url.host === REPLY_HOST) ||
    (testing && url.protocol === 'http:' && LOOPBACK.includes(url.hostname))
    ? url
    : null
}

/** What the script says of itself, if its reply is JSON that says anything. */
function verdict(text: string) {
  try {
    const reply = JSON.parse(text) as { result?: unknown; status?: unknown }
    const said = [reply.result, reply.status].map((word) =>
      String(word).toLowerCase(),
    )
    return said.includes('error')
      ? 'error'
      : said.includes('success')
        ? 'success'
        : null
  } catch {
    return null
  }
}

/**
 * Posts once and never retries. Logs carry no answers, and not the reply
 * address, which is private to this submission.
 */
export async function relay(
  fields: ReadonlyArray<readonly [string, string]>,
  scriptUrl: string,
  log: (text: string) => void,
): Promise<Outcome> {
  const body = new FormData()
  for (const [name, value] of fields) body.append(name, value)

  try {
    const signal = AbortSignal.timeout(TIMEOUT_MS)
    let response = await fetch(scriptUrl, {
      method: 'POST',
      body,
      redirect: 'manual',
      signal,
    })
    // A redirect means the script has run. Its reply is fetched, not re-posted.
    const redirected = response.status === 302
    if (redirected) {
      const url = replyUrl(response.headers.get('location'), scriptUrl)
      await response.body?.cancel()
      if (!url) {
        log('Apps Script redirected somewhere unexpected')
        return 'unconfirmed'
      }
      response = await fetch(url, { redirect: 'manual', signal })
    }
    if (!response.ok) {
      log(`Apps Script answered ${response.status}`)
      const refused =
        !redirected && response.status >= 400 && response.status < 500
      return refused ? 'rejected' : 'unconfirmed'
    }
    const said = verdict(await response.text())
    if (said === 'error') {
      log('Apps Script reported an error')
      return 'rejected'
    }
    if (!said) log('Apps Script did not say that it succeeded')
    return 'sent'
  } catch (error) {
    log(
      `Could not reach Apps Script: ${error instanceof Error ? error.name : 'error'}`,
    )
    return 'unconfirmed'
  }
}
