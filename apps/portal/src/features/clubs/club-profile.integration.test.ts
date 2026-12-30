import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import publicClubs from '../../../server/public-clubs.js'
import { getDb } from '../../db/index.js'
import { USSTM_CLUB_ID } from '../../db/seed/usstm-club.js'
import { auditEntries, clubAccess, clubs, members } from '../../db/schema.js'
import { archiveClub } from '../admin/clubs.js'
import {
  editClubProfile,
  listEditableClubProfiles,
  overrideEditClubProfile,
  requireClubProfileMember,
} from './club-profile.js'

const describeWithDatabase = process.env.DATABASE_URL ? describe : describe.skip

const profile = {
  description: 'We play table tennis.',
  instagramUrl: 'https://instagram.com/tabletennis',
  linkUrl: 'https://example.com/',
  publicEmail: 'hello@example.com',
}

async function createClubRow(name: string) {
  const [club] = await getDb()
    .insert(clubs)
    .values({
      contactEmail: `private-${name}@example.com`,
      fullName: name,
      shortName: name,
    })
    .returning()
  return club
}

async function createMember(...clubIds: Array<string>) {
  const [member] = await getDb()
    .insert(members)
    .values({
      displayName: 'Profile Editor',
      email: `member-${crypto.randomUUID()}@example.com`,
    })
    .returning()
  if (clubIds.length)
    await getDb()
      .insert(clubAccess)
      .values(clubIds.map((clubId) => ({ clubId, memberId: member.id })))
  return member
}

async function storedClub(id: string) {
  const [club] = await getDb().select().from(clubs).where(eq(clubs.id, id))
  return club
}

async function auditFor(id: string) {
  return getDb()
    .select()
    .from(auditEntries)
    .where(eq(auditEntries.targetId, id))
}

describeWithDatabase('Club profile edits through Club Access', () => {
  it('saves and clears the profile without an Audit Entry or other changes', async () => {
    const club = await createClubRow('Own Club')
    const member = await createMember(club.id)
    const actor = { actorEmail: member.email, clubId: club.id }

    await editClubProfile({ ...actor, ...profile })

    expect(await storedClub(club.id)).toMatchObject({
      ...profile,
      contactEmail: club.contactEmail,
      fullName: club.fullName,
      lifecycle: 'active',
      shortName: club.shortName,
      type: null,
    })

    await editClubProfile({
      ...actor,
      description: null,
      instagramUrl: null,
      linkUrl: null,
      publicEmail: null,
    })

    expect(await storedClub(club.id)).toMatchObject({
      description: null,
      instagramUrl: null,
      linkUrl: null,
      publicEmail: null,
    })
    expect(await auditFor(club.id)).toHaveLength(0)
  })

  it('denies Members without current access to that Club', async () => {
    const club = await createClubRow('Guarded Club')
    const other = await createClubRow('Other Club')
    const outsider = await createMember(other.id)
    const removed = await createMember(club.id)
    await getDb().delete(clubAccess).where(eq(clubAccess.memberId, removed.id))
    const deactivated = await createMember(club.id)
    await getDb()
      .update(members)
      .set({ lifecycle: 'deactivated' })
      .where(eq(members.id, deactivated.id))

    for (const member of [outsider, removed, deactivated]) {
      await expect(
        editClubProfile({
          ...profile,
          actorEmail: member.email,
          clubId: club.id,
        }),
      ).rejects.toThrow('Access denied')
    }
    expect((await storedClub(club.id)).description).toBeNull()
  })

  it('denies archived and protected Clubs, even with a lingering access row', async () => {
    const archived = await createClubRow('Archived Club')
    const member = await createMember(archived.id, USSTM_CLUB_ID)
    await getDb()
      .update(clubs)
      .set({ lifecycle: 'archived' })
      .where(eq(clubs.id, archived.id))

    for (const clubId of [archived.id, USSTM_CLUB_ID]) {
      await expect(
        editClubProfile({ ...profile, actorEmail: member.email, clubId }),
      ).rejects.toThrow('Access denied')
      expect((await storedClub(clubId)).description).toBeNull()
    }
    await expect(listEditableClubProfiles(member.email)).resolves.toEqual([])
  })

  it('lists only the Clubs the Member can edit', async () => {
    const club = await createClubRow('Listed Club')
    await createClubRow('Unlisted Club')
    const member = await createMember(club.id, USSTM_CLUB_ID)

    const editable = await listEditableClubProfiles(member.email)

    expect(editable.map((entry) => entry.id)).toEqual([club.id])
    expect(editable[0]).not.toHaveProperty('contactEmail')
  })

  it('is for Members only, so Administrator edits are always audited', () => {
    expect(
      requireClubProfileMember({ email: 'm@example.com', kind: 'member' }),
    ).toBe('m@example.com')
    for (const identity of [
      { email: 'a@example.com', kind: 'administrator' as const },
      { email: 's@example.com', kind: 'superuser' as const },
      { kind: 'anonymous' as const },
      { kind: 'denied' as const },
    ]) {
      expect(() => requireClubProfileMember(identity)).toThrow('Access denied')
    }
  })
})

describeWithDatabase('Club profile edits by Administrators', () => {
  it('sets the type and profile with an Audit Entry', async () => {
    const club = await createClubRow('Audited Club')

    await overrideEditClubProfile({
      ...profile,
      actorEmail: 'admin@example.com',
      clubId: club.id,
      type: 'course_union',
    })

    expect(await storedClub(club.id)).toMatchObject({
      ...profile,
      type: 'course_union',
    })
    expect(await auditFor(club.id)).toEqual([
      expect.objectContaining({
        action: 'club.updated',
        actorEmail: 'admin@example.com',
        changedValues: { ...profile, type: 'course_union' },
        targetType: 'club',
      }),
    ])
  })

  it('cannot edit the protected USSTM Club', async () => {
    await expect(
      overrideEditClubProfile({
        ...profile,
        actorEmail: 'admin@example.com',
        clubId: USSTM_CLUB_ID,
        type: null,
      }),
    ).rejects.toThrow('USSTM Club')
    expect((await storedClub(USSTM_CLUB_ID)).description).toBeNull()
  })

  it.each([
    ['clubs_description_length', { description: 'a'.repeat(301) }],
    ['clubs_description_trimmed', { description: ' padded ' }],
    ['clubs_instagram_url_instagram', { instagramUrl: 'https://example.com/' }],
    [
      'clubs_instagram_url_length',
      { instagramUrl: `https://instagram.com/${'a'.repeat(2048)}` },
    ],
    ['clubs_link_url_https', { linkUrl: 'http://example.com/' }],
    [
      'clubs_link_url_length',
      { linkUrl: `https://example.com/${'a'.repeat(2048)}` },
    ],
    ['clubs_public_email_normalized', { publicEmail: 'A@example.com' }],
    [
      'clubs_public_email_length',
      { publicEmail: `${'a'.repeat(250)}@example.com` },
    ],
  ])('is constrained by %s', async (constraint, values) => {
    const club = await createClubRow('Constrained Club')

    await expect(
      getDb().update(clubs).set(values).where(eq(clubs.id, club.id)),
    ).rejects.toMatchObject({ cause: { constraint } })
  })
})

describeWithDatabase('public Clubs API', () => {
  const request = (method = 'GET') =>
    publicClubs(new Request('https://portal.example/api/v1/clubs', { method }))

  it('publishes active Clubs by full name without private fields', async () => {
    const zebra = await createClubRow('ZZ Zebra Club')
    const aardvark = await createClubRow('AA Aardvark Club')
    const archived = await createClubRow('Gone Club')
    await archiveClub({
      actorEmail: 'admin@example.com',
      clubId: archived.id,
    })
    await overrideEditClubProfile({
      ...profile,
      actorEmail: 'admin@example.com',
      clubId: aardvark.id,
      type: 'student_group',
    })

    const response = await request()
    const text = await response.text()
    const body = JSON.parse(text) as { clubs: Array<Record<string, unknown>> }
    const ids = body.clubs.map((club) => club.id)

    expect(response.status).toBe(200)
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*')
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=60')
    expect(ids).not.toContain(archived.id)
    expect(ids).not.toContain(USSTM_CLUB_ID)
    expect(body.clubs.at(0)).toEqual({
      ...profile,
      fullName: aardvark.fullName,
      id: aardvark.id,
      logoUrl: null,
      shortName: aardvark.shortName,
      type: 'student_group',
    })
    expect(body.clubs.at(-1)).toEqual({
      description: null,
      fullName: zebra.fullName,
      id: zebra.id,
      instagramUrl: null,
      linkUrl: null,
      logoUrl: null,
      publicEmail: null,
      shortName: zebra.shortName,
      type: null,
    })
    expect(text).not.toContain('contactEmail')
    expect(text).not.toContain('private-')
  })

  it('supports HEAD and rejects other methods', async () => {
    const head = await request('HEAD')
    expect(head.status).toBe(200)
    expect(head.headers.get('Cache-Control')).toBe('public, max-age=60')
    expect(head.headers.get('Access-Control-Allow-Origin')).toBe('*')
    expect(await head.text()).toBe('')

    const post = await request('POST')
    expect(post.status).toBe(405)
    expect(post.headers.get('Allow')).toBe('GET, HEAD')
    expect(post.headers.get('Access-Control-Allow-Origin')).toBe('*')
  })
})
