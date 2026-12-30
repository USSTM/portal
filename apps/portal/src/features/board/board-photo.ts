import { and, eq } from 'drizzle-orm'

import type { PortalIdentity } from '../../auth/access.js'
import { getDb } from '../../db/index.js'
import {
  administrators,
  auditEntries,
  boardMembers,
  members,
} from '../../db/schema.js'
import { deleteStoredFile, fileUrl, getFileStorage } from '../files/storage.js'
import type { FileStorage } from '../files/storage.js'

type Actor = Extract<PortalIdentity, { email: string }>

class BoardPhotoDenied extends Error {
  constructor() {
    super('Access denied')
  }
}

export function isBoardPhotoDenial(error: unknown) {
  return error instanceof BoardPhotoDenied
}

/**
 * Without a `memberId`, the actor's own photo, which they need Board Member
 * authority for. With one, the Administrator path: Administrators and the
 * Superuser, and only the Superuser for an Administrator's record. Locks the
 * Board Member record, so it cannot be revoked until the change commits.
 */
async function lockBoardPhoto(
  tx: Transaction,
  actor: Actor,
  memberId: string | undefined,
) {
  if (memberId !== undefined && actor.kind === 'member')
    throw new BoardPhotoDenied()
  const records = await tx
    .select({
      administratorId: administrators.memberId,
      memberId: boardMembers.memberId,
      photoKey: boardMembers.photoKey,
    })
    .from(boardMembers)
    .innerJoin(members, eq(members.id, boardMembers.memberId))
    .leftJoin(administrators, eq(administrators.memberId, members.id))
    .where(
      and(
        eq(members.lifecycle, 'active'),
        memberId === undefined
          ? eq(members.email, actor.email)
          : eq(boardMembers.memberId, memberId),
      ),
    )
    .for('no key update', { of: boardMembers })
  const record = records.at(0)
  if (
    record === undefined ||
    (memberId !== undefined &&
      record.administratorId !== null &&
      actor.kind !== 'superuser')
  )
    throw new BoardPhotoDenied()
  return record
}

/** Refuses early, before the file is processed. Rechecked when saving. */
export async function authorizeBoardPhoto(
  actor: Actor,
  memberId: string | undefined,
) {
  await getDb().transaction((tx) => lockBoardPhoto(tx, actor, memberId))
}

/**
 * Sets or, with `null`, removes a Board Member's photo. Changes on the
 * Administrator path are audited; Board Members managing their own are not.
 */
export async function changeBoardPhoto(
  actor: Actor,
  memberId: string | undefined,
  photoKey: string | null,
  storage: FileStorage | undefined,
) {
  const previousKey = await getDb().transaction(async (tx) => {
    const current = await lockBoardPhoto(tx, actor, memberId)
    await tx
      .update(boardMembers)
      .set({ photoKey })
      .where(eq(boardMembers.memberId, current.memberId))
    if (memberId !== undefined) {
      await tx.insert(auditEntries).values({
        action: 'board_member.updated',
        actorEmail: actor.email.trim().toLowerCase(),
        changedValues: { photoKey },
        targetId: current.memberId,
        targetType: 'member',
      })
    }
    return current.photoKey
  })
  // Only after the commit, so the saved photo always exists.
  if (previousKey !== photoKey) await deleteBoardPhoto(previousKey, storage)
}

/** The signed-in Board Member's own photo, or `null` for anyone else. */
export async function getOwnBoardPhoto(email: string) {
  const records = await getDb()
    .select({
      displayName: members.displayName,
      photoKey: boardMembers.photoKey,
    })
    .from(boardMembers)
    .innerJoin(members, eq(members.id, boardMembers.memberId))
    .where(and(eq(members.email, email), eq(members.lifecycle, 'active')))
  const record = records.at(0)
  if (record === undefined) return null
  return {
    displayName: record.displayName,
    photoUrl: fileUrl(record.photoKey),
  }
}

/**
 * Deletes the Board Member record, so authority granted again starts with a
 * clean profile. Returns the photo, to delete once the transaction commits.
 */
export async function deleteBoardMember(tx: Transaction, memberId: string) {
  const deleted = await tx
    .delete(boardMembers)
    .where(eq(boardMembers.memberId, memberId))
    .returning({ photoKey: boardMembers.photoKey })
  return deleted.at(0)?.photoKey ?? null
}

/** Removes a photo nothing refers to any more. A failure is only logged. */
export async function deleteBoardPhoto(
  photoKey: string | null,
  storage: FileStorage | undefined = getFileStorage(),
) {
  if (photoKey !== null) await deleteStoredFile(storage, photoKey)
}

type Transaction = Parameters<
  Parameters<ReturnType<typeof getDb>['transaction']>[0]
>[0]
