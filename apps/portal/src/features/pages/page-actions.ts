import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

import { resolvePortalIdentity } from '../../auth/identity.js'

import {
  NAVIGATION_ORDER_MAX,
  createPage,
  deletePage,
  getPage,
  getPageRevision,
  listPages,
  restorePageRevision,
  savePage,
  setPagePublished,
} from './pages.js'
import { previewPage } from './preview.js'

// Generous caps against abuse. The real limits, with messages, are in pages.ts.
const pageFields = z.object({
  slug: z.string().max(200),
  title: z.string().max(1000),
  description: z.string().max(2000),
  body: z.string().max(400_000),
  navigation: z.enum(['hidden', 'top_level', 'about']),
  navigationOrder: z.number().int().min(0).max(NAVIGATION_ORDER_MAX),
})

const pageId = z.object({ pageId: z.string().uuid() })
const change = pageId.extend({ updatedAt: z.string().datetime() })
const revision = z.object({ revisionId: z.string().uuid() })

export const getPages = createServerFn({ method: 'GET' }).handler(async () =>
  listPages(await resolvePortalIdentity()),
)

export const getPageForEditing = createServerFn({ method: 'GET' })
  .inputValidator(pageId)
  .handler(async ({ data }) =>
    getPage(await resolvePortalIdentity(), data.pageId),
  )

export const getPageRevisionAction = createServerFn({ method: 'GET' })
  .inputValidator(pageId.merge(revision))
  .handler(async ({ data }) =>
    getPageRevision(
      await resolvePortalIdentity(),
      data.pageId,
      data.revisionId,
    ),
  )

// A POST, so that the body is not part of an address.
export const previewPageAction = createServerFn({ method: 'POST' })
  .inputValidator(
    pageFields.pick({
      slug: true,
      title: true,
      description: true,
      body: true,
    }),
  )
  .handler(async ({ data }) =>
    previewPage({ ...data, actor: await resolvePortalIdentity() }),
  )

export const createPageAction = createServerFn({ method: 'POST' })
  .inputValidator(pageFields)
  .handler(async ({ data }) =>
    createPage({ ...data, actor: await resolvePortalIdentity() }),
  )

export const savePageAction = createServerFn({ method: 'POST' })
  .inputValidator(change.merge(pageFields))
  .handler(async ({ data }) =>
    savePage({ ...data, actor: await resolvePortalIdentity() }),
  )

export const setPagePublishedAction = createServerFn({ method: 'POST' })
  .inputValidator(change.extend({ published: z.boolean() }))
  .handler(async ({ data }) =>
    setPagePublished({ ...data, actor: await resolvePortalIdentity() }),
  )

export const restorePageRevisionAction = createServerFn({ method: 'POST' })
  .inputValidator(change.merge(revision))
  .handler(async ({ data }) =>
    restorePageRevision({ ...data, actor: await resolvePortalIdentity() }),
  )

export const deletePageAction = createServerFn({ method: 'POST' })
  .inputValidator(change)
  .handler(async ({ data }) =>
    deletePage({ ...data, actor: await resolvePortalIdentity() }),
  )
