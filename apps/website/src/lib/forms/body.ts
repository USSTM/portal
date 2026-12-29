// Reads a posted form, without trusting its size.

/** The hidden field that only spam fills in. */
export const TRAP = 'leave_blank'

/** Room for the longest message in any script, and for typing too much. */
export const BODY_LIMIT = 128 * 1024
/** How much of an oversized body is read and thrown away. */
const DRAIN_LIMIT = 2 * 1024 * 1024

/** Why a form cannot be used, with the status to answer. */
export interface Refusal {
  status: 400 | 413 | 415
  problem: 'unreadable' | 'too_long'
}

export const refusal = (status: Refusal['status']): Refusal => ({
  status,
  problem: status === 413 ? 'too_long' : 'unreadable',
})

/**
 * The body as text, or `null` if it is over the limit. The rest of a long body
 * is still read, because abandoning it part-way can leave the connection stuck,
 * and a proxy shares connections between visitors.
 */
async function readText(request: Request) {
  // One that says it is far too long is left alone: Node discards it safely.
  if (Number(request.headers.get('content-length')) > DRAIN_LIMIT) return null
  const chunks: Array<Uint8Array> = []
  let size = 0
  for await (const chunk of request.body ?? []) {
    size += chunk.length
    // Leaving the loop early drops the connection, which ends an endless body.
    if (size > DRAIN_LIMIT) return null
    if (size <= BODY_LIMIT) chunks.push(chunk)
  }
  if (size > BODY_LIMIT) return null
  return Buffer.concat(chunks).toString('utf8')
}

/** What a browser posted from a form, in order. */
export async function readPost(
  request: Request,
): Promise<{ form: URLSearchParams } | { refused: Refusal }> {
  const type = request.headers.get('content-type')?.split(';')[0].trim()
  if (type?.toLowerCase() !== 'application/x-www-form-urlencoded')
    return { refused: refusal(415) }
  const text = await readText(request)
  if (text === null) return { refused: refusal(413) }
  return { form: new URLSearchParams(text) }
}
