import {
  and,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  isNotNull,
  isNull,
} from 'drizzle-orm'

import type { PortalIdentity } from '../../auth/access.js'

import { getDb } from '../../db/index.js'
import {
  administrators,
  auditEntries,
  boardMembers,
  clubAccess,
  clubs,
  editors,
  members,
} from '../../db/schema.js'
import {
  cancelFutureBookingsForMember,
  updateFutureBookingSnapshots,
} from '../office-hours/bookings.js'
import { deleteBoardMember, deleteBoardPhoto } from '../board/board-photo.js'
import type { FileStorage } from '../files/storage.js'
import { requireUsstmClub } from './clubs.js'
import { wasEverAdministrator } from './administrator-history.js'
import { deactivateIfNoGrant } from './grants.js'
import { cancelFutureRoomBBookings, lockRoomB } from '../room-b/bookings.js'

type MemberInput = { actorEmail: string; memberId: string }

export async function createMemberWithClubAccess(input: {
  actorEmail: string
  administrator?: boolean
  clubIds: string[]
  displayName: string
  editor?: boolean
  email: string
}) {
  const db = getDb()
  const administrator = input.administrator ?? false
  const editor = input.editor ?? false
  return db.transaction(async (tx) => {
    const email = normalizeEmail(input.email)
    await requireEmailAvailable(tx, email, administrator)
    const requestedClubIds = [...input.clubIds]
    if (administrator) {
      const usstm = await requireUsstmClub(tx)
      if (!requestedClubIds.includes(usstm.id)) requestedClubIds.push(usstm.id)
    }
    // Editor is a grant of its own, so it can be the only initial one.
    const clubIds =
      editor && requestedClubIds.length === 0
        ? []
        : await requireActiveClubs(tx, requestedClubIds)
    const [member] = await tx
      .insert(members)
      .values({
        displayName: input.displayName.trim(),
        email,
      })
      .returning()
    if (clubIds.length > 0) {
      await tx
        .insert(clubAccess)
        .values(clubIds.map((clubId) => ({ clubId, memberId: member.id })))
    }
    if (editor) {
      await tx.insert(editors).values({ memberId: member.id })
    }
    if (administrator) {
      await tx.insert(administrators).values({ memberId: member.id })
    }
    await writeAudit(
      tx,
      input.actorEmail,
      administrator ? 'administrator.created' : 'member.created',
      member.id,
      {
        administratorGrant: administrator,
        clubIds,
        displayName: member.displayName,
        editorGrant: editor,
        email: member.email,
        lifecycle: member.lifecycle,
      },
    )
    return member
  })
}

export async function grantClubAccess(input: MemberInput & { clubId: string }) {
  const db = getDb()
  return db.transaction(async (tx) => {
    await requireNonAdministratorMember(tx, input.memberId, 'active')
    await requireActiveClubs(tx, [input.clubId])
    await tx
      .insert(clubAccess)
      .values({ clubId: input.clubId, memberId: input.memberId })
    await writeAudit(
      tx,
      input.actorEmail,
      'club_access.granted',
      input.memberId,
      {
        clubId: input.clubId,
      },
    )
  })
}

export async function revokeClubAccess(
  input: MemberInput & { clubId: string },
) {
  const db = getDb()
  return db.transaction(async (tx) => {
    await lockRoomB(tx)
    await requireNonAdministratorMember(tx, input.memberId)
    await tx
      .delete(clubAccess)
      .where(
        and(
          eq(clubAccess.memberId, input.memberId),
          eq(clubAccess.clubId, input.clubId),
        ),
      )
    const deactivated = await deactivateIfNoGrant(
      tx,
      input.memberId,
      input.actorEmail,
    )
    await writeAudit(
      tx,
      input.actorEmail,
      'club_access.revoked',
      input.memberId,
      {
        clubId: input.clubId,
        deactivated,
      },
    )
  })
}

export async function deactivateMember(
  input: MemberInput,
  storage?: FileStorage,
) {
  const db = getDb()
  const photoKey = await db.transaction(async (tx) => {
    await lockRoomB(tx)
    await requireNonAdministratorMember(tx, input.memberId)
    const cancelledRoomBBookings = await cancelFutureRoomBBookings(tx, {
      owner: { kind: 'boardMember', memberId: input.memberId },
      actorEmail: input.actorEmail,
    })
    const cancelledFutureBookings = await cancelFutureBookingsForMember(
      tx,
      input.memberId,
    )
    await tx.delete(clubAccess).where(eq(clubAccess.memberId, input.memberId))
    await tx.delete(editors).where(eq(editors.memberId, input.memberId))
    const removedPhotoKey = await deleteBoardMember(tx, input.memberId)
    await tx
      .update(members)
      .set({ lifecycle: 'deactivated', updatedAt: new Date() })
      .where(eq(members.id, input.memberId))
    await writeAudit(
      tx,
      input.actorEmail,
      'member.deactivated',
      input.memberId,
      {
        cancelledFutureBookings,
        cancelledRoomBBookings,
        revokedAllGrants: true,
      },
    )
    return removedPhotoKey
  })
  await deleteBoardPhoto(photoKey, storage)
}

export async function reactivateMember(
  input: MemberInput & { clubIds: string[] },
) {
  const db = getDb()
  return db.transaction(async (tx) => {
    await requireNonAdministratorMember(tx, input.memberId, 'deactivated')
    if (await wasEverAdministrator(tx, input.memberId)) {
      throw new Error('Access denied')
    }
    const clubIds = await requireActiveClubs(tx, input.clubIds)
    await tx
      .update(members)
      .set({ lifecycle: 'active', updatedAt: new Date() })
      .where(eq(members.id, input.memberId))
    await tx
      .insert(clubAccess)
      .values(clubIds.map((clubId) => ({ clubId, memberId: input.memberId })))
    await writeAudit(
      tx,
      input.actorEmail,
      'member.reactivated',
      input.memberId,
      {
        clubIds,
        restoredPreviousAccess: false,
      },
    )
  })
}

export async function editMember(
  input: MemberInput & {
    confirmed: boolean
    displayName: string
    email: string
  },
) {
  const db = getDb()
  return db.transaction(async (tx) => {
    const currentMember = await requireNonAdministratorMember(
      tx,
      input.memberId,
    )
    const email = normalizeEmail(input.email)
    if (!input.confirmed && currentMember.email !== email) {
      throw new Error('Email change requires confirmation')
    }
    const [member] = await tx
      .update(members)
      .set({
        displayName: input.displayName.trim(),
        email,
        updatedAt: new Date(),
      })
      .where(eq(members.id, input.memberId))
      .returning()
    const boardMember = (
      await tx
        .select({ boardPosition: boardMembers.boardPosition })
        .from(boardMembers)
        .where(eq(boardMembers.memberId, input.memberId))
    ).at(0)
    if (boardMember) {
      await updateFutureBookingSnapshots(tx, {
        boardPosition: boardMember.boardPosition,
        displayName: member.displayName,
        memberId: member.id,
      })
    }
    await writeAudit(tx, input.actorEmail, 'member.updated', input.memberId, {
      displayName: member.displayName,
      email: member.email,
    })
    return member
  })
}

export async function browseMembers(input: {
  administratorOnly?: boolean
  clubId?: string
  includeAdministrators?: boolean
  lifecycle?: 'active' | 'deactivated'
  search?: string
}) {
  const db = getDb()
  const filters = [
    input.administratorOnly
      ? isNotNull(administrators.memberId)
      : input.includeAdministrators
        ? undefined
        : isNull(administrators.memberId),
    input.lifecycle ? eq(members.lifecycle, input.lifecycle) : undefined,
    input.search ? ilike(members.email, `%${input.search.trim()}%`) : undefined,
    input.clubId
      ? exists(
          db
            .select({ memberId: clubAccess.memberId })
            .from(clubAccess)
            .where(
              and(
                eq(clubAccess.memberId, members.id),
                eq(clubAccess.clubId, input.clubId),
              ),
            ),
        )
      : undefined,
  ].filter(
    (filter): filter is NonNullable<typeof filter> => filter !== undefined,
  )
  const where = filters.length > 0 ? and(...filters) : undefined
  const memberEntries = await db
    .select({
      boardPosition: boardMembers.boardPosition,
      displayName: members.displayName,
      email: members.email,
      id: members.id,
      isAdministrator: administrators.memberId,
      isEditor: editors.memberId,
      lifecycle: members.lifecycle,
    })
    .from(members)
    .leftJoin(administrators, eq(administrators.memberId, members.id))
    .leftJoin(boardMembers, eq(boardMembers.memberId, members.id))
    .leftJoin(editors, eq(editors.memberId, members.id))
    .where(where)
    .orderBy(desc(members.updatedAt), desc(members.id))
  const memberIds = memberEntries.map((member) => member.id)
  const grants = memberIds.length
    ? await db
        .select({
          clubId: clubAccess.clubId,
          memberId: clubAccess.memberId,
          shortName: clubs.shortName,
        })
        .from(clubAccess)
        .innerJoin(clubs, eq(clubs.id, clubAccess.clubId))
        .where(inArray(clubAccess.memberId, memberIds))
    : []
  return memberEntries.map((member) => ({
    ...member,
    isAdministrator: member.isAdministrator !== null,
    isBoardMember: member.boardPosition !== null,
    isEditor: member.isEditor !== null,
    grants: grants.filter((grant) => grant.memberId === member.id),
  }))
}

export function requireMemberAdministrationAuthority(identity: PortalIdentity) {
  if (identity.kind === 'administrator' || identity.kind === 'superuser') {
    return identity.email
  }
  throw new Error('Access denied')
}

async function requireEmailAvailable(
  tx: Transaction,
  email: string,
  administrator: boolean,
) {
  const existing = await tx
    .select({ id: members.id })
    .from(members)
    .where(eq(members.email, email))
  if (existing.length > 0) {
    throw new Error(
      administrator
        ? 'A Member with that email already exists. Use their row menu to grant Administrator.'
        : 'A Member with that email already exists.',
    )
  }
}

async function requireActiveClubs(tx: Transaction, clubIds: string[]) {
  const distinctClubIds = [...new Set(clubIds)]
  if (distinctClubIds.length === 0)
    throw new Error('At least one Club Access grant is required')
  const activeClubs = await tx
    .select({ id: clubs.id })
    .from(clubs)
    .where(
      and(inArray(clubs.id, distinctClubIds), eq(clubs.lifecycle, 'active')),
    )
  if (activeClubs.length !== distinctClubIds.length) {
    throw new Error('Club Access requires active Clubs')
  }
  return distinctClubIds
}

async function requireNonAdministratorMember(
  tx: Transaction,
  memberId: string,
  lifecycle?: 'active' | 'deactivated',
) {
  const foundMembers = await tx
    .select({
      administratorId: administrators.memberId,
      email: members.email,
      id: members.id,
      lifecycle: members.lifecycle,
    })
    .from(members)
    .leftJoin(administrators, eq(administrators.memberId, members.id))
    .where(eq(members.id, memberId))
  if (foundMembers.length === 0) {
    throw new Error('Member not available for administration')
  }
  const member = foundMembers[0]
  if (member.administratorId || (lifecycle && member.lifecycle !== lifecycle)) {
    throw new Error('Member not available for administration')
  }
  return member
}

type Transaction = Parameters<
  ReturnType<typeof getDb>['transaction']
>[0] extends (tx: infer InferredTransaction) => unknown
  ? InferredTransaction
  : never

async function writeAudit(
  tx: Transaction,
  actorEmail: string,
  action: string,
  targetId: string,
  changedValues: Record<string, unknown>,
) {
  await tx.insert(auditEntries).values({
    action,
    actorEmail: normalizeEmail(actorEmail),
    changedValues,
    targetId,
    targetType: 'member',
  })
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase()
}
