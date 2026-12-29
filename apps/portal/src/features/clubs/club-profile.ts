import { and, asc, eq } from 'drizzle-orm'

import type { PortalIdentity } from '../../auth/access.js'

import { getDb } from '../../db/index.js'
import { auditEntries, clubAccess, clubs, members } from '../../db/schema.js'
import { requireUnprotectedClub } from '../admin/clubs.js'
import { fileUrl } from '../files/storage.js'

export type ClubProfile = {
  description: string | null
  instagramUrl: string | null
  linkUrl: string | null
  publicEmail: string | null
}

/**
 * Editing through Club Access is for Members only. Administrators and the
 * Superuser use the audited administration path.
 */
export function requireClubProfileMember(identity: PortalIdentity) {
  if (identity.kind === 'member') return identity.email
  throw new Error('Access denied')
}

export async function listEditableClubProfiles(actorEmail: string) {
  const editable = await getDb()
    .select({
      id: clubs.id,
      fullName: clubs.fullName,
      description: clubs.description,
      instagramUrl: clubs.instagramUrl,
      linkUrl: clubs.linkUrl,
      publicEmail: clubs.publicEmail,
      logoKey: clubs.logoKey,
    })
    .from(clubAccess)
    .innerJoin(members, eq(members.id, clubAccess.memberId))
    .innerJoin(clubs, eq(clubs.id, clubAccess.clubId))
    .where(
      and(
        eq(members.email, actorEmail),
        eq(members.lifecycle, 'active'),
        eq(clubs.lifecycle, 'active'),
        eq(clubs.protected, false),
      ),
    )
    .orderBy(asc(clubs.fullName), asc(clubs.id))
  return editable.map(({ logoKey, ...club }) => ({
    ...club,
    logoUrl: fileUrl(logoKey),
  }))
}

/**
 * The Club, locked, if the Member may edit it now: current Club Access to an
 * active, unprotected Club.
 */
export async function lockClubForMember(
  tx: Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0],
  actorEmail: string,
  clubId: string,
) {
  // Lock the Club so it cannot be archived while this edit is saved.
  const club = (
    await tx
      .select({ id: clubs.id, logoKey: clubs.logoKey })
      .from(clubs)
      .where(
        and(
          eq(clubs.id, clubId),
          eq(clubs.lifecycle, 'active'),
          eq(clubs.protected, false),
        ),
      )
      .for('no key update')
  ).at(0)
  if (club === undefined) throw new Error('Access denied')
  // Lock the access so it cannot be removed while this edit is saved.
  const access = await tx
    .select({ memberId: members.id })
    .from(clubAccess)
    .innerJoin(members, eq(members.id, clubAccess.memberId))
    .where(
      and(
        eq(clubAccess.clubId, club.id),
        eq(members.email, actorEmail),
        eq(members.lifecycle, 'active'),
      ),
    )
    .for('share')
  if (access.length === 0) throw new Error('Access denied')
  return club
}

/** A Member's edit through Club Access. Not audited (ADR-0010). */
export async function editClubProfile(
  input: ClubProfile & { actorEmail: string; clubId: string },
) {
  return getDb().transaction(async (tx) => {
    const club = await lockClubForMember(tx, input.actorEmail, input.clubId)

    await tx
      .update(clubs)
      .set({
        description: input.description,
        instagramUrl: input.instagramUrl,
        linkUrl: input.linkUrl,
        publicEmail: input.publicEmail,
        updatedAt: new Date(),
      })
      .where(eq(clubs.id, club.id))
  })
}

/** An Administrator's or the Superuser's edit, including type. Audited. */
export async function overrideEditClubProfile(
  input: ClubProfile & {
    actorEmail: string
    clubId: string
    type: 'student_group' | 'course_union' | null
  },
) {
  const changedValues = {
    type: input.type,
    description: input.description,
    instagramUrl: input.instagramUrl,
    linkUrl: input.linkUrl,
    publicEmail: input.publicEmail,
  }
  return getDb().transaction(async (tx) => {
    await requireUnprotectedClub(tx, input.clubId)
    await tx
      .update(clubs)
      .set({ ...changedValues, updatedAt: new Date() })
      .where(eq(clubs.id, input.clubId))
    await tx.insert(auditEntries).values({
      action: 'club.updated',
      actorEmail: input.actorEmail.trim().toLowerCase(),
      changedValues,
      targetId: input.clubId,
      targetType: 'club',
    })
  })
}
