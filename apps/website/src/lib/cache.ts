interface Options {
  /** How long an answer is used before asking again. */
  freshMs?: number
  /** How long to leave a failing source alone before trying again. */
  retryMs?: number
  /** Bounds memory, however many addresses visitors try. */
  maxEntries?: number
}

type Copy<T> = { value: T; until: number }
type Miss = { until: number; error?: unknown }

/**
 * Keeps answers in memory. `load` returns `null` for "no such thing", and
 * throws when it cannot tell. The returned function answers the same way, but
 * falls back to the last good copy instead of throwing.
 */
export function createCache<T>(
  load: (key: string) => Promise<T | null>,
  { freshMs = 60_000, retryMs = 10_000, maxEntries = 200 }: Options = {},
) {
  // Kept apart, so that made-up addresses cannot push out real copies.
  const copies = new Map<string, Copy<T>>()
  const misses = new Map<string, Miss>()
  const pending = new Map<string, Promise<T | null>>()

  /** Adds or refreshes an entry, dropping the one unused the longest. */
  function keep<Entry>(map: Map<string, Entry>, key: string, entry: Entry) {
    map.delete(key)
    map.set(key, entry)
    if (map.size > maxEntries) map.delete(map.keys().next().value!)
  }

  async function refresh(key: string) {
    try {
      const value = await load(key)
      if (value === null) {
        // A real answer: an unpublished Page must not come back later.
        copies.delete(key)
        keep(misses, key, { until: Date.now() + freshMs })
      } else {
        misses.delete(key)
        keep(copies, key, { value, until: Date.now() + freshMs })
      }
      return value
    } catch (error) {
      const copy = copies.get(key)
      if (copy) {
        copy.until = Date.now() + retryMs
        return copy.value
      }
      keep(misses, key, { until: Date.now() + retryMs, error })
      throw error
    } finally {
      pending.delete(key)
    }
  }

  return async function get(key: string): Promise<T | null> {
    const copy = copies.get(key)
    if (copy && Date.now() < copy.until) {
      keep(copies, key, copy)
      return copy.value
    }
    const miss = misses.get(key)
    if (miss && Date.now() < miss.until) {
      if (miss.error) throw miss.error
      return null
    }
    // Requests that arrive together share one call.
    let answer = pending.get(key)
    if (!answer) {
      answer = refresh(key)
      pending.set(key, answer)
    }
    return answer
  }
}
