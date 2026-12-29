import { describe, expect, it } from 'vitest'

import { navigationForCapabilities } from './capabilities'

describe('navigationForCapabilities', () => {
  it('shows only member destinations for club access', () => {
    expect(
      navigationForCapabilities({
        clubAccess: true,
        boardMember: false,
        editor: false,
        administrator: false,
        superuser: false,
      }),
    ).toEqual([
      {
        label: 'Dashboard',
        to: '/',
        description: 'Open dashboard.',
      },
      {
        label: 'Account',
        to: '/account',
        description: 'View your account and permissions.',
      },
      {
        label: 'Contact',
        to: '/contact',
        description: 'Find USSTM contact details.',
      },
      {
        label: 'Resources',
        to: '/resources',
        description: 'Useful links and resources.',
      },
      {
        label: 'Events',
        to: '/events',
        description: 'Create and manage events for your club.',
      },
      {
        label: 'Club Access',
        to: '/account',
        hash: 'clubs',
        description: 'Manage club access.',
      },
      {
        label: 'Office Hours',
        to: '/office-hours',
        description: 'View and book Office Hours shifts.',
      },
      {
        label: 'EPH 442B Room Booking',
        to: '/room-b',
        description: 'View EPH 442B availability and manage reservations.',
      },
    ])
  })

  it('shows a Board Member account shortcut only with Board Member authority', () => {
    expect(
      navigationForCapabilities({
        clubAccess: false,
        boardMember: true,
        editor: false,
        administrator: false,
        superuser: false,
      }),
    ).toEqual([
      {
        label: 'Dashboard',
        to: '/',
        description: 'Open dashboard.',
      },
      {
        label: 'Account',
        to: '/account',
        description: 'View your account and permissions.',
      },
      {
        label: 'Contact',
        to: '/contact',
        description: 'Find USSTM contact details.',
      },
      {
        label: 'Resources',
        to: '/resources',
        description: 'Useful links and resources.',
      },
      {
        label: 'Events',
        to: '/events',
        description: 'See events from every club.',
      },
      {
        label: 'Board Member',
        to: '/account',
        hash: 'board-position',
        description: 'Manage USSTM board member details.',
      },
      {
        label: 'Office Hours',
        to: '/office-hours',
        description: 'View and book Office Hours shifts.',
      },
      {
        label: 'EPH 442B Room Booking',
        to: '/room-b',
        description: 'View EPH 442B availability and manage reservations.',
      },
    ])
  })

  it('gives the Superuser the administrator destinations', () => {
    expect(
      navigationForCapabilities({
        clubAccess: false,
        boardMember: false,
        editor: false,
        administrator: false,
        superuser: true,
      }),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ to: '/admin/pages' }),
        {
          label: 'Members',
          to: '/admin/members',
          description: 'Manage USSTM members.',
          section: 'admin',
        },
        {
          label: 'Clubs',
          to: '/admin/clubs',
          description: 'Manage USSTM clubs.',
          section: 'admin',
        },
      ]),
    )
  })

  it('adds all administration destinations for an administrator', () => {
    expect(
      navigationForCapabilities({
        clubAccess: false,
        boardMember: false,
        editor: false,
        administrator: true,
        superuser: false,
      }),
    ).toEqual([
      {
        label: 'Dashboard',
        to: '/',
        description: 'Open dashboard.',
      },
      {
        label: 'Account',
        to: '/account',
        description: 'View your account and permissions.',
      },
      {
        label: 'Contact',
        to: '/contact',
        description: 'Find USSTM contact details.',
      },
      {
        label: 'Resources',
        to: '/resources',
        description: 'Useful links and resources.',
      },
      {
        label: 'Events',
        to: '/events',
        description: 'Create and manage events for your club.',
      },
      {
        label: 'Office Hours',
        to: '/office-hours',
        description: 'View and book Office Hours shifts.',
      },
      {
        label: 'EPH 442B Room Booking',
        to: '/room-b',
        description: 'View EPH 442B availability and manage reservations.',
      },
      {
        label: 'Pages',
        to: '/admin/pages',
        description: 'Write and publish website pages.',
        section: 'admin',
      },
      {
        label: 'Members',
        to: '/admin/members',
        description: 'Manage USSTM members.',
        section: 'admin',
      },
      {
        label: 'Clubs',
        to: '/admin/clubs',
        description: 'Manage USSTM clubs.',
        section: 'admin',
      },
      {
        label: 'Manage Resources',
        to: '/admin/resources',
        description: 'Manage resources.',
        section: 'admin',
      },
      {
        label: 'Board Members',
        to: '/admin/board-members',
        description: 'Manage board members.',
        section: 'admin',
      },
      {
        label: 'Audit History',
        to: '/admin/audit-history',
        description: 'View audit history.',
        section: 'admin',
      },
    ])
  })
})

describe('Club profile navigation', () => {
  const capabilities = {
    clubAccess: true,
    boardMember: false,
    editor: false,
    administrator: false,
    superuser: false,
  }

  it('is shown only to people who can edit a Club profile', () => {
    expect(
      navigationForCapabilities({ ...capabilities, clubProfile: true }),
    ).toContainEqual(expect.objectContaining({ to: '/clubs' }))
    expect(
      navigationForCapabilities({ ...capabilities, clubProfile: false }),
    ).not.toContainEqual(expect.objectContaining({ to: '/clubs' }))
  })
})

describe('Editor navigation', () => {
  it('adds read-only Events and Pages to what any signed-in Member sees', () => {
    const navigation = navigationForCapabilities({
      clubAccess: false,
      boardMember: false,
      editor: true,
      administrator: false,
      superuser: false,
    })

    expect(navigation.map((item) => item.to)).toEqual([
      '/',
      '/account',
      '/contact',
      '/resources',
      '/events',
      '/office-hours',
      '/room-b',
      '/admin/pages',
    ])
  })
})
