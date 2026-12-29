import { describe, expect, it } from 'vitest'

import { isWebAddress, mailLink } from '../src/lib/links'
import { initials, pennantText } from '../src/lib/names'

describe('initials', () => {
  it.each([
    ['Ada Example', 'AE'],
    ['ada middle example', 'AE'],
    ['Cher', 'C'],
    ['Mary-Jane Van Der Example', 'ME'],
    ['  Spaced   Out  ', 'SO'],
    ['Émile Zola', 'ÉZ'],
    // The accent written as a separate combining mark.
    ['e\u0301mile zola', 'E\u0301Z'],
    ['王小明', '王'],
    ['Алиса Пример', 'АП'],
    ['Sam Example (they/them)', 'SE'],
    ["'Quoted' Name", 'QN'],
    ['🙂', '🙂'],
    ['', ''],
  ])('of %j are %j', (name, expected) => {
    expect(initials(name)).toBe(expected)
  })
})

describe('pennantText', () => {
  it.each([
    ['MCU', 'Math Course Union', 'MCU'],
    // The names entered the wrong way round.
    ['Medical Physics Course Union', 'MPCU', 'MPCU'],
    ['TMU Blueprint', 'TMU Blueprint', 'TMU Blueprint'],
    ['Science Beyond Barriers', 'Science Beyond Barriers', 'SBB'],
    ['Extraordinarily', 'Extraordinarily Long Name', 'E'],
  ])('of %j and %j is %j', (shortName, fullName, expected) => {
    expect(pennantText(shortName, fullName)).toBe(expected)
  })
})

describe('links', () => {
  it('allows only http and https pages', () => {
    for (const url of ['https://example.com/a?b=1', 'http://example.com'])
      expect(isWebAddress(url)).toBe(true)
    for (const url of [
      'javascript:alert(1)',
      'data:text/html,x',
      'mailto:a@b.ca',
      '//example.com',
      '/path',
      'https://exa mple.com',
      'https://',
    ])
      expect(isWebAddress(url)).toBe(false)
  })

  it('makes a mail link that cannot carry headers', () => {
    expect(mailLink('a.b+c@example.com')).toBe('mailto:a.b%2Bc@example.com')
    expect(mailLink('a@b.ca?bcc=x@y.ca')).toBeNull()
    expect(mailLink('a@b.ca&body=1')).toBe('mailto:a@b.ca%26body%3D1')
    expect(mailLink('a@b.ca, c@d.ca')).toBeNull()
    expect(mailLink('nobody')).toBeNull()
  })
})
