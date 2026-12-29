import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { validateContent } from '@usstm/content'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { PortalIdentity } from '../../auth/access.js'
import { getDb } from '../../db/index.js'
import { editors, members, pageRevisions, pages } from '../../db/schema.js'

import { createPage, savePage } from './pages.js'
import { previewPage } from './preview.js'

const describeWithDatabase = process.env.DATABASE_URL ? describe : describe.skip

const superuser: PortalIdentity = {
  email: 'superuser@example.com',
  kind: 'superuser',
}

const fields = {
  slug: 'orientation',
  title: 'Orientation',
  description: 'Welcome week.',
  body: '## Welcome',
}

const servers: Array<Server> = []

afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections()
    server.close()
  }
  vi.unstubAllEnvs()
})

/** A fake preview listener. With no `status`, it never answers. */
async function website(status?: number) {
  const received: Array<{ method?: string; path?: string; body: unknown }> = []
  const server = createServer((request, response) => {
    let text = ''
    request.on('data', (chunk) => (text += chunk))
    request.on('end', () => {
      received.push({
        method: request.method,
        path: request.url,
        body: JSON.parse(text),
      })
      if (!status) return
      response.writeHead(status, { 'Content-Type': 'text/html' })
      response.end('<!doctype html><p>Rendered</p>')
    })
  })
  servers.push(server)
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const { port } = server.address() as AddressInfo
  return { url: `http://127.0.0.1:${port}`, received }
}

async function stored() {
  return {
    pages: await getDb().select().from(pages),
    revisions: await getDb().select().from(pageRevisions),
  }
}

async function memberWithEditor(): Promise<PortalIdentity> {
  const [member] = await getDb()
    .insert(members)
    .values({ displayName: 'Editor', email: 'editor@example.com' })
    .returning()
  await getDb().insert(editors).values({ memberId: member.id })
  return { email: member.email, kind: 'member' }
}

describeWithDatabase('previewing a Page', () => {
  it('sends the unsaved fields to the website and saves nothing', async () => {
    const actor = await memberWithEditor()
    const site = await website(200)
    const before = await stored()

    const result = await previewPage(
      { actor, ...fields, title: '  Orientation  ', body: 'One\r\nTwo' },
      { url: site.url },
    )

    expect(result).toEqual({
      ok: true,
      html: '<!doctype html><p>Rendered</p>',
    })
    expect(site.received).toEqual([
      {
        method: 'POST',
        path: '/preview',
        body: { ...fields, body: 'One\nTwo' },
      },
    ])
    expect(await stored()).toEqual(before)
  })

  it('uses the address in the environment', async () => {
    const site = await website(200)
    vi.stubEnv('WEBSITE_PREVIEW_URL', site.url)

    await previewPage({ actor: superuser, ...fields })

    expect(site.received).toHaveLength(1)
  })

  it.each([
    ['an anonymous visitor', { kind: 'anonymous' }],
    ['a denied identity', { kind: 'denied' }],
    ['a Member with no grant', { kind: 'member', email: 'no@example.com' }],
  ] as Array<[string, PortalIdentity]>)(
    'refuses %s without asking the website',
    async (_name, actor) => {
      const site = await website(200)

      await expect(
        previewPage({ actor, ...fields }, { url: site.url }),
      ).rejects.toThrow('Access denied')
      expect(site.received).toEqual([])
    },
  )

  it('gives the same errors and lines as saving, without asking', async () => {
    const site = await website(200)
    const body = 'Fine.\n\n{% nope /%}\n\n[x](javascript:alert)'
    const created = await createPage({
      actor: superuser,
      ...fields,
      body: '',
      navigation: 'hidden',
      navigationOrder: 0,
    })
    if (!created.ok) throw new Error(created.message)
    const saving = await savePage({
      ...created.page,
      actor: superuser,
      pageId: created.page.id,
      body,
    })

    const result = await previewPage(
      { actor: superuser, ...fields, body },
      { url: site.url },
    )

    expect(result).toMatchObject({ ok: false, errors: validateContent(body) })
    expect(saving).toMatchObject({ ok: false, errors: validateContent(body) })
    expect(site.received).toEqual([])
  })

  it.each([
    [{ title: ' ' }, 'Enter a title.'],
    [{ description: '' }, 'Enter a description.'],
    [{ title: 'x'.repeat(121) }, 'The title can be at most 120 characters.'],
    [{ slug: 'Not an address' }, 'Use lowercase letters'],
  ])('refuses %o as saving would', async (input, message) => {
    const site = await website(200)

    const result = await previewPage(
      { actor: superuser, ...fields, ...input },
      { url: site.url },
    )

    expect(result).toMatchObject({ ok: false })
    expect((result as { message: string }).message).toContain(message)
    expect(site.received).toEqual([])
  })

  it('says when preview is not set up, as in production by default', async () => {
    vi.stubEnv('WEBSITE_PREVIEW_URL', '')
    vi.stubEnv('NODE_ENV', 'production')

    const result = await previewPage({ actor: superuser, ...fields })

    expect(result).toMatchObject({
      ok: false,
      message: expect.stringContaining('not set up'),
    })
  })

  it.each([
    ['is down', async () => 'http://127.0.0.1:9'],
    ['is slow', async () => (await website()).url],
    ['fails', async () => (await website(500)).url],
    ['refuses', async () => (await website(404)).url],
    ['is set to nonsense', async () => 'website'],
  ])(
    'says so when the website %s, and saving still works',
    async (_name, address) => {
      vi.spyOn(console, 'warn').mockImplementationOnce(() => {})

      const result = await previewPage(
        { actor: superuser, ...fields },
        { url: await address(), timeoutMs: 200 },
      )

      expect(result).toMatchObject({
        ok: false,
        message: expect.stringContaining('You can still save.'),
      })
      const created = await createPage({
        actor: superuser,
        ...fields,
        navigation: 'hidden',
        navigationOrder: 0,
      })
      expect(created.ok).toBe(true)
    },
  )
})
