import { describe, expect, it } from 'vitest'

import {
  administratorClubProfileInput,
  clubProfileInput,
} from './club-profile-input.js'

const empty = {
  clubId: '51c3e4b2-350c-4654-b5c4-bf0411ec738e',
  description: '',
  instagramUrl: '',
  linkUrl: '',
  publicEmail: '',
}

describe('Club profile input', () => {
  it('clears empty fields', () => {
    expect(
      administratorClubProfileInput.parse({
        ...empty,
        description: '   ',
        type: '',
      }),
    ).toEqual({
      clubId: empty.clubId,
      description: null,
      instagramUrl: null,
      linkUrl: null,
      publicEmail: null,
      type: null,
    })
  })

  it('trims and normalizes values', () => {
    expect(
      clubProfileInput.parse({
        ...empty,
        description: '  Hello  ',
        instagramUrl: ' HTTPS://WWW.Instagram.com/club ',
        linkUrl: 'https://example.com',
        publicEmail: ' Hello@Example.COM ',
      }),
    ).toMatchObject({
      description: 'Hello',
      instagramUrl: 'https://www.instagram.com/club',
      linkUrl: 'https://example.com/',
      publicEmail: 'hello@example.com',
    })
  })

  it('drops the type from a Member edit', () => {
    expect(
      clubProfileInput.parse({ ...empty, type: 'course_union' }),
    ).not.toHaveProperty('type')
  })

  it('accepts a description of exactly 300 characters', () => {
    expect(
      clubProfileInput.safeParse({ ...empty, description: 'a'.repeat(300) })
        .success,
    ).toBe(true)
  })

  it.each([
    ['description', 'a'.repeat(301)],
    ['instagramUrl', 'http://instagram.com/club'],
    ['instagramUrl', 'https://example.com/club'],
    ['instagramUrl', 'https://instagram.com.example.com/club'],
    ['instagramUrl', 'https://user@instagram.com/club'],
    ['instagramUrl', '@club'],
    ['linkUrl', 'http://example.com'],
    ['linkUrl', 'javascript:alert(1)'],
    ['linkUrl', 'https:example.com'],
    ['linkUrl', `https://example.com/${'a'.repeat(2048)}`],
    ['publicEmail', 'not-an-email'],
  ])('rejects %s %s', (field, value) => {
    expect(
      clubProfileInput.safeParse({ ...empty, [field]: value }).success,
    ).toBe(false)
  })
})
