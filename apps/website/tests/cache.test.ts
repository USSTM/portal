import { describe, expect, it } from 'vitest'

import { createCache } from '../src/lib/cache'

function source() {
  const calls: Array<string> = []
  const state = { down: false }
  const load = async (key: string) => {
    calls.push(key)
    if (state.down) throw new Error('down')
    return key.startsWith('no-') ? null : key.toUpperCase()
  }
  return { calls, state, load }
}

describe('cache size', () => {
  it('drops the copy unused the longest', async () => {
    const { calls, load } = source()
    const get = createCache(load, { maxEntries: 2 })

    await get('a')
    await get('b')
    await get('a')
    await get('c')
    calls.length = 0

    await get('a')
    await get('c')
    await get('b')
    expect(calls).toEqual(['b'])
  })

  it('is not filled by made-up addresses', async () => {
    const { calls, state, load } = source()
    const get = createCache(load, { maxEntries: 2, freshMs: 0, retryMs: 0 })

    await get('real')
    for (let i = 0; i < 100; i += 1) await get(`no-${i}`)
    state.down = true

    await expect(get('real')).resolves.toBe('REAL')
    // Old "not found" answers are forgotten.
    await expect(get('no-0')).rejects.toThrow('down')
    expect(calls).toHaveLength(103)
  })
})
