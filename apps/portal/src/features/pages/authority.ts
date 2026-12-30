import { and, eq } from 'drizzle-orm'

import type { PortalIdentity } from '../../auth/access.js'
import { getDb } from '../../db/index.js'
import { editors, members } from '../../db/schema.js'

/** Whether this identity may edit Pages and upload their files. */
export async function hasPageAuthority(identity: PortalIdentity) {
  if (identity.kind === 'superuser' || identity.kind === 'administrator')
    return true
  if (identity.kind !== 'member') return false
  const grants = await getDb()
    .select({ memberId: editors.memberId })
    .from(editors)
    .innerJoin(members, eq(members.id, editors.memberId))
    .where(
      and(eq(members.email, identity.email), eq(members.lifecycle, 'active')),
    )
  return grants.length > 0
}

/** The actor's email, for an Editor, Administrator, or the Superuser. */
export async function requirePageAuthority(identity: PortalIdentity) {
  if (
    identity.kind === 'anonymous' ||
    identity.kind === 'denied' ||
    !(await hasPageAuthority(identity))
  )
    throw new Error('Access denied')
  return identity.email
}
