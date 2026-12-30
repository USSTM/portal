import { eq } from 'drizzle-orm'

import type { PortalIdentity } from '../../auth/access.js'

import { getDb } from '../../db/index.js'
import {
  administrators,
  auditEntries,
  editors,
  members,
} from '../../db/schema.js'
import { lockRoomB } from '../room-b/bookings.js'
import { wasEverAdministrator } from './administrator-history.js'
import { deactivateIfNoGrant } from './grants.js'
import { requireMemberAdministrationAuthority } from './members.js'

type EditorInput = { actor: PortalIdentity; memberId: string }

/**
 * Grants Editor, reactivating a deactivated Member. Only the Superuser may do so
 * for an Administrator, or reactivate someone who has been one.
 */
export async function grantEditor({ actor, memberId }: EditorInput) {
  const actorEmail = requireMemberAdministrationAuthority(actor)
  return getDb().transaction(async (tx) => {
    // Serializes with deactivation, which must not leave a grant behind.
    await lockRoomB(tx)
    const member = await requireManageableMember(tx, actor, memberId)
    const reactivated = member.lifecycle === 'deactivated'
    if (
      reactivated &&
      actor.kind !== 'superuser' &&
      (await wasEverAdministrator(tx, memberId))
    ) {
      throw new Error('Access denied')
    }
    await tx.insert(editors).values({ memberId })
    if (reactivated) {
      await tx
        .update(members)
        .set({ lifecycle: 'active', updatedAt: new Date() })
        .where(eq(members.id, memberId))
    }
    await writeAudit(tx, actorEmail, 'editor.granted', memberId, {
      lifecycle: 'active',
      reactivated,
    })
  })
}

export async function revokeEditor({ actor, memberId }: EditorInput) {
  const actorEmail = requireMemberAdministrationAuthority(actor)
  return getDb().transaction(async (tx) => {
    await lockRoomB(tx)
    await requireManageableMember(tx, actor, memberId)
    const revoked = await tx
      .delete(editors)
      .where(eq(editors.memberId, memberId))
      .returning({ memberId: editors.memberId })
    if (revoked.length === 0) throw new Error('Editor not found')
    const deactivated = await deactivateIfNoGrant(tx, memberId, actorEmail)
    await writeAudit(tx, actorEmail, 'editor.revoked', memberId, {
      deactivated,
    })
  })
}

async function requireManageableMember(
  tx: Transaction,
  actor: PortalIdentity,
  memberId: string,
) {
  const found = await tx
    .select({
      administratorId: administrators.memberId,
      lifecycle: members.lifecycle,
    })
    .from(members)
    .leftJoin(administrators, eq(administrators.memberId, members.id))
    .where(eq(members.id, memberId))
  const member = found.at(0)
  if (
    member === undefined ||
    (member.administratorId !== null && actor.kind !== 'superuser')
  ) {
    throw new Error('Member not available for administration')
  }
  return member
}

type Transaction = Parameters<
  Parameters<ReturnType<typeof getDb>['transaction']>[0]
>[0]

async function writeAudit(
  tx: Transaction,
  actorEmail: string,
  action: string,
  targetId: string,
  changedValues: Record<string, unknown>,
) {
  await tx.insert(auditEntries).values({
    action,
    actorEmail: actorEmail.trim().toLowerCase(),
    changedValues,
    targetId,
    targetType: 'member',
  })
}
