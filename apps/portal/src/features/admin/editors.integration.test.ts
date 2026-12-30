import { signSession } from '@usstm/auth-session'
import { eq } from 'drizzle-orm'
import { exportJWK, generateKeyPair } from 'jose'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { PortalIdentity } from '../../auth/access.js'
import { admitPortalCookie } from '../../auth/admission.js'
import { navigationForCapabilities } from '../../auth/capabilities.js'
import { resolvePortalIdentity } from '../../auth/identity.js'
import { getPortalShell } from '../../auth/shell.js'
import { getDb } from '../../db/index.js'
import {
  auditEntries,
  clubAccess,
  clubs,
  editors,
  events,
  members,
} from '../../db/schema.js'
import { USSTM_CLUB_ID } from '../../db/seed/usstm-club.js'
import * as boardPhotoActions from '../board/board-photo-actions.js'
import * as clubProfileActions from '../clubs/club-profile-actions.js'
import * as eventActions from '../events/event-actions.js'
import { addDays } from '../office-hours/calendar.js'
import * as officeHoursActions from '../office-hours/calendar-actions.js'
import * as resourceActions from '../resources/resource-actions.js'
import * as roomBActions from '../room-b/actions.js'
import { roomBWeek } from '../room-b/policy.js'
import * as administratorActions from './actions.js'
import {
  deactivateAdministrator,
  grantAdministrator,
  reactivateAdministrator,
  revokeAdministrator,
} from './administrators.js'
import { getAuditHistory } from './audit-history-actions.js'
import * as boardActions from './board-member-actions.js'
import { grantBoardAuthority, revokeBoardAuthority } from './board-members.js'
import * as clubActions from './club-actions.js'
import { archiveClub } from './clubs.js'
import * as editorActions from './editor-actions.js'
import { grantEditor, revokeEditor } from './editors.js'
import * as memberActions from './member-actions.js'
import {
  createMemberWithClubAccess,
  deactivateMember,
  reactivateMember,
  revokeClubAccess,
} from './members.js'

// Calls server functions directly, as the signed-in identity set by each test.
vi.mock('@tanstack/react-start', () => {
  const builder = {
    inputValidator: () => builder,
    validator: () => builder,
    handler:
      (handler: (input: { data: unknown }) => unknown) =>
      async (input?: { data: unknown }) =>
        handler(input ?? { data: undefined }),
  }
  return {
    createServerFn: () => builder,
    createServerOnlyFn: (fn: unknown) => fn,
  }
})
vi.mock('../../auth/identity.js', () => ({ resolvePortalIdentity: vi.fn() }))

const describeWithDatabase = process.env.DATABASE_URL ? describe : describe.skip

const superuser = {
  email: 'superuser@example.com',
  kind: 'superuser',
} satisfies PortalIdentity
const administrator: PortalIdentity = {
  email: 'admin@example.com',
  kind: 'administrator',
}
const actorEmail = 'admin@example.com'

let privateKey: CryptoKey

beforeAll(async () => {
  const pair = await generateKeyPair('ES256', { extractable: true })
  privateKey = pair.privateKey
  vi.stubEnv(
    'PORTAL_AUTH_PUBLIC_JWK',
    JSON.stringify(await exportJWK(pair.publicKey)),
  )
  vi.stubEnv('PORTAL_AUTH_ISSUER', 'usstm-auth')
  vi.stubEnv('PORTAL_AUTH_KEY_ID', 'test')
  vi.stubEnv('PORTAL_SUPERUSER_EMAIL', superuser.email)
})

afterAll(() => vi.unstubAllEnvs())

function email() {
  return `editor-${crypto.randomUUID()}@example.com`
}

function createEditor() {
  return createMemberWithClubAccess({
    actorEmail,
    clubIds: [],
    displayName: 'Website Editor',
    editor: true,
    email: email(),
  })
}

async function createClubRow() {
  const name = `club-${crypto.randomUUID().slice(0, 8)}`
  const [club] = await getDb()
    .insert(clubs)
    .values({ fullName: name, shortName: name })
    .returning()
  return club
}

async function createMember(...clubIds: Array<string>) {
  return createMemberWithClubAccess({
    actorEmail,
    clubIds,
    displayName: 'Member',
    email: email(),
  })
}

async function createAdministrator() {
  return createMemberWithClubAccess({
    actorEmail: superuser.email,
    administrator: true,
    clubIds: [],
    displayName: 'Administrator',
    email: email(),
  })
}

async function lifecycleOf(memberId: string) {
  const [member] = await getDb()
    .select({ lifecycle: members.lifecycle })
    .from(members)
    .where(eq(members.id, memberId))
  return member.lifecycle
}

async function isEditor(memberId: string) {
  const grants = await getDb()
    .select()
    .from(editors)
    .where(eq(editors.memberId, memberId))
  return grants.length === 1
}

async function auditFor(targetId: string, action: string) {
  const entries = await getDb()
    .select()
    .from(auditEntries)
    .where(eq(auditEntries.targetId, targetId))
  return entries
    .filter((entry) => entry.action === action)
    .map((entry) => entry.changedValues)
}

async function signIn(address: string) {
  const token = await signSession(
    {
      audience: 'portal',
      email: address,
      issuedAt: Math.floor(Date.now() / 1000),
    },
    { key: privateKey, keyId: 'test' },
  )
  return admitPortalCookie(`__Host-portal-session=${token}`)
}

describeWithDatabase('Editor sign-in', () => {
  it('admits a Member whose only grant is Editor, until it is revoked', async () => {
    const editor = await createEditor()

    expect(await signIn(editor.email)).toEqual({
      email: editor.email,
      kind: 'member',
    })
    expect(await auditFor(editor.id, 'member.created')).toEqual([
      expect.objectContaining({ clubIds: [], editorGrant: true }),
    ])

    await revokeEditor({ actor: administrator, memberId: editor.id })

    expect(await signIn(editor.email)).toEqual({ kind: 'denied' })
  })

  it('shows the grant and only what any signed-in Member sees, plus Events and Pages', async () => {
    const editor = await createEditor()
    vi.mocked(resolvePortalIdentity).mockResolvedValue({
      email: editor.email,
      kind: 'member',
    })

    const shell = await getPortalShell()
    if (shell.kind !== 'member') throw new Error('Expected a Member')

    expect(shell.account.grants).toEqual(['Editor'])
    expect(shell.capabilities).toEqual({
      clubAccess: false,
      boardMember: false,
      editor: true,
      administrator: false,
      superuser: false,
      clubProfile: false,
    })
    expect(
      navigationForCapabilities(shell.capabilities).map((item) => item.to),
    ).toEqual([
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

  it('provisions an Editor alone, but still refuses a Member with no grant', async () => {
    vi.mocked(resolvePortalIdentity).mockResolvedValue(administrator)
    const address = email()

    await expect(
      memberActions.createMemberAction({
        data: { clubIds: [], displayName: 'No Grant', email: address },
      }),
    ).rejects.toThrow('At least one Club Access grant is required')
    const editor = await memberActions.createMemberAction({
      data: {
        clubIds: [],
        displayName: 'Only Editor',
        editor: true,
        email: address,
      },
    })

    expect(await isEditor(editor.id)).toBe(true)
  })
})

describeWithDatabase('Editor authority', () => {
  it('lets Administrators and the Superuser grant and revoke, with audit entries', async () => {
    const member = await createMember(USSTM_CLUB_ID)

    for (const actor of [administrator, superuser]) {
      vi.mocked(resolvePortalIdentity).mockResolvedValue(actor)
      await editorActions.grantEditorAction({ data: { memberId: member.id } })
      expect(await isEditor(member.id)).toBe(true)
      await editorActions.revokeEditorAction({ data: { memberId: member.id } })
      expect(await isEditor(member.id)).toBe(false)
    }

    expect(await lifecycleOf(member.id)).toBe('active')
    expect(await auditFor(member.id, 'editor.granted')).toEqual([
      { lifecycle: 'active', reactivated: false },
      { lifecycle: 'active', reactivated: false },
    ])
    expect(await auditFor(member.id, 'editor.revoked')).toEqual([
      { deactivated: false },
      { deactivated: false },
    ])
  })

  it('lets only the Superuser change it for an Administrator', async () => {
    const target = await createAdministrator()
    const change = { memberId: target.id }

    await expect(
      grantEditor({ actor: administrator, ...change }),
    ).rejects.toThrow('Member not available for administration')
    await grantEditor({ actor: superuser, ...change })
    await expect(
      revokeEditor({ actor: administrator, ...change }),
    ).rejects.toThrow('Member not available for administration')
    expect(await isEditor(target.id)).toBe(true)
    await revokeEditor({ actor: superuser, ...change })

    expect(await isEditor(target.id)).toBe(false)
    expect(await lifecycleOf(target.id)).toBe('active')
  })

  it('refuses other identities and grants that do not exist', async () => {
    const member = await createMember(USSTM_CLUB_ID)

    const others: Array<PortalIdentity> = [
      { kind: 'anonymous' },
      { kind: 'denied' },
      { email: member.email, kind: 'member' },
    ]
    for (const actor of others) {
      await expect(grantEditor({ actor, memberId: member.id })).rejects.toThrow(
        'Access denied',
      )
      await expect(
        revokeEditor({ actor, memberId: member.id }),
      ).rejects.toThrow('Access denied')
    }
    await expect(
      revokeEditor({ actor: administrator, memberId: member.id }),
    ).rejects.toThrow('Editor not found')
    expect(await isEditor(member.id)).toBe(false)
  })
})

describeWithDatabase('The last-grant rule with Editor', () => {
  it('keeps an Editor active when their last Club Access is revoked', async () => {
    const editor = await createEditor()
    const club = await createClubRow()
    await getDb()
      .insert(clubAccess)
      .values({ clubId: club.id, memberId: editor.id })

    await revokeClubAccess({ actorEmail, clubId: club.id, memberId: editor.id })

    expect(await lifecycleOf(editor.id)).toBe('active')
    expect(await auditFor(editor.id, 'club_access.revoked')).toEqual([
      { clubId: club.id, deactivated: false },
    ])

    await revokeEditor({ actor: administrator, memberId: editor.id })

    expect(await lifecycleOf(editor.id)).toBe('deactivated')
    expect(await auditFor(editor.id, 'editor.revoked')).toEqual([
      { deactivated: true },
    ])
  })

  it('keeps an Editor active when Board Member authority is revoked', async () => {
    const editor = await createEditor()
    await grantBoardAuthority({
      actor: administrator,
      boardPosition: 'Treasurer',
      memberId: editor.id,
    })

    await revokeBoardAuthority({ actorEmail, memberId: editor.id })

    expect(await lifecycleOf(editor.id)).toBe('active')
    expect(await auditFor(editor.id, 'board_member.revoked')).toEqual([
      expect.objectContaining({ deactivated: false }),
    ])
  })

  it('keeps a Board Member active when Editor is revoked', async () => {
    const editor = await createEditor()
    await grantBoardAuthority({
      actor: administrator,
      boardPosition: 'Treasurer',
      memberId: editor.id,
    })

    await revokeEditor({ actor: administrator, memberId: editor.id })

    expect(await lifecycleOf(editor.id)).toBe('active')
  })

  it('deactivates on Club archival only when no grant remains', async () => {
    const club = await createClubRow()
    const other = await createClubRow()
    const only = await createMember(club.id)
    const elsewhere = await createMember(club.id, other.id)
    const editor = await createMember(club.id)
    const board = await createMember(club.id)
    await grantEditor({ actor: administrator, memberId: editor.id })
    await grantBoardAuthority({
      actor: administrator,
      boardPosition: 'Treasurer',
      memberId: board.id,
    })

    await archiveClub({ actorEmail, clubId: club.id })

    expect(await lifecycleOf(only.id)).toBe('deactivated')
    for (const kept of [elsewhere, editor, board])
      expect(await lifecycleOf(kept.id)).toBe('active')
    expect(await auditFor(club.id, 'club.archived')).toEqual([
      expect.objectContaining({ deactivatedMemberIds: [only.id] }),
    ])
  })

  it('keeps a demoted Administrator active as an Editor', async () => {
    const target = await createAdministrator()
    await grantEditor({ actor: superuser, memberId: target.id })

    await revokeAdministrator({
      actorEmail: superuser.email,
      memberId: target.id,
    })
    await revokeClubAccess({
      actorEmail,
      clubId: USSTM_CLUB_ID,
      memberId: target.id,
    })

    expect(await lifecycleOf(target.id)).toBe('active')
    expect(await isEditor(target.id)).toBe(true)
    expect(await signIn(target.email)).toMatchObject({ kind: 'member' })
    expect(await auditFor(target.id, 'administrator.revoked')).toEqual([
      expect.objectContaining({ deactivated: false }),
    ])
  })
})

describeWithDatabase('Deactivation and reactivation of Editors', () => {
  it('removes the grant and does not restore it silently', async () => {
    const editor = await createEditor()

    await deactivateMember({ actorEmail, memberId: editor.id })
    expect(await isEditor(editor.id)).toBe(false)
    expect(await signIn(editor.email)).toEqual({ kind: 'denied' })

    await reactivateMember({
      actorEmail,
      clubIds: [USSTM_CLUB_ID],
      memberId: editor.id,
    })
    expect(await isEditor(editor.id)).toBe(false)
  })

  it('reactivates a deactivated Member who is granted Editor', async () => {
    const member = await createMember(USSTM_CLUB_ID)
    await deactivateMember({ actorEmail, memberId: member.id })

    await grantEditor({ actor: administrator, memberId: member.id })

    expect(await lifecycleOf(member.id)).toBe('active')
    expect(await signIn(member.email)).toMatchObject({ kind: 'member' })
    expect(await auditFor(member.id, 'editor.granted')).toEqual([
      { lifecycle: 'active', reactivated: true },
    ])
  })

  it('leaves reactivating a former Administrator to the Superuser', async () => {
    const target = await createAdministrator()
    await grantEditor({ actor: superuser, memberId: target.id })

    await deactivateAdministrator({
      actorEmail: superuser.email,
      memberId: target.id,
    })
    expect(await isEditor(target.id)).toBe(false)
    await expect(
      grantEditor({ actor: administrator, memberId: target.id }),
    ).rejects.toThrow('Access denied')
    await expect(
      grantBoardAuthority({
        actor: administrator,
        boardPosition: 'Treasurer',
        memberId: target.id,
      }),
    ).rejects.toThrow('Access denied')
    expect(await lifecycleOf(target.id)).toBe('deactivated')

    await reactivateAdministrator({
      actorEmail: superuser.email,
      administrator: true,
      clubIds: [],
      memberId: target.id,
    })
    expect(await isEditor(target.id)).toBe(false)

    await deactivateAdministrator({
      actorEmail: superuser.email,
      memberId: target.id,
    })
    await grantEditor({ actor: superuser, memberId: target.id })
    expect(await lifecycleOf(target.id)).toBe('active')

    await revokeEditor({ actor: superuser, memberId: target.id })
    expect(await lifecycleOf(target.id)).toBe('deactivated')
    await grantBoardAuthority({
      actor: superuser,
      boardPosition: 'Treasurer',
      memberId: target.id,
    })
    expect(await lifecycleOf(target.id)).toBe('active')
  })

  it('does not restore the grant when an Administrator grant is re-added', async () => {
    const member = await createEditor()
    await deactivateMember({ actorEmail, memberId: member.id })
    await reactivateMember({
      actorEmail,
      clubIds: [USSTM_CLUB_ID],
      memberId: member.id,
    })

    await grantAdministrator({
      actorEmail: superuser.email,
      memberId: member.id,
    })

    expect(await isEditor(member.id)).toBe(false)
  })
})

describeWithDatabase('What an Editor cannot do', () => {
  it('refuses Club, Event, Member, Board Member, Resource, and booking changes', async () => {
    const editor = await createEditor()
    const other = await createMember(USSTM_CLUB_ID)
    const [event] = await getDb().select().from(events).limit(1)
    const [club] = await getDb()
      .select()
      .from(clubs)
      .where(eq(clubs.protected, false))
      .limit(1)
    vi.mocked(resolvePortalIdentity).mockResolvedValue({
      email: editor.email,
      kind: 'member',
    })

    const memberId = other.id
    const clubId = club.id
    const eventId = event.id
    const id = crypto.randomUUID()
    const eventData = {
      address: '350 Victoria St',
      description: 'Description',
      endAt: new Date('2030-01-07T18:00:00Z'),
      location: 'SLC',
      owningClubId: clubId,
      published: true,
      startAt: new Date('2030-01-07T17:00:00Z'),
      title: 'Title',
    }
    const person = { displayName: 'Name', email: email() }
    const profile = {
      description: 'Changed',
      instagramUrl: null,
      linkUrl: null,
      publicEmail: null,
    }
    const resource = {
      category: 'finance',
      description: 'Description',
      displayOrder: 1,
      title: 'Title',
      url: 'https://example.com',
    }
    // Next week's Monday, so only authority can refuse the reservation.
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Toronto',
    }).format(new Date())
    const roomB = {
      date: addDays(roomBWeek(today), 7),
      startHour: 10,
      endHour: 11,
      owner: { kind: 'club', clubId },
    }

    const attempts: Array<[object, Record<string, unknown>]> = [
      [
        memberActions,
        {
          createMemberAction: { ...person, clubIds: [clubId] },
          editMemberAction: { ...person, confirmed: true, memberId },
          grantClubAccessAction: { clubId, memberId },
          revokeClubAccessAction: { clubId: USSTM_CLUB_ID, memberId },
          deactivateMemberAction: { memberId },
          reactivateMemberAction: { clubIds: [clubId], memberId },
          getMembers: {},
        },
      ],
      [
        editorActions,
        {
          grantEditorAction: { memberId },
          revokeEditorAction: { memberId: editor.id },
        },
      ],
      [
        administratorActions,
        {
          editAdministratorAction: { ...person, confirmed: true, memberId },
          deactivateAdministratorAction: { memberId },
          grantAdministratorAction: { memberId },
          revokeAdministratorAction: { memberId },
          reactivateAdministratorAction: {
            administrator: true,
            clubIds: [],
            memberId,
          },
          grantClubAccessToAdministratorAction: { clubId, memberId },
          revokeClubAccessFromAdministratorAction: { clubId, memberId },
          grantBoardPositionToAdministratorAction: {
            boardPosition: 'President',
            memberId,
          },
          updateAdministratorBoardPositionAction: {
            boardPosition: 'President',
            displayName: 'Name',
            memberId,
          },
          revokeBoardPositionFromAdministratorAction: { memberId },
        },
      ],
      [
        boardActions,
        {
          createBoardMemberAction: { ...person, boardPosition: 'President' },
          grantBoardAuthorityAction: { boardPosition: 'President', memberId },
          updateBoardMemberAction: {
            boardPosition: 'President',
            displayName: 'Name',
            memberId,
          },
          updateBoardProfileAction: { memberId },
          revokeBoardAuthorityAction: { memberId },
        },
      ],
      [boardPhotoActions, { removeBoardPhotoAction: { memberId } }],
      [boardPhotoActions, { removeBoardPhotoAction: {} }],
      [
        clubActions,
        {
          createClubAction: { fullName: 'New Club', shortName: 'NEW' },
          editClubAction: { clubId, fullName: 'Changed', shortName: 'CHG' },
          archiveClubAction: { clubId },
          reactivateClubAction: { clubId },
        },
      ],
      [
        clubProfileActions,
        {
          editClubProfileAction: { ...profile, clubId },
          overrideEditClubProfileAction: { ...profile, clubId, type: null },
          removeClubLogoAction: { clubId },
        },
      ],
      [
        eventActions,
        {
          createEventAction: eventData,
          editEventAction: { ...eventData, eventId },
          deleteEventAction: { confirmed: true, eventId },
          overrideCreateEventAction: eventData,
          overrideEditEventAction: { ...eventData, eventId },
          overrideDeleteEventAction: { confirmed: true, eventId },
          replaceEventOrganizersAction: { eventId, organizerClubIds: [] },
          overrideReplaceEventOrganizersAction: {
            eventId,
            organizerClubIds: [],
          },
        },
      ],
      [
        resourceActions,
        {
          createResourceAction: resource,
          editResourceAction: { ...resource, resourceId: id },
          setResourceActiveAction: { active: false, resourceId: id },
        },
      ],
      [
        officeHoursActions,
        {
          createOwnBookingAction: { date: '2030-01-07', shiftSlotId: id },
          cancelOwnBookingAction: { bookingId: id },
          createOverrideBookingAction: {
            date: '2030-01-07',
            memberId,
            shiftSlotId: id,
          },
          cancelOverrideBookingAction: { bookingId: id },
        },
      ],
      [
        roomBActions,
        {
          createRoomBBookingAction: roomB,
          createRoomBBookingAction_asSelf: {
            ...roomB,
            owner: { kind: 'boardMember', memberId: editor.id },
          },
        },
      ],
    ]

    for (const [actions, calls] of attempts) {
      for (const [name, data] of Object.entries(calls)) {
        const action = (actions as Record<string, unknown>)[
          name.split('_')[0]
        ] as (input: { data: unknown }) => Promise<unknown>
        await expect(action({ data }), name).rejects.toThrow(
          /Access denied|authority is required|Club Access is required/,
        )
      }
    }
    await expect(getAuditHistory({ data: { page: 1 } })).rejects.toThrow(
      'Access denied',
    )
    expect(await lifecycleOf(other.id)).toBe('active')
    expect(await isEditor(editor.id)).toBe(true)
  })
})
