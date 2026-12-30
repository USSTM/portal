import { eq } from 'drizzle-orm'

import type { PortalIdentity } from '../../auth/access.js'
import { getDb } from '../../db/index.js'
import { auditEntries, clubs } from '../../db/schema.js'
import { requireUnprotectedClub } from '../admin/clubs.js'
import { deleteStoredFile } from '../files/storage.js'
import type { FileStorage } from '../files/storage.js'

import { lockClubForMember } from './club-profile.js'

type Actor = Extract<PortalIdentity, { email: string }>

const DENIALS = [
  'Access denied',
  'Club not found',
  'The USSTM Club cannot be edited or archived',
]

export function isClubLogoDenial(error: unknown) {
  return error instanceof Error && DENIALS.includes(error.message)
}

/**
 * Members need current Club Access to an active, unprotected Club.
 * Administrators and the Superuser use the audited path, which covers any
 * unprotected Club. Locks the Club and returns its current logo.
 */
async function lockClubLogo(tx: Transaction, actor: Actor, clubId: string) {
  if (actor.kind === 'member') {
    return (await lockClubForMember(tx, actor.email, clubId)).logoKey
  }
  await requireUnprotectedClub(tx, clubId)
  const [club] = await tx
    .select({ logoKey: clubs.logoKey })
    .from(clubs)
    .where(eq(clubs.id, clubId))
    .for('no key update')
  return club.logoKey
}

/** Refuses early, before the file is processed. Rechecked when saving. */
export async function authorizeClubLogo(actor: Actor, clubId: string) {
  await getDb().transaction((tx) => lockClubLogo(tx, actor, clubId))
}

/** Sets or, with `null`, removes a Club's logo. */
export async function changeClubLogo(
  actor: Actor,
  clubId: string,
  logoKey: string | null,
  storage: FileStorage | undefined,
) {
  const previousKey = await getDb().transaction(async (tx) => {
    const current = await lockClubLogo(tx, actor, clubId)
    await tx
      .update(clubs)
      .set({ logoKey, updatedAt: new Date() })
      .where(eq(clubs.id, clubId))
    if (actor.kind !== 'member') {
      await tx.insert(auditEntries).values({
        action: 'club.updated',
        actorEmail: actor.email.trim().toLowerCase(),
        changedValues: { logoKey },
        targetId: clubId,
        targetType: 'club',
      })
    }
    return current
  })
  // Only after the commit, so the saved logo always exists.
  if (previousKey !== null && previousKey !== logoKey)
    await deleteStoredFile(storage, previousKey)
}

type Transaction = Parameters<
  Parameters<ReturnType<typeof getDb>['transaction']>[0]
>[0]
