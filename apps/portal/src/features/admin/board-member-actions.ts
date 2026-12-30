import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

import { resolvePortalIdentity } from '../../auth/identity.js'
import { boardProfileInput } from '../board/board-profile-input.js'

import {
  createMemberWithBoardAuthority,
  browseBoardMembers,
  grantBoardAuthority,
  requireBoardMemberAdministrationAuthority,
  revokeBoardAuthority,
  updateBoardMember,
  updateBoardProfile,
} from './board-members.js'

const memberId = z.string().uuid()
const boardPosition = z.string().trim().min(1).max(200)

export const createBoardMemberAction = createServerFn({ method: 'POST' })
  .inputValidator(
    z.object({
      boardPosition,
      displayName: z.string().trim().min(1).max(200),
      email: z.string().email(),
    }),
  )
  .handler(async ({ data }) =>
    createMemberWithBoardAuthority({
      ...data,
      actorEmail: await requireBoardAdministrator(),
    }),
  )

export const grantBoardAuthorityAction = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ boardPosition, memberId }))
  .handler(async ({ data }) =>
    grantBoardAuthority({ ...data, actor: await resolvePortalIdentity() }),
  )

export const updateBoardMemberAction = createServerFn({ method: 'POST' })
  .inputValidator(
    z.object({
      boardPosition,
      displayName: z.string().trim().min(1).max(200),
      memberId,
    }),
  )
  .handler(async ({ data }) =>
    updateBoardMember({
      ...data,
      actorEmail: await requireBoardAdministrator(),
    }),
  )

export const updateBoardProfileAction = createServerFn({ method: 'POST' })
  .inputValidator(boardProfileInput)
  .handler(async ({ data }) =>
    updateBoardProfile({ ...data, actor: await resolvePortalIdentity() }),
  )

export const revokeBoardAuthorityAction = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ memberId }))
  .handler(async ({ data }) =>
    revokeBoardAuthority({
      ...data,
      actorEmail: await requireBoardAdministrator(),
    }),
  )

export const getBoardMembers = createServerFn({ method: 'GET' }).handler(
  async () => {
    const identity = await resolvePortalIdentity()
    requireBoardMemberAdministrationAuthority(identity)
    return browseBoardMembers({
      includeAdministrators: identity.kind === 'superuser',
    })
  },
)

async function requireBoardAdministrator() {
  return requireBoardMemberAdministrationAuthority(
    await resolvePortalIdentity(),
  )
}
