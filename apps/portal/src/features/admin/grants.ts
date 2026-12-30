import { and, eq, notExists } from 'drizzle-orm'

import type { getDb } from '../../db/index.js'
import {
  administrators,
  boardMembers,
  clubAccess,
  editors,
  members,
} from '../../db/schema.js'
import { cancelFutureBookingsForMember } from '../office-hours/bookings.js'
import { cancelFutureRoomBBookings } from '../room-b/bookings.js'

type Transaction = Parameters<
  Parameters<ReturnType<typeof getDb>['transaction']>[0]
>[0]

/**
 * The last-grant rule. Call after removing any grant, in the same transaction
 * and holding the Room B lock. Deactivates the Member and cancels their future
 * bookings when no grant of any kind remains, and reports whether it did.
 */
export async function deactivateIfNoGrant(
  tx: Transaction,
  memberId: string,
  actorEmail: string,
) {
  const [clubGrant, boardGrant, editorGrant, administratorGrant] = [
    clubAccess,
    boardMembers,
    editors,
    administrators,
  ].map((grant) =>
    notExists(
      tx
        .select({ memberId: grant.memberId })
        .from(grant)
        .where(eq(grant.memberId, members.id)),
    ),
  )
  const deactivated = await tx
    .update(members)
    .set({ lifecycle: 'deactivated', updatedAt: new Date() })
    .where(
      and(
        eq(members.id, memberId),
        clubGrant,
        boardGrant,
        editorGrant,
        administratorGrant,
      ),
    )
    .returning({ id: members.id })
  if (deactivated.length === 0) return false

  await cancelFutureBookingsForMember(tx, memberId)
  await cancelFutureRoomBBookings(tx, {
    owner: { kind: 'boardMember', memberId },
    actorEmail,
  })
  return true
}
