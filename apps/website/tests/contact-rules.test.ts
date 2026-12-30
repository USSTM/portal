import { describe, expect, it } from 'vitest'

import { readSettings } from '../settings.mjs'
import { clientKey } from '../src/lib/forms/client'

const proxies = (value: string) =>
  readSettings({ TRUSTED_PROXIES: value }, { dev: true }).trustedProxies

describe('the visitor’s address', () => {
  const trusted = proxies('10.0.0.0/8, fd00::1')

  it.each([
    // peer, X-Forwarded-For, visitor
    ['203.0.113.9', null, '203.0.113.9'],
    ['203.0.113.9', '198.51.100.1', '203.0.113.9'],
    ['10.0.0.2', '203.0.113.9', '203.0.113.9'],
    ['::ffff:10.0.0.2', '203.0.113.9', '203.0.113.9'],
    ['10.0.0.2', '198.51.100.1, 203.0.113.9', '203.0.113.9'],
    ['10.0.0.2', '203.0.113.9, 10.1.1.1', '203.0.113.9'],
    ['fd00::1', '203.0.113.9', '203.0.113.9'],
    ['10.0.0.2', 'nonsense', '10.0.0.2'],
    ['10.0.0.2', '', '10.0.0.2'],
    ['10.0.0.2', null, '10.0.0.2'],
  ])('from %s with %j is %s', (peer, forwarded, visitor) => {
    expect(clientKey(peer, forwarded, trusted)).toBe(visitor)
  })

  it('treats an IPv6 /64 as one visitor', () => {
    const key = (address: string) => clientKey(address, null, trusted)

    expect(key('2001:db8:1:2::1')).toBe(key('2001:0db8:0001:0002:ffff::9'))
    expect(key('2001:db8:1:2::1')).not.toBe(key('2001:db8:1:3::1'))
    expect(key('::1')).toBe('0:0:0:0::/64')
  })
})
