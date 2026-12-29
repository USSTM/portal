import { desc, eq, isNull } from 'drizzle-orm'

import type { PortalIdentity } from '../../auth/access.js'

import { getDb } from '../../db/index.js'
import {
  administrators,
  auditEntries,
  boardMembers,
  members,
} from '../../db/schema.js'
import {
  cancelFutureBookingsForMember,
  updateFutureBookingSnapshots,
} from '../office-hours/bookings.js'
import { deleteBoardMember, deleteBoardPhoto } from '../board/board-photo.js'
import type { BoardProfileValues } from '../board/board-profile-input.js'
import { fileUrl } from '../files/storage.js'
import type { FileStorage } from '../files/storage.js'
import { wasEverAdministrator } from './administrator-history.js'
import { deactivateIfNoGrant } from './grants.js'
import { cancelFutureRoomBBookings, lockRoomB } from '../room-b/bookings.js'

type BoardMemberInput = { actorEmail: string; memberId: string }

export async function createMemberWithBoardAuthority(input: {
  actorEmail: string
  boardPosition: string
  displayName: string
  email: string
}) {
  const db = getDb()
  return db.transaction(async (tx) => {
    const [member] = await tx
      .insert(members)
      .values({
        displayName: input.displayName.trim(),
        email: normalizeEmail(input.email),
      })
      .returning()
    await tx.insert(boardMembers).values({
      boardPosition: input.boardPosition.trim(),
      memberId: member.id,
    })
    await writeAudit(tx, input.actorEmail, 'board_member.created', member.id, {
      boardPosition: input.boardPosition.trim(),
      displayName: member.displayName,
      email: member.email,
    })
    return member
  })
}

/**
 * Grants board authority, reactivating a deactivated Member. Only the Superuser
 * may reactivate someone who has been an Administrator.
 */
export async function grantBoardAuthority(input: {
  actor: PortalIdentity
  boardPosition: string
  memberId: string
}) {
  const actorEmail = requireBoardMemberAdministrationAuthority(input.actor)
  const db = getDb()
  return db.transaction(async (tx) => {
    const member = await requireNonAdministratorMember(tx, input.memberId)
    if (
      member.lifecycle === 'deactivated' &&
      input.actor.kind !== 'superuser' &&
      (await wasEverAdministrator(tx, input.memberId))
    ) {
      throw new Error('Access denied')
    }
    await tx.insert(boardMembers).values({
      boardPosition: input.boardPosition.trim(),
      memberId: input.memberId,
    })
    if (member.lifecycle === 'deactivated') {
      await tx
        .update(members)
        .set({ lifecycle: 'active', updatedAt: new Date() })
        .where(eq(members.id, input.memberId))
    }
    await writeAudit(tx, actorEmail, 'board_member.granted', input.memberId, {
      boardPosition: input.boardPosition.trim(),
      lifecycle:
        member.lifecycle === 'deactivated' ? 'active' : member.lifecycle,
    })
  })
}

export async function updateBoardMember(
  input: BoardMemberInput & { boardPosition: string; displayName: string },
) {
  const db = getDb()
  return db.transaction(async (tx) => {
    await requireNonAdministratorMember(tx, input.memberId)
    await requireBoardMember(tx, input.memberId)
    await tx
      .update(members)
      .set({ displayName: input.displayName.trim(), updatedAt: new Date() })
      .where(eq(members.id, input.memberId))
    await tx
      .update(boardMembers)
      .set({ boardPosition: input.boardPosition.trim() })
      .where(eq(boardMembers.memberId, input.memberId))
    await updateFutureBookingSnapshots(tx, {
      boardPosition: input.boardPosition.trim(),
      displayName: input.displayName.trim(),
      memberId: input.memberId,
    })
    await writeAudit(
      tx,
      input.actorEmail,
      'board_member.updated',
      input.memberId,
      {
        boardPosition: input.boardPosition.trim(),
        displayName: input.displayName.trim(),
      },
    )
  })
}

/**
 * Sets the public profile fields. Only the Superuser may change the record of
 * an Administrator.
 */
export async function updateBoardProfile({
  actor,
  memberId,
  ...values
}: BoardProfileValues & { actor: PortalIdentity }) {
  const actorEmail = requireBoardMemberAdministrationAuthority(actor)
  const db = getDb()
  return db.transaction(async (tx) => {
    if (actor.kind !== 'superuser') {
      await requireNonAdministratorMember(tx, memberId)
    }
    await requireBoardMember(tx, memberId)
    await tx
      .update(boardMembers)
      .set(values)
      .where(eq(boardMembers.memberId, memberId))
    await writeAudit(tx, actorEmail, 'board_member.updated', memberId, values)
  })
}

export async function revokeBoardAuthority(
  input: BoardMemberInput,
  storage?: FileStorage,
) {
  const db = getDb()
  const photoKey = await db.transaction(async (tx) => {
    await lockRoomB(tx)
    await requireNonAdministratorMember(tx, input.memberId)
    await requireBoardMember(tx, input.memberId)
    const cancelledRoomBBookings = await cancelFutureRoomBBookings(tx, {
      owner: { kind: 'boardMember', memberId: input.memberId },
      actorEmail: input.actorEmail,
    })
    const cancelledFutureBookings = await cancelFutureBookingsForMember(
      tx,
      input.memberId,
    )
    const removedPhotoKey = await deleteBoardMember(tx, input.memberId)
    const deactivated = await deactivateIfNoGrant(
      tx,
      input.memberId,
      input.actorEmail,
    )
    await writeAudit(
      tx,
      input.actorEmail,
      'board_member.revoked',
      input.memberId,
      {
        cancelledFutureBookings,
        cancelledRoomBBookings,
        deactivated,
      },
    )
    return removedPhotoKey
  })
  await deleteBoardPhoto(photoKey, storage)
}

/** Administrators' records are listed only for the Superuser, who alone may change them. */
export async function browseBoardMembers({
  includeAdministrators = false,
}: { includeAdministrators?: boolean } = {}) {
  const entries = await getDb()
    .select({
      administratorId: administrators.memberId,
      boardPosition: boardMembers.boardPosition,
      displayName: members.displayName,
      displayOrder: boardMembers.displayOrder,
      email: members.email,
      group: boardMembers.group,
      memberId: members.id,
      photoKey: boardMembers.photoKey,
      publicEmail: boardMembers.publicEmail,
      showOnWebsite: boardMembers.showOnWebsite,
    })
    .from(boardMembers)
    .innerJoin(members, eq(members.id, boardMembers.memberId))
    .leftJoin(administrators, eq(administrators.memberId, members.id))
    .where(includeAdministrators ? undefined : isNull(administrators.memberId))
    .orderBy(desc(members.updatedAt), desc(members.id))
  return entries.map(({ administratorId, photoKey, ...entry }) => ({
    ...entry,
    isAdministrator: administratorId !== null,
    photoUrl: fileUrl(photoKey),
  }))
}

export function requireBoardMemberAdministrationAuthority(
  identity: PortalIdentity,
) {
  if (identity.kind === 'administrator' || identity.kind === 'superuser') {
    return identity.email
  }
  throw new Error('Access denied')
}

async function requireNonAdministratorMember(
  tx: Transaction,
  memberId: string,
  lifecycle?: 'active' | 'deactivated',
) {
  const found = await tx
    .select({
      administratorId: administrators.memberId,
      lifecycle: members.lifecycle,
    })
    .from(members)
    .leftJoin(administrators, eq(administrators.memberId, members.id))
    .where(eq(members.id, memberId))
  if (
    found.length === 0 ||
    found[0].administratorId ||
    (lifecycle && found[0].lifecycle !== lifecycle)
  ) {
    throw new Error('Member not available for administration')
  }
  return found[0]
}

async function requireBoardMember(tx: Transaction, memberId: string) {
  const grants = await tx
    .select({ memberId: boardMembers.memberId })
    .from(boardMembers)
    .where(eq(boardMembers.memberId, memberId))
  if (grants.length === 0) throw new Error('Board Member not found')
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
