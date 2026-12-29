import { describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'

import { getDb } from '../../db/index.js'
import {
  auditEntries,
  boardMembers,
  clubAccess,
  clubs,
  eventOrganizers,
  events,
  members,
} from '../../db/schema.js'

import {
  createEvent,
  deleteEvent,
  editEvent,
  listEvents,
  overrideCreateEvent,
  overrideDeleteEvent,
  overrideEditEvent,
} from './events'
import { replaceEventOrganizers } from './event-organizers'

const describeWithDatabase = process.env.DATABASE_URL ? describe : describe.skip

describeWithDatabase('Club Events', () => {
  it('creates an Event only for an active Club the Member can access', async () => {
    const { club, member } = await createAuthorizedMember()
    const db = getDb()
    const event = await createEvent({
      ...eventInput(club.id),
      actorEmail: member.email,
    })

    expect(event.owningClubId).toBe(club.id)
    expect(event.creatorMemberId).toBe(member.id)
    await expect(
      createEvent({
        ...eventInput(crypto.randomUUID()),
        actorEmail: member.email,
      }),
    ).rejects.toThrow('Access denied')

    await db
      .update(clubs)
      .set({ lifecycle: 'archived' })
      .where(eq(clubs.id, club.id))
    await expect(
      createEvent({ ...eventInput(club.id), actorEmail: member.email }),
    ).rejects.toThrow('Access denied')
  })

  it('searches accessible Events and paginates upcoming results', async () => {
    const { club, member } = await createAuthorizedMember()
    const db = getDb()
    await db.insert(events).values(
      Array.from({ length: 21 }, (_, index) => ({
        ...eventInput(club.id),
        description: `A detailed searchable event description number ${index}.`,
        endAt: new Date(
          `2030-01-${String(index + 1).padStart(2, '0')}T16:00:00Z`,
        ),
        startAt: new Date(
          `2030-01-${String(index + 1).padStart(2, '0')}T14:00:00Z`,
        ),
        title: `Searchable Event ${index}`,
      })),
    )

    const firstPage = await listEvents({
      actorEmail: member.email,
      now: new Date('2029-01-01T00:00:00Z'),
      page: 1,
      search: club.shortName,
      view: 'upcoming',
    })
    const secondPage = await listEvents({
      actorEmail: member.email,
      now: new Date('2029-01-01T00:00:00Z'),
      page: 2,
      search: club.shortName,
      view: 'upcoming',
    })

    expect(firstPage.entries).toHaveLength(20)
    expect(secondPage.entries).toHaveLength(1)
    expect(firstPage.total).toBe(21)
  })

  it('includes ongoing Events in upcoming and orders past Events by end descending', async () => {
    const { club, member } = await createAuthorizedMember()
    const db = getDb()
    await db.insert(events).values([
      {
        ...eventInput(club.id),
        endAt: new Date('2030-01-03T12:00:00Z'),
        startAt: new Date('2030-01-03T10:00:00Z'),
        title: 'Future Event',
      },
      {
        ...eventInput(club.id),
        endAt: new Date('2030-01-01T13:00:00Z'),
        startAt: new Date('2030-01-01T11:00:00Z'),
        title: 'Ongoing Event',
      },
      {
        ...eventInput(club.id),
        endAt: new Date('2029-12-31T12:00:00Z'),
        startAt: new Date('2029-12-31T10:00:00Z'),
        title: 'Older Event',
      },
      {
        ...eventInput(club.id),
        endAt: new Date('2030-01-01T11:00:00Z'),
        startAt: new Date('2030-01-01T09:00:00Z'),
        title: 'Latest Past Event',
      },
    ])

    const now = new Date('2030-01-01T12:00:00Z')
    const upcoming = await listEvents({
      actorEmail: member.email,
      search: club.shortName,
      now,
      page: 1,
      view: 'upcoming',
    })
    const past = await listEvents({
      actorEmail: member.email,
      search: club.shortName,
      now,
      page: 1,
      view: 'past',
    })

    expect(upcoming.entries.map((event) => event.title)).toEqual([
      'Ongoing Event',
      'Future Event',
    ])
    expect(past.entries.map((event) => event.title)).toEqual([
      'Latest Past Event',
      'Older Event',
    ])
  })

  it('enforces owner authority, lifecycle boundaries, and stale-write conflicts', async () => {
    const { club, member } = await createAuthorizedMember()
    const created = await createEvent({
      ...eventInput(club.id),
      actorEmail: member.email,
    })

    const updated = await editEvent({
      ...eventInput(club.id),
      actorEmail: member.email,
      eventId: created.id,
      title: 'Updated Event',
      updatedAt: created.updatedAt,
    })
    const db = getDb()
    const [unauthorizedMember] = await db
      .insert(members)
      .values({
        displayName: 'Unauthorized Event Member',
        email: `unauthorized-${crypto.randomUUID()}@example.com`,
      })
      .returning()
    await expect(
      editEvent({
        ...eventInput(club.id),
        actorEmail: unauthorizedMember.email,
        eventId: created.id,
        updatedAt: updated.updatedAt,
      }),
    ).rejects.toThrow('Access denied')
    await expect(
      editEvent({
        ...eventInput(club.id),
        actorEmail: member.email,
        eventId: created.id,
        title: 'Stale Event',
        updatedAt: created.updatedAt,
      }),
    ).rejects.toThrow('Reload it before saving')
    await expect(
      deleteEvent({
        actorEmail: member.email,
        confirmed: false,
        eventId: created.id,
      }),
    ).rejects.toThrow('confirmation')
    await deleteEvent({
      actorEmail: member.email,
      confirmed: true,
      eventId: created.id,
    })

    const completedEndAt = new Date(Date.now() - 60_000)
    const completedStartAt = new Date(
      completedEndAt.getTime() - 2 * 60 * 60_000,
    )
    const [completed] = await db
      .insert(events)
      .values({
        ...eventInput(club.id),
        endAt: completedEndAt,
        startAt: completedStartAt,
      })
      .returning()
    await expect(
      editEvent({
        ...eventInput(club.id),
        actorEmail: member.email,
        eventId: completed.id,
        updatedAt: completed.updatedAt,
      }),
    ).rejects.toThrow('no longer editable')
    await expect(
      deleteEvent({
        actorEmail: member.email,
        confirmed: true,
        eventId: completed.id,
      }),
    ).rejects.toThrow('no longer be deleted')
    expect(updated.lastEditorMemberId).toBe(member.id)
  })

  it('keeps Organizing Clubs distinct, retained after archive, and owner-managed', async () => {
    const { club: owner, member: ownerMember } = await createAuthorizedMember()
    const db = getDb()
    const event = await createEvent({
      ...eventInput(owner.id),
      actorEmail: ownerMember.email,
    })
    const [organizer] = await db
      .insert(clubs)
      .values({
        fullName: `Organizer ${crypto.randomUUID()}`,
        shortName: `organizer-${crypto.randomUUID()}`,
      })
      .returning()
    const [organizerMember] = await db
      .insert(members)
      .values({
        displayName: 'Organizer Member',
        email: `organizer-${crypto.randomUUID()}@example.com`,
      })
      .returning()
    await db
      .insert(clubAccess)
      .values({ clubId: organizer.id, memberId: organizerMember.id })

    await replaceEventOrganizers({
      actorEmail: ownerMember.email,
      eventId: event.id,
      organizerClubIds: [organizer.id, owner.id, organizer.id],
    })
    const organizers = await db
      .select()
      .from(eventOrganizers)
      .where(eq(eventOrganizers.eventId, event.id))
    expect(organizers).toEqual([{ eventId: event.id, clubId: organizer.id }])
    const organizerView = await listEvents({
      actorEmail: organizerMember.email,
      now: new Date('2029-01-01T00:00:00Z'),
      page: 1,
      view: 'upcoming',
    })
    expect(organizerView.entries.map((entry) => entry.id)).toContain(event.id)
    expect(
      organizerView.entries.find((entry) => entry.id === event.id)?.canManage,
    ).toBe(false)
    await expect(
      replaceEventOrganizers({
        actorEmail: organizerMember.email,
        eventId: event.id,
        organizerClubIds: [],
      }),
    ).rejects.toThrow('Access denied')

    await db
      .update(clubs)
      .set({ lifecycle: 'archived' })
      .where(eq(clubs.id, organizer.id))
    const retained = await db
      .select()
      .from(eventOrganizers)
      .where(eq(eventOrganizers.eventId, event.id))
    expect(retained).toEqual([{ eventId: event.id, clubId: organizer.id }])
    await replaceEventOrganizers({
      actorEmail: ownerMember.email,
      eventId: event.id,
      organizerClubIds: [],
    })
    const retainedAfterSave = await db
      .select()
      .from(eventOrganizers)
      .where(eq(eventOrganizers.eventId, event.id))
    expect(retainedAfterSave).toEqual([
      { eventId: event.id, clubId: organizer.id },
    ])
  })

  it('lets privileged actors manage every active Club, correct completed Events, and audits only overrides', async () => {
    const { club: firstClub, member: actor } = await createAuthorizedMember()
    const db = getDb()
    const [secondClub] = await db
      .insert(clubs)
      .values({
        fullName: `Transferred Club ${crypto.randomUUID()}`,
        shortName: `transferred-${crypto.randomUUID()}`,
      })
      .returning()
    const ordinary = await createEvent({
      ...eventInput(firstClub.id),
      actorEmail: actor.email,
    })
    expect(
      await db
        .select()
        .from(auditEntries)
        .where(eq(auditEntries.targetId, ordinary.id)),
    ).toHaveLength(0)
    const created = await overrideCreateEvent({
      ...eventInput(firstClub.id),
      actorEmail: actor.email,
    })
    await db.insert(eventOrganizers).values({
      clubId: secondClub.id,
      eventId: created.id,
    })
    const transferred = await overrideEditEvent({
      ...eventInput(secondClub.id),
      actorEmail: actor.email,
      eventId: created.id,
      updatedAt: created.updatedAt,
    })
    expect(transferred.owningClubId).toBe(secondClub.id)
    expect(transferred.creatorMemberId).toBe(actor.id)
    expect(transferred.lastEditorMemberId).toBe(actor.id)
    expect(
      await db
        .select()
        .from(eventOrganizers)
        .where(eq(eventOrganizers.eventId, created.id)),
    ).toHaveLength(0)
    await replaceEventOrganizers({
      actorEmail: actor.email,
      eventId: created.id,
      organizerClubIds: [firstClub.id],
      privileged: true,
    })

    const [completed] = await db
      .insert(events)
      .values({
        ...eventInput(firstClub.id),
        endAt: new Date('2020-01-01T16:00:00Z'),
        startAt: new Date('2020-01-01T14:00:00Z'),
      })
      .returning()
    const corrected = await overrideEditEvent({
      ...eventInput(firstClub.id),
      actorEmail: actor.email,
      endAt: new Date('2020-01-01T16:00:00Z'),
      eventId: completed.id,
      startAt: new Date('2020-01-01T14:00:00Z'),
      updatedAt: completed.updatedAt,
    })
    expect(corrected.id).toBe(completed.id)
    await expect(
      overrideDeleteEvent({ actorEmail: actor.email, eventId: completed.id }),
    ).rejects.toThrow('no longer be deleted')

    await overrideDeleteEvent({ actorEmail: actor.email, eventId: created.id })
    const audit = await db
      .select()
      .from(auditEntries)
      .where(eq(auditEntries.actorEmail, actor.email))
    expect(audit.map((entry) => entry.action)).toEqual(
      expect.arrayContaining([
        'event.created',
        'event.organizers_changed',
        'event.ownership_transferred',
        'event.updated',
        'event.deleted',
      ]),
    )
  })
})

describeWithDatabase('Unpublished Events', () => {
  const now = new Date('2029-01-01T00:00:00Z')

  it('publishes by default', async () => {
    const { club, member } = await createAuthorizedMember()
    const db = getDb()

    const [inserted] = await db
      .insert(events)
      .values(eventInput(club.id))
      .returning()
    const created = await createEvent({
      ...eventInput(club.id),
      actorEmail: member.email,
    })
    const overrideCreated = await overrideCreateEvent({
      ...eventInput(club.id),
      actorEmail: member.email,
    })

    expect(inserted.published).toBe(true)
    expect(created.published).toBe(true)
    expect(overrideCreated.published).toBe(true)
  })

  it('lets whoever can edit an Event publish or unpublish it', async () => {
    const { club, member } = await createAuthorizedMember()
    const db = getDb()
    const created = await createEvent({
      ...eventInput(club.id),
      actorEmail: member.email,
      published: false,
    })
    expect(created.published).toBe(false)

    const published = await editEvent({
      ...eventInput(club.id),
      actorEmail: member.email,
      eventId: created.id,
      published: true,
      updatedAt: created.updatedAt,
    })
    expect(published.published).toBe(true)
    const unpublished = await editEvent({
      ...eventInput(club.id),
      actorEmail: member.email,
      eventId: created.id,
      published: false,
      updatedAt: published.updatedAt,
    })
    expect(unpublished.published).toBe(false)
    // Leaving the field out must not publish the Event.
    const retitled = await editEvent({
      ...eventInput(club.id),
      actorEmail: member.email,
      eventId: created.id,
      title: 'Retitled Event',
      updatedAt: unpublished.updatedAt,
    })
    expect(retitled.published).toBe(false)

    const overridden = await overrideEditEvent({
      ...eventInput(club.id),
      actorEmail: member.email,
      eventId: created.id,
      published: true,
      updatedAt: retitled.updatedAt,
    })
    expect(overridden.published).toBe(true)
    const overrideCreated = await overrideCreateEvent({
      ...eventInput(club.id),
      actorEmail: member.email,
      published: false,
    })
    expect(overrideCreated.published).toBe(false)
    const audit = await db
      .select()
      .from(auditEntries)
      .where(eq(auditEntries.actorEmail, member.email))
    expect(audit.map((entry) => [entry.action, entry.changedValues])).toEqual(
      expect.arrayContaining([
        ['event.updated', expect.objectContaining({ published: true })],
        ['event.created', expect.objectContaining({ published: false })],
      ]),
    )
  })

  it('shows every Event across Clubs without granting any authority', async () => {
    const { club: owner, member: ownerMember } = await createAuthorizedMember()
    const { member: otherMember } = await createAuthorizedMember()
    const db = getDb()
    const [boardOnlyMember] = await db
      .insert(members)
      .values({
        displayName: 'Board Only Member',
        email: `board-${crypto.randomUUID()}@example.com`,
      })
      .returning()
    await db
      .insert(boardMembers)
      .values({ boardPosition: 'Director', memberId: boardOnlyMember.id })
    const unpublished = await createEvent({
      ...eventInput(owner.id),
      actorEmail: ownerMember.email,
      published: false,
    })
    const published = await createEvent({
      ...eventInput(owner.id),
      actorEmail: ownerMember.email,
    })
    const list = (actorEmail: string, canManageAll?: boolean) =>
      listEvents({
        actorEmail,
        canManageAll,
        now,
        page: 1,
        search: owner.shortName,
        view: 'upcoming',
      })

    for (const viewer of [otherMember, boardOnlyMember]) {
      const view = await list(viewer.email)
      expect(view.total).toBe(2)
      expect(view.entries).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            canManage: false,
            id: unpublished.id,
            published: false,
          }),
          expect.objectContaining({
            canManage: false,
            id: published.id,
            published: true,
          }),
        ]),
      )
      await expect(
        editEvent({
          ...eventInput(owner.id),
          actorEmail: viewer.email,
          eventId: unpublished.id,
          published: true,
          updatedAt: unpublished.updatedAt,
        }),
      ).rejects.toThrow('Access denied')
      await expect(
        deleteEvent({
          actorEmail: viewer.email,
          confirmed: true,
          eventId: unpublished.id,
        }),
      ).rejects.toThrow('Access denied')
      await expect(
        replaceEventOrganizers({
          actorEmail: viewer.email,
          eventId: unpublished.id,
          organizerClubIds: [],
        }),
      ).rejects.toThrow('Access denied')
    }

    const superuser = await list('superuser@example.com', true)
    expect(superuser.entries.map((entry) => entry.id).sort()).toEqual(
      [unpublished.id, published.id].sort(),
    )
  })
})

async function createAuthorizedMember() {
  const db = getDb()
  const suffix = crypto.randomUUID()
  const [club] = await db
    .insert(clubs)
    .values({
      fullName: `Events Club ${suffix}`,
      shortName: `events-${suffix}`,
    })
    .returning()
  const [member] = await db
    .insert(members)
    .values({
      displayName: 'Event Member',
      email: `events-${suffix}@example.com`,
    })
    .returning()
  await db.insert(clubAccess).values({ clubId: club.id, memberId: member.id })
  return { club, member }
}

function eventInput(owningClubId: string) {
  return {
    address: '40 Gould Street, Toronto',
    creatorMemberId: null,
    description: 'A detailed event description for integration testing.',
    endAt: new Date('2030-01-01T16:00:00Z'),
    lastEditorMemberId: null,
    location: 'Student Centre',
    owningClubId,
    startAt: new Date('2030-01-01T14:00:00Z'),
    title: 'Integration Event',
  }
}
