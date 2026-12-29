import { and, asc, eq } from 'drizzle-orm'

import { getDb } from '../../db/index.js'
import { boardMembers, members } from '../../db/schema.js'
import { fileUrl } from '../files/storage.js'

export async function listPublicBoard() {
  // Columns are listed one by one so private fields are never published.
  const published = await getDb()
    .select({
      name: members.displayName,
      position: boardMembers.boardPosition,
      group: boardMembers.group,
      photoKey: boardMembers.photoKey,
      publicEmail: boardMembers.publicEmail,
    })
    .from(boardMembers)
    .innerJoin(members, eq(members.id, boardMembers.memberId))
    .where(
      and(
        eq(boardMembers.showOnWebsite, true),
        eq(members.lifecycle, 'active'),
      ),
    )
    .orderBy(
      asc(boardMembers.displayOrder),
      asc(members.displayName),
      asc(boardMembers.memberId),
    )
  return {
    boardMembers: published.map(({ photoKey, publicEmail, ...entry }) => ({
      ...entry,
      photoUrl: fileUrl(photoKey),
      publicEmail,
    })),
  }
}
