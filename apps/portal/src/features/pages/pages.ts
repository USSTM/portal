import { HOME_SLUG, isSlug, slugError, validateContent } from '@usstm/content'
import type { ContentError } from '@usstm/content'
import { and, asc, desc, eq } from 'drizzle-orm'

import type { PortalIdentity } from '../../auth/access.js'
import { getDb } from '../../db/index.js'
import { pageRevisions, pages } from '../../db/schema.js'

import { requirePageAuthority } from './authority.js'

export const TITLE_MAX_LENGTH = 120
export const DESCRIPTION_MAX_LENGTH = 300
export const NAVIGATION_ORDER_MAX = 9999

export type PageNavigation = (typeof pages.navigation.enumValues)[number]

export interface PageFields {
  slug: string
  title: string
  description: string
  body: string
  navigation: PageNavigation
  navigationOrder: number
}

export interface EditablePage extends PageFields {
  id: string
  published: boolean
  builtIn: boolean
  /** Sent back with every change, to detect that someone else saved first. */
  updatedAt: string
}

export type PageFailure = {
  ok: false
  message: string
  /** Problems in the body, by line. */
  errors?: Array<ContentError>
}
export type PageResult = { ok: true; page: EditablePage } | PageFailure

type Transaction = Parameters<
  Parameters<ReturnType<typeof getDb>['transaction']>[0]
>[0]
type PageRow = typeof pages.$inferSelect

/** Something the person can fix. Rolls the transaction back. */
class PageRefusal extends Error {
  errors?: Array<ContentError>

  constructor(message: string, errors?: Array<ContentError>) {
    super(message)
    this.errors = errors
  }
}

type Change = { actor: PortalIdentity; pageId: string; updatedAt: string }

export async function listPages(actor: PortalIdentity) {
  await requirePageAuthority(actor)
  const rows = await getDb()
    .select()
    .from(pages)
    .orderBy(asc(pages.title), asc(pages.slug))
  return rows.map(editable)
}

/** A Page and its revisions, newest first, or `null`. */
export async function getPage(actor: PortalIdentity, pageId: string) {
  await requirePageAuthority(actor)
  const page = (
    await getDb().select().from(pages).where(eq(pages.id, pageId))
  ).at(0)
  if (!page) return null
  const revisions = await getDb()
    .select({
      id: pageRevisions.id,
      authorEmail: pageRevisions.authorEmail,
      createdAt: pageRevisions.createdAt,
      published: pageRevisions.published,
      restoredFromId: pageRevisions.restoredFromId,
    })
    .from(pageRevisions)
    .where(eq(pageRevisions.pageId, pageId))
    .orderBy(desc(pageRevisions.createdAt), desc(pageRevisions.id))
  return {
    page: editable(page),
    revisions: revisions.map((revision) => ({
      ...revision,
      createdAt: revision.createdAt.toISOString(),
    })),
  }
}

export async function getPageRevision(
  actor: PortalIdentity,
  pageId: string,
  revisionId: string,
) {
  await requirePageAuthority(actor)
  const revision = await findRevision(getDb(), pageId, revisionId)
  return revision
    ? { ...revision, createdAt: revision.createdAt.toISOString() }
    : null
}

/** New Pages start unpublished. */
export async function createPage({
  actor,
  ...input
}: PageFields & { actor: PortalIdentity }) {
  const author = await requirePageAuthority(actor)
  return attempt(async (tx) => {
    const fields = checkFields(input)
    const reserved = slugError(fields.slug)
    if (reserved) throw new PageRefusal(reserved)
    const now = new Date()
    const [page] = await tx
      .insert(pages)
      .values({ ...fields, createdAt: now, updatedAt: now })
      .returning()
    await writeRevision(tx, page, author)
    return page
  })
}

export async function savePage({
  actor,
  pageId,
  updatedAt,
  ...input
}: Change & PageFields) {
  const author = await requirePageAuthority(actor)
  return attempt(async (tx) => {
    const current = await lockPage(tx, pageId, updatedAt)
    const fields = checkFields(input)
    if (fields.slug !== current.slug) {
      if (current.builtIn)
        throw new PageRefusal('The address of a built-in page cannot change.')
      const reserved = slugError(fields.slug)
      if (reserved) throw new PageRefusal(reserved)
    }
    // The website's logo already links to the home page.
    if (current.slug === HOME_SLUG && fields.navigation !== 'hidden')
      throw new PageRefusal('The home page cannot be in the navigation.')
    return update(tx, current, fields, author)
  })
}

export async function setPagePublished({
  actor,
  pageId,
  updatedAt,
  published,
}: Change & { published: boolean }) {
  const author = await requirePageAuthority(actor)
  return attempt(async (tx) => {
    const current = await lockPage(tx, pageId, updatedAt)
    if (current.builtIn && !published)
      throw new PageRefusal('A built-in page cannot be unpublished.')
    if (published) checkBody(current.body)
    return update(tx, current, { published }, author)
  })
}

/**
 * Brings back a revision's title, description, body, and navigation as a new
 * revision. The address and published state stay as they are.
 */
export async function restorePageRevision({
  actor,
  pageId,
  updatedAt,
  revisionId,
}: Change & { revisionId: string }) {
  const author = await requirePageAuthority(actor)
  return attempt(async (tx) => {
    const current = await lockPage(tx, pageId, updatedAt)
    const revision = await findRevision(tx, pageId, revisionId)
    if (!revision) throw new PageRefusal('That revision no longer exists.')
    // The rules may have become stricter since it was saved.
    const fields = checkFields({ ...revision, slug: current.slug })
    return update(tx, current, fields, author, revision.id)
  })
}

/** Removes an unpublished Page and its revisions, permanently. */
export async function deletePage({
  actor,
  pageId,
  updatedAt,
}: Change): Promise<{ ok: true } | PageFailure> {
  await requirePageAuthority(actor)
  const result = await attempt(async (tx) => {
    const current = await lockPage(tx, pageId, updatedAt)
    if (current.builtIn)
      throw new PageRefusal('A built-in page cannot be deleted.')
    if (current.published)
      throw new PageRefusal('Unpublish this page before deleting it.')
    await tx.delete(pages).where(eq(pages.id, pageId))
    return current
  })
  return result.ok ? { ok: true } : result
}

async function attempt(
  change: (tx: Transaction) => Promise<PageRow>,
): Promise<PageResult> {
  try {
    const page = await getDb().transaction(change)
    return { ok: true, page: editable(page) }
  } catch (error) {
    if (error instanceof PageRefusal)
      return { ok: false, message: error.message, errors: error.errors }
    if (isUniqueViolation(error))
      return { ok: false, message: 'Another page already uses that address.' }
    throw error
  }
}

async function findRevision(
  db: Transaction | ReturnType<typeof getDb>,
  pageId: string,
  revisionId: string,
) {
  const found = await db
    .select()
    .from(pageRevisions)
    .where(
      and(eq(pageRevisions.id, revisionId), eq(pageRevisions.pageId, pageId)),
    )
  return found.at(0)
}

async function lockPage(tx: Transaction, pageId: string, updatedAt: string) {
  const page = (
    await tx.select().from(pages).where(eq(pages.id, pageId)).for('update')
  ).at(0)
  if (!page) throw new PageRefusal('This page no longer exists.')
  if (page.updatedAt.toISOString() !== updatedAt)
    throw new PageRefusal(
      'Someone else saved this page after you opened it, so nothing was changed. Copy anything you need to keep, then load the latest version.',
    )
  return page
}

async function update(
  tx: Transaction,
  current: PageRow,
  values: Partial<PageFields & { published: boolean }>,
  author: string,
  restoredFromId?: string,
) {
  // Strictly later than before, so two saves never share a token.
  const updatedAt = new Date(
    Math.max(Date.now(), current.updatedAt.getTime() + 1),
  )
  const [page] = await tx
    .update(pages)
    .set({ ...values, updatedAt })
    .where(eq(pages.id, current.id))
    .returning()
  await writeRevision(tx, page, author, restoredFromId)
  return page
}

async function writeRevision(
  tx: Transaction,
  page: PageRow,
  authorEmail: string,
  restoredFromId?: string,
) {
  await tx.insert(pageRevisions).values({
    pageId: page.id,
    title: page.title,
    description: page.description,
    body: page.body,
    slug: page.slug,
    published: page.published,
    navigation: page.navigation,
    navigationOrder: page.navigationOrder,
    authorEmail,
    restoredFromId,
    createdAt: page.updatedAt,
  })
}

export type PreviewFields = Pick<
  PageFields,
  'slug' | 'title' | 'description' | 'body'
>

/**
 * What a preview shows, checked as a save checks it. Nothing is read or
 * written.
 */
export function checkPreview(
  input: PreviewFields,
): { ok: true; fields: PreviewFields } | PageFailure {
  try {
    // An address still being typed: it must have the shape of one.
    if (!isSlug(input.slug)) throw new PageRefusal(slugError(input.slug)!)
    const { title, description, body } = checkWords(
      input,
      'The body has problems, so there is no preview.',
    )
    return {
      ok: true,
      fields: { slug: input.slug, title, description, body },
    }
  } catch (error) {
    if (error instanceof PageRefusal)
      return { ok: false, message: error.message, errors: error.errors }
    throw error
  }
}

/** The title, description, and body as they would be stored. */
function checkWords(
  input: Pick<PageFields, 'title' | 'description' | 'body'>,
  bodyProblem?: string,
) {
  const title = input.title.trim()
  const description = input.description.trim()
  const body = input.body.replace(/\r\n?/g, '\n')
  checkText('title', title, TITLE_MAX_LENGTH)
  checkText('description', description, DESCRIPTION_MAX_LENGTH)
  checkBody(body, bodyProblem)
  return { title, description, body }
}

/** The fields as they will be stored. Lists only what a save may change. */
function checkFields(input: PageFields): PageFields {
  const { navigationOrder } = input
  const { title, description, body } = checkWords(input)
  if (
    !Number.isInteger(navigationOrder) ||
    navigationOrder < 0 ||
    navigationOrder > NAVIGATION_ORDER_MAX
  )
    throw new PageRefusal(
      `The order must be a whole number from 0 to ${NAVIGATION_ORDER_MAX}.`,
    )
  return {
    slug: input.slug,
    title,
    description,
    body,
    navigation: input.navigation,
    navigationOrder,
  }
}

function checkText(name: string, value: string, max: number) {
  if (value === '' || value.includes('\0'))
    throw new PageRefusal(`Enter a ${name}.`)
  if ([...value].length > max)
    throw new PageRefusal(`The ${name} can be at most ${max} characters.`)
}

function checkBody(
  body: string,
  problem = 'The body has problems. Nothing was saved.',
) {
  const errors = validateContent(body)
  if (errors.length) throw new PageRefusal(problem, errors)
}

function editable(page: PageRow): EditablePage {
  return {
    id: page.id,
    slug: page.slug,
    title: page.title,
    description: page.description,
    body: page.body,
    navigation: page.navigation,
    navigationOrder: page.navigationOrder,
    published: page.published,
    builtIn: page.builtIn,
    updatedAt: page.updatedAt.toISOString(),
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (('code' in error && error.code === '23505') ||
      ('cause' in error && isUniqueViolation(error.cause)))
  )
}
