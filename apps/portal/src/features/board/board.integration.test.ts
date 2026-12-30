import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import publicBoard from '../../../server/public-board.js'
import { getDb } from '../../db/index.js'
import { USSTM_CLUB_ID } from '../../db/seed/usstm-club.js'
import {
  administrators,
  auditEntries,
  boardMembers,
  clubAccess,
  members,
} from '../../db/schema.js'
import {
  deactivateAdministrator,
  revokeBoardPositionFromAdministrator,
} from '../admin/administrators.js'
import {
  browseBoardMembers,
  revokeBoardAuthority,
  updateBoardProfile,
} from '../admin/board-members.js'
import { deactivateMember } from '../admin/members.js'

import { boardProfileInput } from './board-profile-input.js'

const describeWithDatabase = process.env.DATABASE_URL ? describe : describe.skip
const url = 'https://portal.test/api/v1/board'
const actorEmail = 'superuser@example.com'
const superuser = { kind: 'superuser' as const, email: actorEmail }
const administrator = {
  kind: 'administrator' as const,
  email: 'admin@example.com',
}

async function createBoardMember(
  displayName: string,
  values: Partial<typeof boardMembers.$inferInsert> = {},
  { isAdministrator = false } = {},
) {
  const [member] = await getDb()
    .insert(members)
    .values({
      displayName,
      email: `private-${crypto.randomUUID()}@example.com`,
    })
    .returning()
  if (isAdministrator) {
    await getDb()
      .insert(clubAccess)
      .values({ clubId: USSTM_CLUB_ID, memberId: member.id })
    await getDb().insert(administrators).values({ memberId: member.id })
  }
  await getDb()
    .insert(boardMembers)
    .values({ boardPosition: 'President', ...values, memberId: member.id })
  return member
}

async function readBoard() {
  const response = await publicBoard(new Request(url))
  const body = (await response.json()) as {
    boardMembers: Array<Record<string, unknown>>
  }
  return body.boardMembers
}

const names = async () => (await readBoard()).map((entry) => entry.name)

const profile = (memberId: string) => ({
  memberId,
  group: 'director' as const,
  displayOrder: 3,
  publicEmail: 'vp@example.com',
  showOnWebsite: false,
})

describeWithDatabase('public board API', () => {
  it('publishes only the public fields', async () => {
    const member = await createBoardMember('Ada', {
      group: 'executive',
      publicEmail: 'president@example.com',
      photoKey: 'photos/ada.webp',
      displayOrder: 7,
    })

    const board = await readBoard()

    expect(board).toEqual([
      {
        name: 'Ada',
        position: 'President',
        group: 'executive',
        photoUrl: '/local-files/photos/ada.webp',
        publicEmail: 'president@example.com',
      },
    ])
    const text = JSON.stringify(board)
    expect(text).not.toContain(member.id)
    expect(text).not.toContain(member.email)
  })

  it('shows a new Board Member by default, and hides hidden ones', async () => {
    await createBoardMember('Shown')
    await createBoardMember('Hidden', { showOnWebsite: false })

    expect(await readBoard()).toEqual([
      {
        name: 'Shown',
        position: 'President',
        group: null,
        photoUrl: null,
        publicEmail: null,
      },
    ])
  })

  it('omits revoked and deactivated Board Members', async () => {
    const revoked = await createBoardMember('Revoked')
    const deactivated = await createBoardMember('Deactivated')
    const inactive = await createBoardMember('Inactive record')
    const revokedAdmin = await createBoardMember(
      'Revoked Admin',
      {},
      { isAdministrator: true },
    )
    const deactivatedAdmin = await createBoardMember(
      'Deactivated Admin',
      {},
      { isAdministrator: true },
    )
    await createBoardMember('Current', {}, { isAdministrator: true })
    expect(await names()).toHaveLength(6)

    await revokeBoardAuthority({ actorEmail, memberId: revoked.id })
    await deactivateMember({ actorEmail, memberId: deactivated.id })
    await revokeBoardPositionFromAdministrator({
      actorEmail,
      memberId: revokedAdmin.id,
    })
    await deactivateAdministrator({
      actorEmail,
      memberId: deactivatedAdmin.id,
    })
    // Even a record left behind for a deactivated Member is not published.
    await getDb()
      .update(members)
      .set({ lifecycle: 'deactivated' })
      .where(eq(members.id, inactive.id))

    expect(await names()).toEqual(['Current'])
  })

  it('orders by display order, then name', async () => {
    await createBoardMember('Zed', { displayOrder: 1 })
    await createBoardMember('Cy', { displayOrder: 2 })
    await createBoardMember('Bo', { displayOrder: 2 })
    await createBoardMember('Al', { displayOrder: 10 })

    expect(await names()).toEqual(['Zed', 'Bo', 'Cy', 'Al'])
  })

  it('serves cacheable, credential-free GET and HEAD only', async () => {
    const get = await publicBoard(new Request(url))
    const head = await publicBoard(new Request(url, { method: 'HEAD' }))
    const post = await publicBoard(new Request(url, { method: 'POST' }))

    for (const response of [get, head, post]) {
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*')
      expect(response.headers.get('Cache-Control')).toBe('public, max-age=60')
    }
    expect(head.status).toBe(200)
    expect(await head.text()).toBe('')
    expect(post.status).toBe(405)
    expect(post.headers.get('Allow')).toBe('GET, HEAD')
  })
})

describeWithDatabase('Board Member public profile', () => {
  async function recordOf(memberId: string) {
    const [record] = await getDb()
      .select()
      .from(boardMembers)
      .where(eq(boardMembers.memberId, memberId))
    return record
  }

  async function auditFor(memberId: string) {
    return getDb()
      .select()
      .from(auditEntries)
      .where(eq(auditEntries.targetId, memberId))
  }

  it.each([administrator, superuser])(
    'is set by an $kind and audited',
    async (actor) => {
      const member = await createBoardMember('Edited')
      const { memberId, ...values } = profile(member.id)

      await updateBoardProfile({ actor, memberId, ...values })

      expect(await recordOf(member.id)).toMatchObject(values)
      expect(await auditFor(member.id)).toEqual([
        expect.objectContaining({
          action: 'board_member.updated',
          actorEmail: actor.email,
          changedValues: values,
          targetType: 'member',
        }),
      ])
    },
  )

  it('cannot be set by a Board Member, even for themselves', async () => {
    const member = await createBoardMember('Self')

    await expect(
      updateBoardProfile({
        actor: { kind: 'member', email: member.email },
        ...profile(member.id),
      }),
    ).rejects.toThrow('Access denied')
    expect(await recordOf(member.id)).toMatchObject({ showOnWebsite: true })
  })

  it("lets only the Superuser change an Administrator's profile", async () => {
    const admin = await createBoardMember(
      'Admin Exec',
      {},
      { isAdministrator: true },
    )

    for (const email of [administrator.email, admin.email]) {
      await expect(
        updateBoardProfile({
          actor: { kind: 'administrator', email },
          ...profile(admin.id),
        }),
      ).rejects.toThrow('Member not available for administration')
    }
    expect(await auditFor(admin.id)).toEqual([])

    await updateBoardProfile({ actor: superuser, ...profile(admin.id) })

    expect(await recordOf(admin.id)).toMatchObject({ group: 'director' })
    expect((await browseBoardMembers()).map((e) => e.memberId)).not.toContain(
      admin.id,
    )
    expect(
      (await browseBoardMembers({ includeAdministrators: true })).find(
        (entry) => entry.memberId === admin.id,
      ),
    ).toMatchObject({ isAdministrator: true, displayOrder: 3 })
  })

  it('validates and normalizes input', () => {
    const input = profile(crypto.randomUUID())

    expect(
      boardProfileInput.parse({
        ...input,
        group: '',
        publicEmail: ' VP@Example.COM ',
      }),
    ).toMatchObject({ group: null, publicEmail: 'vp@example.com' })
    expect(
      boardProfileInput.parse({ ...input, publicEmail: '  ' }).publicEmail,
    ).toBeNull()
    for (const invalid of [
      { group: 'president' },
      { displayOrder: -1 },
      { displayOrder: 1.5 },
      { displayOrder: 10_000 },
      { publicEmail: 'not-an-email' },
    ]) {
      expect(
        boardProfileInput.safeParse({ ...input, ...invalid }).success,
      ).toBe(false)
    }
  })

  it.each([
    ['board_members_display_order_not_negative', { displayOrder: -1 }],
    ['board_members_public_email_normalized', { publicEmail: 'A@b.co' }],
    [
      'board_members_public_email_length',
      { publicEmail: `${'a'.repeat(250)}@b.co` },
    ],
    ['board_members_photo_key_format', { photoKey: 'logos/a.webp' }],
  ])('is constrained in the database by %s', async (constraint, values) => {
    await expect(createBoardMember('Invalid', values)).rejects.toMatchObject({
      cause: { constraint },
    })
  })
})
