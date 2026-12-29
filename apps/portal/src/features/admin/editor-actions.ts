import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

import { resolvePortalIdentity } from '../../auth/identity.js'
import { grantEditor, revokeEditor } from './editors.js'

const editorInput = z.object({ memberId: z.string().uuid() })

export const grantEditorAction = createServerFn({ method: 'POST' })
  .inputValidator(editorInput)
  .handler(async ({ data }) =>
    grantEditor({ ...data, actor: await resolvePortalIdentity() }),
  )

export const revokeEditorAction = createServerFn({ method: 'POST' })
  .inputValidator(editorInput)
  .handler(async ({ data }) =>
    revokeEditor({ ...data, actor: await resolvePortalIdentity() }),
  )
