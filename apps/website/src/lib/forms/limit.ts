// How many times a form may be sent. Kept in memory, so a restart forgets it.
const MINUTE = 60_000
export const PER_CLIENT = { max: 5, ms: 10 * MINUTE }
export const OVERALL = { max: 60, ms: 60 * MINUTE }

export function createRateLimit() {
  // Never more than `OVERALL.max` entries, which bounds its memory.
  let sent: Array<{ client: string; at: number }> = []

  /** Counts one send and returns 0, or the seconds to wait. */
  return function take(client: string) {
    const now = Date.now()
    sent = sent.filter(({ at }) => now - at < OVERALL.ms)
    const own = sent.filter(
      (one) => one.client === client && now - one.at < PER_CLIENT.ms,
    )
    const waits = [
      sent.length >= OVERALL.max ? sent[0].at + OVERALL.ms - now : 0,
      own.length >= PER_CLIENT.max ? own[0].at + PER_CLIENT.ms - now : 0,
    ]
    const wait = Math.ceil(Math.max(...waits) / 1000)
    if (!wait) sent.push({ client, at: now })
    return wait
  }
}
