import { createServerOnlyFn } from '@tanstack/react-start'
import { getRequestHeaders } from '@tanstack/react-start/server'

import { admitPortalCookie } from './admission.js'

export const resolvePortalIdentity = createServerOnlyFn(async () =>
  admitPortalCookie(getRequestHeaders().get('cookie') ?? undefined),
)
