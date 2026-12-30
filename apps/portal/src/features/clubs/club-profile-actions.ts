import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

import { resolvePortalIdentity } from '../../auth/identity.js'
import { requireClubAdministrationAuthority } from '../admin/clubs.js'
import { getFileStorage } from '../files/storage.js'

import { changeClubLogo } from './club-logo.js'

import {
  administratorClubProfileInput,
  clubProfileInput,
} from './club-profile-input.js'
import {
  editClubProfile,
  listEditableClubProfiles,
  overrideEditClubProfile,
  requireClubProfileMember,
} from './club-profile.js'

export const getEditableClubProfiles = createServerFn({
  method: 'GET',
}).handler(async () =>
  listEditableClubProfiles(
    requireClubProfileMember(await resolvePortalIdentity()),
  ),
)

export const editClubProfileAction = createServerFn({ method: 'POST' })
  .inputValidator(clubProfileInput)
  .handler(async ({ data }) =>
    editClubProfile({
      ...data,
      actorEmail: requireClubProfileMember(await resolvePortalIdentity()),
    }),
  )

export const overrideEditClubProfileAction = createServerFn({ method: 'POST' })
  .inputValidator(administratorClubProfileInput)
  .handler(async ({ data }) =>
    overrideEditClubProfile({
      ...data,
      actorEmail: requireClubAdministrationAuthority(
        await resolvePortalIdentity(),
      ),
    }),
  )

export const removeClubLogoAction = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ clubId: z.string().uuid() }))
  .handler(async ({ data }) => {
    const identity = await resolvePortalIdentity()
    if (identity.kind === 'anonymous' || identity.kind === 'denied')
      throw new Error('Access denied')
    await changeClubLogo(identity, data.clubId, null, getFileStorage())
  })
