import { BUILT_IN_SLUGS } from '@usstm/content'
import { asc, eq, ne } from 'drizzle-orm'
import { describe, expect, it, vi } from 'vitest'

import publicPages from '../../../server/public-pages.js'
import type { PortalIdentity } from '../../auth/access.js'
import { resolvePortalIdentity } from '../../auth/identity.js'
import { getDb } from '../../db/index.js'
import {
  auditEntries,
  boardMembers,
  clubAccess,
  editors,
  members,
  pageRevisions,
  pages,
} from '../../db/schema.js'
import { resetDatabaseToBaseline } from '../../db/seed/reset-to-baseline.js'
import { USSTM_CLUB_ID } from '../../db/seed/usstm-club.js'
import * as administratorActions from '../admin/actions.js'
import { getAuditHistory } from '../admin/audit-history-actions.js'
import * as boardActions from '../admin/board-member-actions.js'
import * as clubActions from '../admin/club-actions.js'
import * as editorActions from '../admin/editor-actions.js'
import * as memberActions from '../admin/member-actions.js'

import * as actions from './page-actions.js'
import {
  createPage,
  deletePage,
  getPage,
  restorePageRevision,
  savePage,
  setPagePublished,
} from './pages.js'
import type { EditablePage, PageFields, PageResult } from './pages.js'

// Calls server functions directly, as the signed-in identity set by each test.
vi.mock('@tanstack/react-start', () => {
  const builder = {
    inputValidator: () => builder,
    validator: () => builder,
    handler:
      (handler: (input: { data: unknown }) => unknown) =>
      async (input?: { data: unknown }) =>
        handler(input ?? { data: undefined }),
  }
  return {
    createServerFn: () => builder,
    createServerOnlyFn: (fn: unknown) => fn,
  }
})
vi.mock('../../auth/identity.js', () => ({ resolvePortalIdentity: vi.fn() }))

const describeWithDatabase = process.env.DATABASE_URL ? describe : describe.skip

const actor: PortalIdentity = {
  email: 'superuser@example.com',
  kind: 'superuser',
}

const fields: PageFields = {
  slug: 'orientation',
  title: 'Orientation',
  description: 'Welcome week for new students.',
  body: '## Welcome\n\nHello.',
  navigation: 'top_level',
  navigationOrder: 5,
}

async function createMember(
  grant?: 'club' | 'board' | 'editor',
): Promise<PortalIdentity & { kind: 'member' }> {
  const [member] = await getDb()
    .insert(members)
    .values({
      displayName: 'Member',
      email: `member-${crypto.randomUUID()}@example.com`,
    })
    .returning()
  if (grant === 'club')
    await getDb()
      .insert(clubAccess)
      .values({ clubId: USSTM_CLUB_ID, memberId: member.id })
  if (grant === 'board')
    await getDb()
      .insert(boardMembers)
      .values({ boardPosition: 'Treasurer', memberId: member.id })
  if (grant === 'editor')
    await getDb().insert(editors).values({ memberId: member.id })
  return { email: member.email, kind: 'member' }
}

function ok(result: PageResult): EditablePage {
  if (!result.ok) throw new Error(result.message)
  return result.page
}

function refused(result: PageResult | { ok: true }) {
  if (result.ok) throw new Error('Expected a refusal')
  return result
}

const create = async (input: Partial<PageFields> = {}) =>
  ok(await createPage({ ...fields, ...input, actor }))

const change = (page: EditablePage) => ({
  actor,
  pageId: page.id,
  updatedAt: page.updatedAt,
})

const save = async (page: EditablePage, input: Partial<PageFields>) =>
  savePage({ ...page, ...input, ...change(page) })

const publish = async (page: EditablePage, published = true) =>
  setPagePublished({ ...change(page), published })

async function builtIn(slug: string) {
  const [row] = await getDb()
    .select({ id: pages.id })
    .from(pages)
    .where(eq(pages.slug, slug))
  const found = await getPage(actor, row.id)
  return found!.page
}

async function revisionsOf(pageId: string) {
  return getDb()
    .select()
    .from(pageRevisions)
    .where(eq(pageRevisions.pageId, pageId))
    .orderBy(asc(pageRevisions.createdAt))
}

async function request(path: string, method = 'GET') {
  const response = await publicPages(
    new Request(`https://portal.example${path}`, { method }),
  )
  const text = await response.text()
  return { response, text, body: text ? JSON.parse(text) : null }
}

describeWithDatabase('Page authority', () => {
  async function everyAction() {
    const page = await create()
    const [revision] = await revisionsOf(page.id)
    const target = { pageId: page.id, updatedAt: page.updatedAt }
    const call = <T>(action: unknown, data?: unknown) =>
      (action as (input?: { data: unknown }) => Promise<T>)(
        data === undefined ? undefined : { data },
      )
    // Each returns a refusal or throws unless the caller may manage Pages.
    return [
      () => call(actions.getPages),
      () => call(actions.getPageForEditing, { pageId: page.id }),
      () =>
        call(actions.getPageRevisionAction, {
          pageId: page.id,
          revisionId: revision.id,
        }),
      () => call(actions.createPageAction, { ...fields, slug: 'another' }),
      () => call(actions.savePageAction, { ...page, ...target }),
      () =>
        call(actions.setPagePublishedAction, { ...target, published: true }),
      () =>
        call(actions.restorePageRevisionAction, {
          ...target,
          revisionId: revision.id,
        }),
      () => call(actions.deletePageAction, target),
      () => call(actions.previewPageAction, fields),
    ]
  }

  it('covers every server function', async () => {
    expect(await everyAction()).toHaveLength(Object.keys(actions).length)
  })

  it.each([
    ['an anonymous visitor', async () => ({ kind: 'anonymous' as const })],
    ['a denied identity', async () => ({ kind: 'denied' as const })],
    ['a Member with no grant', () => createMember()],
    ['a Member with Club Access', () => createMember('club')],
    ['a Board Member', () => createMember('board')],
    [
      'a deactivated Editor',
      async () => {
        const identity = await createMember('editor')
        await getDb()
          .update(members)
          .set({ lifecycle: 'deactivated' })
          .where(eq(members.email, identity.email))
        return identity
      },
    ],
  ])('refuses %s every server function', async (_, identity) => {
    const all = await everyAction()
    const before = await getDb().select().from(pageRevisions)
    vi.mocked(resolvePortalIdentity).mockResolvedValue(await identity())

    for (const action of all)
      await expect(action()).rejects.toThrow('Access denied')

    expect(await getDb().select().from(pageRevisions)).toHaveLength(
      before.length,
    )
  })

  it.each([
    ['an Editor', () => createMember('editor')],
    [
      'an Administrator',
      async (): Promise<PortalIdentity> => ({
        email: 'admin@example.com',
        kind: 'administrator',
      }),
    ],
    ['the Superuser', async (): Promise<PortalIdentity> => actor],
  ])('lets %s use every server function', async (_, identity) => {
    const who = await identity()
    vi.mocked(resolvePortalIdentity).mockResolvedValue(who)

    expect(await actions.getPages()).toHaveLength(11)
    const created = ok(await actions.createPageAction({ data: fields }))
    const found = await actions.getPageForEditing({
      data: { pageId: created.id },
    })
    const revisionId = found!.revisions[0].id
    expect(
      await actions.getPageRevisionAction({
        data: { pageId: created.id, revisionId },
      }),
    ).toMatchObject({ body: fields.body })
    let page = created
    const at = () => ({ pageId: page.id, updatedAt: page.updatedAt })
    page = ok(
      await actions.savePageAction({
        data: { ...page, ...at(), title: 'New' },
      }),
    )
    page = ok(
      await actions.setPagePublishedAction({
        data: { ...at(), published: true },
      }),
    )
    page = ok(
      await actions.setPagePublishedAction({
        data: { ...at(), published: false },
      }),
    )
    page = ok(
      await actions.restorePageRevisionAction({
        data: { ...at(), revisionId },
      }),
    )
    expect(await actions.deletePageAction({ data: at() })).toEqual({ ok: true })
  })

  it('gives an Editor no other administration', async () => {
    vi.mocked(resolvePortalIdentity).mockResolvedValue(
      await createMember('editor'),
    )

    for (const action of [
      () => memberActions.getMembers({ data: {} }),
      () => clubActions.getClubs({ data: {} }),
      () => boardActions.getBoardMembers(),
      () => getAuditHistory({ data: { page: 1 } }),
      () =>
        editorActions.grantEditorAction({
          data: { memberId: crypto.randomUUID() },
        }),
      () =>
        administratorActions.grantAdministratorAction({
          data: { memberId: crypto.randomUUID() },
        }),
    ])
      await expect(action()).rejects.toThrow('Access denied')
  })
})

describeWithDatabase('creating and saving Pages', () => {
  it('starts unpublished, with one revision and no Audit Entry', async () => {
    const page = await create()

    expect(page).toMatchObject({ ...fields, published: false, builtIn: false })
    expect(await revisionsOf(page.id)).toMatchObject([
      {
        ...fields,
        published: false,
        authorEmail: actor.email,
        restoredFromId: null,
      },
    ])
    expect(await getDb().select().from(auditEntries)).toEqual([])
  })

  it('writes one revision for every change, including publishing', async () => {
    let page = await create()
    page = ok(await save(page, { title: 'Second' }))
    page = ok(await publish(page))
    page = ok(await publish(page, false))

    const revisions = await revisionsOf(page.id)
    expect(revisions.map(({ title, published }) => [title, published])).toEqual(
      [
        ['Orientation', false],
        ['Second', false],
        ['Second', true],
        ['Second', false],
      ],
    )
    expect(revisions.at(-1)!.createdAt.toISOString()).toBe(page.updatedAt)
  })

  it('trims text and stores Unix line endings', async () => {
    const page = await create({
      title: '  Spaced  ',
      description: ' d ',
      body: 'a\r\nb',
    })
    expect(page).toMatchObject({
      title: 'Spaced',
      description: 'd',
      body: 'a\nb',
    })
  })

  it('refuses invalid content with line numbers, saving nothing', async () => {
    const page = await create()

    const result = refused(
      await save(page, { body: 'Fine\n\n# Title\n\n{% nope /%}' }),
    )
    expect(result.errors).toEqual([
      { line: 5, message: 'Unknown tag: {% nope %}.' },
    ])
    expect(
      refused(await createPage({ ...fields, slug: 'x', body: '# x', actor }))
        .errors,
    ).toHaveLength(1)
    expect(await revisionsOf(page.id)).toHaveLength(1)
    expect(await getDb().select().from(pages)).toHaveLength(12)
  })

  it.each([
    [{ title: ' ' }, 'Enter a title.'],
    [{ title: 'a\0' }, 'Enter a title.'],
    [{ title: 'a'.repeat(121) }, 'at most 120'],
    [{ description: '' }, 'Enter a description.'],
    [{ description: 'a'.repeat(301) }, 'at most 300'],
    [{ navigationOrder: -1 }, 'whole number'],
    [{ navigationOrder: 1.5 }, 'whole number'],
    [{ navigationOrder: 10_000 }, 'whole number'],
  ])('refuses %o', async (input, message) => {
    expect(
      refused(await createPage({ ...fields, ...input, actor })).message,
    ).toContain(message)
  })

  it('limits the body in validation and in the database', async () => {
    const page = await create({ body: '😀'.repeat(100_000) })
    expect(
      refused(await save(page, { body: 'a'.repeat(100_001) })).errors,
    ).toEqual([
      { line: 1, message: 'The body can be at most 100,000 characters.' },
    ])
    await expect(
      getDb()
        .update(pages)
        .set({ body: 'a'.repeat(100_001) })
        .where(eq(pages.id, page.id)),
    ).rejects.toMatchObject({
      cause: { constraint: 'pages_body_length' },
    })
  })

  it('refuses a save based on an older version', async () => {
    const opened = await create()
    const theirs = ok(await save(opened, { title: 'Theirs' }))

    for (const attempt of [
      () => save(opened, { title: 'Mine' }),
      () => publish(opened),
      () =>
        restorePageRevision({
          ...change(opened),
          revisionId: crypto.randomUUID(),
        }),
      () => deletePage(change(opened)),
    ])
      expect(refused(await attempt()).message).toContain('Someone else saved')

    expect((await getPage(actor, opened.id))!.page).toEqual(theirs)
    expect(await revisionsOf(opened.id)).toHaveLength(2)
  })

  it('lets only one of two simultaneous saves through', async () => {
    const page = await create()

    const results = await Promise.all([
      save(page, { title: 'One' }),
      save(page, { title: 'Two' }),
    ])

    expect(results.filter((result) => result.ok)).toHaveLength(1)
    expect(await revisionsOf(page.id)).toHaveLength(2)
  })
})

describeWithDatabase('Page addresses', () => {
  it.each(['Orientation', 'a b', 'a/b', 'a--b', 'a'.repeat(81), ''])(
    'refuses %j when creating or renaming',
    async (slug) => {
      expect(
        refused(await createPage({ ...fields, slug, actor })).message,
      ).toContain('lowercase')
      const page = await create()
      expect(refused(await save(page, { slug })).message).toContain('lowercase')
    },
  )

  it.each([...BUILT_IN_SLUGS, 'home', 'api', 'admin', 'favicon', '404'])(
    'reserves %s',
    async (slug) => {
      expect(
        refused(await createPage({ ...fields, slug, actor })).message,
      ).toContain('used by the website')
      const page = await create()
      expect(refused(await save(page, { slug })).message).toContain(
        'used by the website',
      )
    },
  )

  it('keeps addresses unique and lets other Pages move', async () => {
    const first = await create()
    const second = await create({ slug: 'frosh' })

    expect(refused(await createPage({ ...fields, actor })).message).toBe(
      'Another page already uses that address.',
    )
    expect(refused(await save(second, { slug: 'orientation' })).message).toBe(
      'Another page already uses that address.',
    )
    expect(ok(await save(first, { slug: 'welcome' })).slug).toBe('welcome')
  })
})

describeWithDatabase('built-in Pages', () => {
  it('are seeded published, with only the data tags', async () => {
    const rows = await getDb().select().from(pages)
    const bodies = Object.fromEntries(rows.map((row) => [row.slug, row.body]))

    expect(bodies).toEqual({
      home: expect.stringMatching(/^## What is USSTM\?\n/),
      events: '{% events /%}',
      clubs: '{% clubs /%}',
      team: '{% board /%}',
      contact: '{% contact-form /%}',
      governance: '',
      elections: '',
      funding: '',
      academics: '',
      lounge: '',
      resources: '',
    })
    expect(rows.every((row) => row.builtIn && row.published)).toBe(true)
    expect(
      rows
        .filter((row) => row.navigation === 'about')
        .map((row) => row.slug)
        .sort(),
    ).toEqual(['elections', 'governance', 'team'])
    expect(await getDb().select().from(pageRevisions)).toHaveLength(11)
  })

  it('keep Home out of the navigation', async () => {
    const home = await builtIn('home')
    expect(home.navigation).toBe('hidden')

    for (const navigation of ['top_level', 'about'] as const)
      expect(refused(await save(home, { navigation })).message).toBe(
        'The home page cannot be in the navigation.',
      )
    await expect(
      getDb()
        .update(pages)
        .set({ navigation: 'top_level' })
        .where(eq(pages.id, home.id)),
    ).rejects.toMatchObject({ cause: { code: '23514' } })
    expect(await revisionsOf(home.id)).toHaveLength(1)

    // Its content can still be edited.
    const saved = ok(await save(home, { body: '## What is USSTM?\n\nNew.' }))
    expect(saved).toMatchObject({ slug: 'home', navigation: 'hidden' })
  })

  it('keep Home at its address, published, and in place', async () => {
    const home = await builtIn('home')

    expect(refused(await save(home, { slug: 'start' })).message).toContain(
      'cannot change',
    )
    expect(refused(await publish(home, false)).message).toContain(
      'cannot be unpublished',
    )
    expect(refused(await deletePage(change(home))).message).toContain(
      'cannot be deleted',
    )
  })

  it('serve Home through the public API, outside the navigation', async () => {
    const list = await request('/api/v1/pages')
    expect(
      list.body.pages.find((page: { slug: string }) => page.slug === 'home'),
    ).toMatchObject({ title: 'Home', navigation: 'hidden' })

    const { response, body } = await request('/api/v1/pages/home')
    expect(response.status).toBe(200)
    expect(body.page.body).toContain('## What is USSTM?')
  })

  it('are restored by the reset', async () => {
    await save(await builtIn('events'), { title: 'Changed' })
    await create()

    await resetDatabaseToBaseline()

    expect((await builtIn('events')).title).toBe('Events')
    expect(await getDb().select().from(pages)).toHaveLength(11)
  })

  it('can be edited but not moved, unpublished, or deleted', async () => {
    const page = await builtIn('team')

    const edited = ok(
      await save(page, {
        title: 'Our team',
        description: 'Who we are.',
        body: '{% board /%}\n\nMore.',
        navigation: 'hidden',
        navigationOrder: 3,
      }),
    )
    expect(edited).toMatchObject({ slug: 'team', published: true })
    expect(refused(await save(edited, { slug: 'people' })).message).toContain(
      'cannot change',
    )
    expect(refused(await publish(edited, false)).message).toContain(
      'cannot be unpublished',
    )
    expect(refused(await deletePage(change(edited))).message).toContain(
      'cannot be deleted',
    )
    expect(await revisionsOf(page.id)).toHaveLength(2)
  })

  it('are protected by the database too', async () => {
    const page = await builtIn('team')
    const where = eq(pages.id, page.id)

    for (const values of [
      { slug: 'people' },
      { published: false },
      { builtIn: false },
    ])
      await expect(
        getDb().update(pages).set(values).where(where),
      ).rejects.toMatchObject({ cause: { code: '23514' } })
    await expect(getDb().delete(pages).where(where)).rejects.toMatchObject({
      cause: { code: '23514' },
    })
  })
})

describeWithDatabase('restoring a revision', () => {
  it('brings back its content as a new revision', async () => {
    const created = await create()
    let page = ok(
      await save(created, {
        slug: 'frosh',
        title: 'Changed',
        body: 'New',
        navigation: 'hidden',
        navigationOrder: 9,
      }),
    )
    page = ok(await publish(page))
    const [first] = await revisionsOf(page.id)

    const restored = ok(
      await restorePageRevision({ ...change(page), revisionId: first.id }),
    )

    // The address and published state stay.
    expect(restored).toMatchObject({
      ...fields,
      slug: 'frosh',
      published: true,
    })
    const revisions = await revisionsOf(page.id)
    expect(revisions).toHaveLength(4)
    expect(revisions.at(-1)).toMatchObject({
      restoredFromId: first.id,
      title: fields.title,
      authorEmail: actor.email,
    })
    expect(revisions[0]).toEqual(first)
  })

  it('refuses another Page’s revision and content no longer valid', async () => {
    const page = await create()
    const other = await create({ slug: 'other' })
    const [foreign] = await revisionsOf(other.id)
    expect(
      refused(
        await restorePageRevision({ ...change(page), revisionId: foreign.id }),
      ).message,
    ).toContain('no longer exists')

    const [own] = await revisionsOf(page.id)
    await getDb()
      .update(pageRevisions)
      .set({ body: '{% retired /%}' })
      .where(eq(pageRevisions.id, own.id))
    expect(
      refused(
        await restorePageRevision({ ...change(page), revisionId: own.id }),
      ).errors,
    ).toHaveLength(1)
  })
})

describeWithDatabase('deleting a Page', () => {
  it('needs it to be unpublished, and removes its revisions', async () => {
    let page = await create()
    page = ok(await publish(page))
    expect(refused(await deletePage(change(page))).message).toContain(
      'Unpublish',
    )
    page = ok(await publish(page, false))
    const [first] = await revisionsOf(page.id)
    page = ok(
      await restorePageRevision({ ...change(page), revisionId: first.id }),
    )

    expect(await deletePage(change(page))).toEqual({ ok: true })

    expect(await getPage(actor, page.id)).toBeNull()
    expect(await revisionsOf(page.id)).toEqual([])
  })
})

describeWithDatabase('public Pages API', () => {
  it('lists published Pages in order, without private fields', async () => {
    await getDb()
      .update(pages)
      .set({ navigationOrder: 10, navigation: 'top_level' })
      .where(ne(pages.slug, 'home'))
    await publish(await create({ slug: 'zed', title: 'Aardvark' }))
    await create({ slug: 'draft' })

    const { response, body, text } = await request('/api/v1/pages')

    expect(response.status).toBe(200)
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    expect(response.headers.get('cache-control')).toBe('public, max-age=60')
    expect(response.headers.get('content-type')).toContain('application/json')
    // Aardvark is at 5; everything else is at 10, so by title.
    expect(body.pages.map((page: { slug: string }) => page.slug)).toEqual([
      'home',
      'zed',
      'academics',
      'clubs',
      'contact',
      'elections',
      'events',
      'funding',
      'governance',
      'resources',
      'lounge',
      'team',
    ])
    expect(body.pages[1]).toEqual({
      slug: 'zed',
      title: 'Aardvark',
      description: fields.description,
      navigation: 'top_level',
      navigationOrder: 5,
    })
    expect(text).not.toContain('superuser@example.com')
  })

  it('serves one published Page', async () => {
    const page = ok(await publish(await create()))

    const { response, body } = await request('/api/v1/pages/orientation')

    expect(response.status).toBe(200)
    expect(response.headers.get('access-control-allow-origin')).toBe('*')
    expect(response.headers.get('cache-control')).toBe('public, max-age=60')
    expect(body).toEqual({
      page: {
        slug: 'orientation',
        title: fields.title,
        description: fields.description,
        body: fields.body,
        updatedAt: page.updatedAt,
      },
    })
  })

  it('answers the same 404 for unpublished, unknown, and invalid', async () => {
    let page = await create()
    const paths = [
      '/api/v1/pages/orientation',
      '/api/v1/pages/nothing',
      '/api/v1/pages/Events',
      '/api/v1/pages/events/',
      '/api/v1/pages/a/b',
      '/api/v1/pages/%65vents',
    ]
    const notFound = async (path: string) => {
      const { response, body } = await request(path)
      expect(response.status, path).toBe(404)
      expect(response.headers.get('cache-control')).toBe('public, max-age=60')
      expect(body).toEqual({
        error: { code: 'not_found', message: 'Page not found' },
      })
    }
    for (const path of paths) await notFound(path)

    // Hidden again as soon as it is unpublished.
    page = ok(await publish(page))
    ok(await publish(page, false))
    await notFound('/api/v1/pages/orientation')
    expect((await request('/api/v1/pages')).text).not.toContain('orientation')
  })

  it.each(['/api/v1/pages', '/api/v1/pages/events', '/api/v1/pages/none'])(
    'supports only GET and HEAD on %s',
    async (path) => {
      const head = await request(path, 'HEAD')
      expect(head.response.status).toBe(path.endsWith('none') ? 404 : 200)
      expect(head.text).toBe('')
      for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
        const { response } = await request(path, method)
        expect(response.status).toBe(405)
        expect(response.headers.get('allow')).toBe('GET, HEAD')
        expect(response.headers.get('access-control-allow-origin')).toBe('*')
      }
    },
  )
})
