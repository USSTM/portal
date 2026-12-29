import { and, asc, eq } from 'drizzle-orm'

import { getDb } from '../../db/index.js'
import { clubs } from '../../db/schema.js'
import { fileUrl } from '../files/storage.js'

export async function listPublicClubs() {
  // Columns are listed one by one so private fields are never published.
  const published = await getDb()
    .select({
      id: clubs.id,
      shortName: clubs.shortName,
      fullName: clubs.fullName,
      type: clubs.type,
      description: clubs.description,
      instagramUrl: clubs.instagramUrl,
      linkUrl: clubs.linkUrl,
      publicEmail: clubs.publicEmail,
      logoKey: clubs.logoKey,
    })
    .from(clubs)
    .where(and(eq(clubs.lifecycle, 'active'), eq(clubs.protected, false)))
    .orderBy(asc(clubs.fullName), asc(clubs.id))
  return {
    clubs: published.map(({ logoKey, ...club }) => ({
      ...club,
      logoUrl: fileUrl(logoKey),
    })),
  }
}
