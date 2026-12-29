import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

import { resolvePortalIdentity } from '../../auth/identity.js'
import { getFileStorage } from '../files/storage.js'

import { changeBoardPhoto, getOwnBoardPhoto } from './board-photo.js'

export const getOwnBoardPhotoAction = createServerFn({ method: 'GET' }).handler(
  async () => getOwnBoardPhoto((await requireSignedIn()).email),
)

/** Without a `memberId`, removes the signed-in Board Member's own photo. */
export const removeBoardPhotoAction = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ memberId: z.string().uuid().optional() }))
  .handler(async ({ data }) =>
    changeBoardPhoto(
      await requireSignedIn(),
      data.memberId,
      null,
      getFileStorage(),
    ),
  )

async function requireSignedIn() {
  const identity = await resolvePortalIdentity()
  if (identity.kind === 'anonymous' || identity.kind === 'denied')
    throw new Error('Access denied')
  return identity
}
