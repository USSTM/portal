import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { signSession } from '@usstm/auth-session'
import { eq } from 'drizzle-orm'
import { exportJWK, generateKeyPair } from 'jose'
import sharp from 'sharp'
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import publicClubs from '../../../server/public-clubs.js'
import { getDb } from '../../db/index.js'
import { USSTM_CLUB_ID } from '../../db/seed/usstm-club.js'
import {
  administrators,
  auditEntries,
  boardMembers,
  clubAccess,
  clubs,
  editors,
  members,
} from '../../db/schema.js'
import {
  deactivateAdministrator,
  revokeBoardPositionFromAdministrator,
} from '../admin/administrators.js'
import {
  browseBoardMembers,
  grantBoardAuthority,
  revokeBoardAuthority,
} from '../admin/board-members.js'
import { browseClubs } from '../admin/clubs.js'
import { deactivateMember } from '../admin/members.js'
import { changeBoardPhoto, getOwnBoardPhoto } from '../board/board-photo.js'
import { changeClubLogo } from '../clubs/club-logo.js'
import { listEditableClubProfiles } from '../clubs/club-profile.js'

import { IMAGE_MAX_BYTES, PDF_MAX_BYTES } from './limits.js'
import { createLocalStorage } from './storage.js'
import type { FileStorage } from './storage.js'
import { handleUpload } from './upload.js'

const describeWithDatabase = process.env.DATABASE_URL ? describe : describe.skip
const origin = 'https://portal.test'
const superuser = 'superuser@example.com'

let privateKey: CryptoKey
let directory: string
let storage: ReturnType<typeof createLocalStorage>
let png: Buffer

beforeAll(async () => {
  const pair = await generateKeyPair('ES256', { extractable: true })
  privateKey = pair.privateKey
  vi.stubEnv(
    'PORTAL_AUTH_PUBLIC_JWK',
    JSON.stringify(await exportJWK(pair.publicKey)),
  )
  vi.stubEnv('PORTAL_AUTH_ISSUER', 'usstm-auth')
  vi.stubEnv('PORTAL_AUTH_KEY_ID', 'test')
  vi.stubEnv('PORTAL_SUPERUSER_EMAIL', superuser)
  vi.stubEnv('PORTAL_TRUST_PROXY', 'false')
  vi.stubEnv('FILES_S3_BUCKET', '')
  vi.stubEnv('FILES_S3_REGION', '')
  directory = await mkdtemp(join(tmpdir(), 'usstm-upload-'))
  storage = createLocalStorage(directory)
  png = await sharp({
    create: { width: 900, height: 900, channels: 3, background: '#002956' },
  })
    .png()
    .toBuffer()
})

afterEach(() => vi.restoreAllMocks())

afterAll(async () => {
  vi.unstubAllEnvs()
  await rm(directory, { recursive: true, force: true })
})

async function storedFiles() {
  const entries = await readdir(directory, {
    recursive: true,
    withFileTypes: true,
  }).catch(() => [])
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(directory, join(entry.parentPath, entry.name)))
}

async function emptyStorage() {
  await rm(directory, { recursive: true, force: true })
}

async function createClubRow(name: string) {
  const [club] = await getDb()
    .insert(clubs)
    .values({ fullName: name, shortName: name })
    .returning()
  return club
}

async function createMember(...clubIds: Array<string>) {
  const [member] = await getDb()
    .insert(members)
    .values({
      displayName: 'Uploader',
      email: `member-${crypto.randomUUID()}@example.com`,
    })
    .returning()
  if (clubIds.length)
    await getDb()
      .insert(clubAccess)
      .values(clubIds.map((clubId) => ({ clubId, memberId: member.id })))
  return member
}

async function createAdministrator() {
  const member = await createMember(USSTM_CLUB_ID)
  await getDb().insert(administrators).values({ memberId: member.id })
  return member
}

async function logoKeyOf(id: string) {
  const [club] = await getDb().select().from(clubs).where(eq(clubs.id, id))
  return club.logoKey
}

async function auditFor(id: string) {
  return getDb()
    .select()
    .from(auditEntries)
    .where(eq(auditEntries.targetId, id))
}

type Options = {
  as?: string
  purpose?: string
  clubId?: string
  memberId?: string
  file?: Uint8Array
  name?: string
  headers?: Record<string, string>
  store?: FileStorage
}

async function uploadRequest({
  as,
  purpose = 'club-logo',
  clubId,
  memberId,
  file = png,
  name = 'logo.png',
  headers,
}: Options) {
  const form = new FormData()
  form.set('purpose', purpose)
  if (clubId) form.set('clubId', clubId)
  if (memberId) form.set('memberId', memberId)
  form.set('file', new File([new Uint8Array(file)], name))
  const request = new Request(`${origin}/api/uploads`, {
    method: 'POST',
    body: form,
  })
  request.headers.set('origin', origin)
  if (as) {
    const token = await signSession(
      {
        audience: 'portal',
        email: as,
        issuedAt: Math.floor(Date.now() / 1000),
      },
      { key: privateKey, keyId: 'test' },
    )
    request.headers.set('cookie', `__Host-portal-session=${token}`)
  }
  for (const [header, value] of Object.entries(headers ?? {}))
    request.headers.set(header, value)
  return request
}

async function upload(options: Options) {
  const response = await handleUpload(
    await uploadRequest(options),
    options.store ?? storage,
  )
  return {
    status: response.status,
    body: (await response.json()) as {
      error?: string
      key?: string
      url?: string
    },
  }
}

describeWithDatabase('Editor uploads', () => {
  async function createEditor() {
    const member = await createMember()
    await getDb().insert(editors).values({ memberId: member.id })
    return member
  }

  it('lets a Member whose only grant is Editor upload Page files only', async () => {
    await emptyStorage()
    const club = await createClubRow('Editor Club')
    const member = await createEditor()

    for (const options of [
      { purpose: 'club-logo', clubId: club.id },
      { purpose: 'board-photo' },
    ]) {
      const { status } = await upload({ as: member.email, ...options })
      expect(status, options.purpose).toBe(403)
    }
    expect(await storedFiles()).toEqual([])

    const image = await upload({ as: member.email, purpose: 'page-file' })
    expect(image.status).toBe(201)
    expect(image.body.key).toMatch(/^pages\/[0-9a-f-]{36}\.webp$/)
  })

  it('refuses Page files from a Member who is not an Editor', async () => {
    await emptyStorage()
    const member = await createMember(USSTM_CLUB_ID)

    const { status, body } = await upload({
      as: member.email,
      purpose: 'page-file',
    })

    expect(status).toBe(403)
    expect(body.error).toBe('You cannot upload files for Pages.')
    expect(await storedFiles()).toEqual([])
  })

  it('allows an Editor a PDF larger than the image limit', async () => {
    const member = await createEditor()
    const file = Buffer.alloc(IMAGE_MAX_BYTES + 512 * 1024)
    file.write('%PDF-')

    const document = await upload({
      as: member.email,
      purpose: 'page-file',
      file,
      name: 'booklet.pdf',
    })

    expect(document.status).toBe(201)
    await emptyStorage()

    const other = await createMember(USSTM_CLUB_ID)
    const refused = await upload({
      as: other.email,
      purpose: 'page-file',
      file,
      name: 'booklet.pdf',
    })
    expect(refused.status).toBe(413)
    expect(await storedFiles()).toEqual([])
  }, 30_000)
})

describeWithDatabase('Club logo uploads', () => {
  it('lets a Member with Club Access add, replace, and remove the logo', async () => {
    await emptyStorage()
    const club = await createClubRow('Logo Club')
    const member = await createMember(club.id)

    const first = await upload({ as: member.email, clubId: club.id })

    expect(first.status).toBe(201)
    expect(first.body.key).toMatch(/^logos\/[0-9a-f-]{36}\.webp$/)
    expect(first.body.url).toBe(`/local-files/${first.body.key}`)
    expect(await logoKeyOf(club.id)).toBe(first.body.key)
    const stored = await storage.read(first.body.key!)
    expect(await sharp(stored).metadata()).toMatchObject({
      format: 'webp',
      width: 512,
      height: 512,
    })
    expect((await listEditableClubProfiles(member.email))[0].logoUrl).toBe(
      first.body.url,
    )
    expect(
      (await browseClubs({ search: 'Logo Club' })).entries[0].logoUrl,
    ).toBe(first.body.url)

    const second = await upload({ as: member.email, clubId: club.id })

    expect(second.body.key).not.toBe(first.body.key)
    expect(await logoKeyOf(club.id)).toBe(second.body.key)
    expect(await storedFiles()).toEqual([second.body.key])

    await changeClubLogo(
      { kind: 'member', email: member.email },
      club.id,
      null,
      storage,
    )

    expect(await logoKeyOf(club.id)).toBeNull()
    expect(await storedFiles()).toEqual([])
    expect(await auditFor(club.id)).toEqual([])
  })

  it('publishes the logo URL in the public Clubs API', async () => {
    const club = await createClubRow('Published Club')
    const member = await createMember(club.id)
    const { body } = await upload({ as: member.email, clubId: club.id })
    const read = async () => {
      const response = await publicClubs(new Request(`${origin}/api/v1/clubs`))
      const json = (await response.json()) as {
        clubs: Array<{ id: string; logoUrl: string | null }>
      }
      return json.clubs.find((entry) => entry.id === club.id)
    }

    expect(await read()).toMatchObject({ logoUrl: body.url })

    vi.stubEnv('FILES_S3_BUCKET', 'usstm-website-files')
    vi.stubEnv('FILES_S3_REGION', 'ca-central-1')
    expect(await read()).toMatchObject({
      logoUrl: `https://usstm-website-files.s3.ca-central-1.amazonaws.com/${body.key}`,
    })
    vi.stubEnv('FILES_S3_BUCKET', '')
    vi.stubEnv('FILES_S3_REGION', '')
  })

  it.each(['administrator', 'superuser', 'administrator with Club Access'])(
    'audits changes by an %s',
    async (role) => {
      const club = await createClubRow('Audited Logo')
      let email = superuser
      if (role !== 'superuser') {
        const admin = await createAdministrator()
        email = admin.email
        if (role === 'administrator with Club Access')
          await getDb()
            .insert(clubAccess)
            .values({ clubId: club.id, memberId: admin.id })
      }

      const { status, body } = await upload({ as: email, clubId: club.id })

      expect(status).toBe(201)
      expect(await auditFor(club.id)).toEqual([
        expect.objectContaining({
          action: 'club.updated',
          actorEmail: email,
          changedValues: { logoKey: body.key },
          targetType: 'club',
        }),
      ])
    },
  )

  it('refuses every role without authority over the Club, before storing', async () => {
    const club = await createClubRow('Guarded Logo')
    const other = await createClubRow('Other Logo')
    const outsider = await createMember(other.id)
    const board = await createMember()
    await getDb()
      .insert(boardMembers)
      .values({ memberId: board.id, boardPosition: 'President' })
    const noGrant = await createMember()
    const deactivated = await createMember(club.id)
    await getDb()
      .update(members)
      .set({ lifecycle: 'deactivated' })
      .where(eq(members.id, deactivated.id))
    await emptyStorage()

    for (const email of [
      outsider.email,
      board.email,
      noGrant.email,
      deactivated.email,
      'stranger@example.com',
    ]) {
      expect((await upload({ as: email, clubId: club.id })).status).toBe(403)
    }
    expect((await upload({ clubId: club.id })).status).toBe(401)
    expect(
      (
        await upload({
          clubId: club.id,
          headers: { cookie: '__Host-portal-session=forged' },
        })
      ).status,
    ).toBe(401)
    expect(await logoKeyOf(club.id)).toBeNull()
    expect(await storedFiles()).toEqual([])
    await expect(
      changeClubLogo(
        { kind: 'member', email: outsider.email },
        club.id,
        null,
        storage,
      ),
    ).rejects.toThrow('Access denied')
  })

  it('refuses archived, protected, and unknown Clubs', async () => {
    const archived = await createClubRow('Archived Logo')
    const member = await createMember(archived.id, USSTM_CLUB_ID)
    await getDb()
      .update(clubs)
      .set({ lifecycle: 'archived' })
      .where(eq(clubs.id, archived.id))

    for (const clubId of [archived.id, USSTM_CLUB_ID]) {
      expect((await upload({ as: member.email, clubId })).status).toBe(403)
    }
    for (const clubId of [USSTM_CLUB_ID, crypto.randomUUID()]) {
      expect((await upload({ as: superuser, clubId })).status).toBe(403)
    }
    expect(await logoKeyOf(USSTM_CLUB_ID)).toBeNull()
  })

  it('does not read the body of an unauthenticated request', async () => {
    const request = await uploadRequest({ clubId: crypto.randomUUID() })

    expect((await handleUpload(request, storage)).status).toBe(401)
    expect(request.bodyUsed).toBe(false)
  })

  it('rechecks access when saving and removes the new object', async () => {
    await emptyStorage()
    const club = await createClubRow('Revoked Logo')
    const member = await createMember(club.id)
    const revoking: FileStorage = {
      ...storage,
      put: async (key, body) => {
        await storage.put(key, body)
        await getDb()
          .delete(clubAccess)
          .where(eq(clubAccess.memberId, member.id))
      },
    }

    const { status } = await upload({
      as: member.email,
      clubId: club.id,
      store: revoking,
    })

    expect(status).toBe(403)
    expect(await logoKeyOf(club.id)).toBeNull()
    expect(await storedFiles()).toEqual([])
  })

  it('still succeeds when the old logo cannot be deleted', async () => {
    const club = await createClubRow('Sticky Logo')
    const member = await createMember(club.id)
    await upload({ as: member.email, clubId: club.id })
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})

    const { status, body } = await upload({
      as: member.email,
      clubId: club.id,
      store: {
        ...storage,
        delete: () => Promise.reject(new Error('refused')),
      },
    })

    expect(status).toBe(201)
    expect(await logoKeyOf(club.id)).toBe(body.key)
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining('Unable to delete a stored file'),
    )
  })

  it('keeps the old logo and hides the cause when storage fails', async () => {
    const club = await createClubRow('Failing Logo')
    const member = await createMember(club.id)
    const first = await upload({ as: member.email, clubId: club.id })
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const failed = await upload({
      as: member.email,
      clubId: club.id,
      store: {
        ...storage,
        put: () => Promise.reject(new Error('AccessDenied arn:aws:secret')),
      },
    })

    expect(failed.status).toBe(503)
    expect(failed.body).toEqual({
      error: 'Unable to store the file. Try again.',
    })
    expect(await logoKeyOf(club.id)).toBe(first.body.key)
  })

  it('answers 503 and writes nothing when production has no storage', async () => {
    const club = await createClubRow('Unconfigured Logo')
    const member = await createMember(club.id)
    const request = await uploadRequest({ as: member.email, clubId: club.id })
    vi.stubEnv('NODE_ENV', 'production')

    const response = await handleUpload(request)
    vi.stubEnv('NODE_ENV', 'test')

    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({
      error: 'File uploads are not available yet.',
    })
    expect(await logoKeyOf(club.id)).toBeNull()
  })
})

describeWithDatabase('cross-site protection', () => {
  it.each([
    ['another site', 'https://evil.example'],
    ['a sibling subdomain', 'https://evil.portal.test'],
    ['an opaque origin', 'null'],
    ['no origin', ''],
  ])('rejects a request from %s', async (_name, from) => {
    await emptyStorage()
    const request = await uploadRequest({
      as: superuser,
      purpose: 'page-file',
    })
    if (from) request.headers.set('origin', from)
    else request.headers.delete('origin')

    const response = await handleUpload(request, storage)

    expect(response.status).toBe(403)
    expect(request.bodyUsed).toBe(false)
    expect(await storedFiles()).toEqual([])
  })

  it('compares against the public origin behind a trusted proxy', async () => {
    vi.stubEnv('PORTAL_TRUST_PROXY', 'true')
    const { status } = await upload({
      as: superuser,
      purpose: 'page-file',
      headers: {
        origin: 'https://portal.usstm.ca',
        'x-forwarded-host': 'portal.usstm.ca',
        'x-forwarded-proto': 'https',
      },
    })
    vi.stubEnv('PORTAL_TRUST_PROXY', 'false')

    expect(status).toBe(201)
  })

  it('rejects other methods', async () => {
    const response = await handleUpload(
      new Request(`${origin}/api/uploads`),
      storage,
    )

    expect(response.status).toBe(405)
  })
})

describeWithDatabase('uploaded file checks', () => {
  async function logoTarget() {
    const club = await createClubRow('Checked Logo')
    const member = await createMember(club.id)
    await emptyStorage()
    return { as: member.email, clubId: club.id }
  }

  it.each([
    ['SVG named .png', '<svg xmlns="http://www.w3.org/2000/svg"></svg>'],
    ['HTML named .png', '<!doctype html><script>alert(1)</script>'],
    ['GIF', 'GIF89a\u0001\u0000\u0001\u0000'],
    ['HEIC', '\u0000\u0000\u0000\u0018ftypheic'],
    ['PDF as a logo', '%PDF-1.7\n'],
    ['a truncated PNG', '\u0089PNG\r\n\u001a\nbroken'],
    ['an empty file', ''],
  ])('rejects %s', async (_name, content) => {
    const target = await logoTarget()

    const { status } = await upload({
      ...target,
      file: Buffer.from(content, 'latin1'),
    })

    expect(status).toBe(415)
    expect(await logoKeyOf(target.clubId)).toBeNull()
    expect(await storedFiles()).toEqual([])
  })

  it('rejects images over 10 MB and too many pixels', async () => {
    const target = await logoTarget()
    const oversized = Buffer.concat([png, Buffer.alloc(IMAGE_MAX_BYTES)])
    const bomb = await sharp({
      create: { width: 8000, height: 8000, channels: 3, background: '#fff' },
    })
      .png()
      .toBuffer()

    expect((await upload({ ...target, file: oversized })).status).toBe(413)
    expect((await upload({ ...target, file: bomb })).status).toBe(413)
    expect(await storedFiles()).toEqual([])
  }, 30_000)

  it('enforces the limit while reading, whatever Content-Length says', async () => {
    const target = await logoTarget()
    const base = await uploadRequest(target)
    let sent = 0
    const request = new Request(base.url, {
      method: 'POST',
      headers: {
        origin,
        cookie: base.headers.get('cookie')!,
        'content-type': base.headers.get('content-type')!,
        'content-length': '100',
      },
      body: new ReadableStream({
        pull(controller) {
          sent += 1024 * 1024
          controller.enqueue(new Uint8Array(1024 * 1024))
          if (sent >= 100 * 1024 * 1024) controller.close()
        },
      }),
      duplex: 'half',
    } as RequestInit)

    expect((await handleUpload(request, storage)).status).toBe(413)
    expect(sent).toBeLessThan(IMAGE_MAX_BYTES + 3 * 1024 * 1024)
  })

  it('rejects a declared length over the limit without reading', async () => {
    const request = await uploadRequest({
      as: superuser,
      purpose: 'page-file',
      headers: { 'content-length': String(PDF_MAX_BYTES * 2) },
    })

    expect((await handleUpload(request, storage)).status).toBe(413)
    expect(request.bodyUsed).toBe(false)
  })

  it('rejects malformed requests', async () => {
    const target = await logoTarget()

    expect((await upload({ ...target, purpose: 'avatar' })).status).toBe(400)
    expect((await upload({ as: target.as })).status).toBe(400)
    expect((await upload({ ...target, clubId: '../x' })).status).toBe(400)
    expect(
      (await upload({ ...target, headers: { 'content-type': 'text/plain' } }))
        .status,
    ).toBe(415)
    expect(
      (
        await upload({
          ...target,
          headers: { 'content-type': 'multipart/form-data; boundary=nope' },
        })
      ).status,
    ).toBe(400)
  })
})

describeWithDatabase('Page file uploads', () => {
  const page = { purpose: 'page-file' }
  const pdf = Buffer.from('%PDF-1.7\n%%EOF\n')

  it('stores images and PDFs for Administrators and the Superuser', async () => {
    const admin = await createAdministrator()
    await emptyStorage()
    const types: Array<string> = []
    const store: FileStorage = {
      ...storage,
      put: async (key, body, contentType) => {
        types.push(contentType)
        await storage.put(key, body)
      },
    }

    const image = await upload({ ...page, as: admin.email, store })
    const document = await upload({
      ...page,
      as: superuser,
      file: pdf,
      name: '../../Budget 2025–26 (Final).PDF',
      store,
    })

    expect(image.status).toBe(201)
    expect(image.body.key).toMatch(/^pages\/[0-9a-f-]{36}\.webp$/)
    expect(document.status).toBe(201)
    expect(document.body.key).toMatch(
      /^pages\/[0-9a-f-]{36}\/budget-2025-26-final\.pdf$/,
    )
    expect(types).toEqual(['image/webp', 'application/pdf'])
    expect((await storedFiles()).sort()).toEqual(
      [image.body.key, document.body.key].sort(),
    )
  })

  it('accepts a PDF of exactly 30 MB and rejects a larger one', async () => {
    const full = Buffer.alloc(PDF_MAX_BYTES)
    full.write('%PDF-')
    const over = Buffer.concat([full, Buffer.from('x')])

    expect((await upload({ ...page, as: superuser, file: full })).status).toBe(
      201,
    )
    expect((await upload({ ...page, as: superuser, file: over })).status).toBe(
      413,
    )
    await emptyStorage()
  }, 30_000)

  it('rejects disguised files', async () => {
    const { status } = await upload({
      ...page,
      as: superuser,
      file: Buffer.from('<html></html>'),
      name: 'report.pdf',
    })

    expect(status).toBe(415)
  })

  it('refuses Members and anonymous visitors', async () => {
    const club = await createClubRow('Page Club')
    const member = await createMember(club.id)
    await emptyStorage()

    expect(
      (await upload({ ...page, as: member.email, file: pdf })).status,
    ).toBe(403)
    expect((await upload({ ...page, file: pdf })).status).toBe(401)
    expect(await storedFiles()).toEqual([])
  })
})

describeWithDatabase('Board Member photo uploads', () => {
  const photo = { purpose: 'board-photo' }

  async function createBoardMember(...clubIds: Array<string>) {
    const member = await createMember(...clubIds)
    await getDb()
      .insert(boardMembers)
      .values({ memberId: member.id, boardPosition: 'President' })
    return member
  }

  async function createBoardAdministrator() {
    const admin = await createAdministrator()
    await getDb()
      .insert(boardMembers)
      .values({ memberId: admin.id, boardPosition: 'President' })
    return admin
  }

  async function recordOf(memberId: string) {
    return (
      await getDb()
        .select()
        .from(boardMembers)
        .where(eq(boardMembers.memberId, memberId))
    ).at(0)
  }

  const self = (email: string) => ({ kind: 'member' as const, email })

  it('lets a Board Member add, replace, and remove only their own photo', async () => {
    await emptyStorage()
    const member = await createBoardMember()
    const other = await createBoardMember()

    const first = await upload({ ...photo, as: member.email })

    expect(first.status).toBe(201)
    expect(first.body.key).toMatch(/^photos\/[0-9a-f-]{36}\.webp$/)
    expect((await recordOf(member.id))?.photoKey).toBe(first.body.key)
    expect(
      await sharp(await storage.read(first.body.key!)).metadata(),
    ).toMatchObject({ format: 'webp', width: 800, height: 800 })
    expect(await getOwnBoardPhoto(member.email)).toEqual({
      displayName: 'Uploader',
      photoUrl: first.body.url,
    })

    const second = await upload({ ...photo, as: member.email })
    expect(await storedFiles()).toEqual([second.body.key])

    await changeBoardPhoto(self(member.email), undefined, null, storage)

    expect((await recordOf(member.id))?.photoKey).toBeNull()
    expect(await storedFiles()).toEqual([])
    expect((await recordOf(other.id))?.photoKey).toBeNull()
    expect(await auditFor(member.id)).toEqual([])
  })

  it('refuses anyone without authority over the photo, before storing', async () => {
    const member = await createBoardMember()
    const other = await createBoardMember()
    const club = await createClubRow('Photo Outsiders')
    const outsider = await createMember(club.id)
    const admin = await createAdministrator()
    await emptyStorage()

    const refused = [
      { as: outsider.email },
      // Members may not use the Administrator path, even for themselves.
      { as: member.email, memberId: other.id },
      { as: member.email, memberId: member.id },
      // No photo of their own: not Board Members.
      { as: admin.email },
      { as: superuser },
      { as: admin.email, memberId: outsider.id },
    ]
    for (const options of refused) {
      expect(await upload({ ...photo, ...options })).toEqual({
        status: 403,
        body: { error: 'You cannot change this photo.' },
      })
    }
    expect((await upload(photo)).status).toBe(401)
    await expect(
      changeBoardPhoto(self(member.email), other.id, null, storage),
    ).rejects.toThrow('Access denied')
    expect(await storedFiles()).toEqual([])
  })

  it.each(['administrator', 'superuser'])(
    'audits an %s setting and removing a photo',
    async (role) => {
      const email =
        role === 'superuser' ? superuser : (await createAdministrator()).email
      const member = await createBoardMember()

      const { status, body } = await upload({
        ...photo,
        as: email,
        memberId: member.id,
      })
      expect(status).toBe(201)
      await changeBoardPhoto(
        { kind: role as 'administrator' | 'superuser', email },
        member.id,
        null,
        storage,
      )

      const audit = await auditFor(member.id)
      expect(audit.map((entry) => entry.changedValues)).toEqual(
        expect.arrayContaining([{ photoKey: body.key }, { photoKey: null }]),
      )
      expect(audit).toHaveLength(2)
      expect(audit[0]).toMatchObject({
        action: 'board_member.updated',
        actorEmail: email,
        targetType: 'member',
      })
    },
  )

  it("lets only the Superuser change an Administrator's photo, apart from their own", async () => {
    const admin = await createAdministrator()
    const target = await createBoardAdministrator()
    await emptyStorage()

    expect(
      (await upload({ ...photo, as: admin.email, memberId: target.id })).status,
    ).toBe(403)
    expect(
      (await upload({ ...photo, as: target.email, memberId: target.id }))
        .status,
    ).toBe(403)
    expect(await storedFiles()).toEqual([])

    expect((await upload({ ...photo, as: target.email })).status).toBe(201)
    expect(await auditFor(target.id)).toEqual([])
    expect(
      (await upload({ ...photo, as: superuser, memberId: target.id })).status,
    ).toBe(201)
    expect(await auditFor(target.id)).toHaveLength(1)
  })

  it('rechecks authority when saving and removes the new object', async () => {
    await emptyStorage()
    const member = await createBoardMember()
    const revoking: FileStorage = {
      ...storage,
      put: async (key, body) => {
        await storage.put(key, body)
        await getDb()
          .delete(boardMembers)
          .where(eq(boardMembers.memberId, member.id))
      },
    }

    const { status } = await upload({
      ...photo,
      as: member.email,
      store: revoking,
    })

    expect(status).toBe(403)
    expect(await storedFiles()).toEqual([])
  })

  const removals = [
    {
      name: 'revoking Board Member authority',
      create: () => createBoardMember(),
      remove: (memberId: string) =>
        revokeBoardAuthority({ actorEmail: superuser, memberId }, storage),
    },
    {
      name: 'deactivating a Member',
      create: () => createBoardMember(),
      remove: (memberId: string) =>
        deactivateMember({ actorEmail: superuser, memberId }, storage),
    },
    {
      name: "revoking an Administrator's Board Position",
      create: createBoardAdministrator,
      remove: (memberId: string) =>
        revokeBoardPositionFromAdministrator(
          { actorEmail: superuser, memberId },
          storage,
        ),
    },
    {
      name: 'deactivating an Administrator',
      create: createBoardAdministrator,
      remove: (memberId: string) =>
        deactivateAdministrator({ actorEmail: superuser, memberId }, storage),
    },
  ]

  it.each(removals)(
    'deletes the photo after $name',
    async ({ create, remove }) => {
      await emptyStorage()
      const member = await create()
      await upload({ ...photo, as: member.email })
      expect(await storedFiles()).toHaveLength(1)

      await remove(member.id)

      expect(await recordOf(member.id)).toBeUndefined()
      expect(await storedFiles()).toEqual([])
    },
  )

  it('starts a clean profile when authority is granted again', async () => {
    const club = await createClubRow('Regrant Club')
    const member = await createBoardMember(club.id)
    await getDb()
      .update(boardMembers)
      .set({
        displayOrder: 4,
        group: 'staff',
        publicEmail: 'old@example.com',
        showOnWebsite: false,
      })
      .where(eq(boardMembers.memberId, member.id))
    await upload({ ...photo, as: member.email })

    await revokeBoardAuthority(
      { actorEmail: superuser, memberId: member.id },
      storage,
    )
    await grantBoardAuthority({
      actor: { kind: 'superuser', email: superuser },
      boardPosition: 'Treasurer',
      memberId: member.id,
    })

    expect(await recordOf(member.id)).toMatchObject({
      displayOrder: 0,
      group: null,
      photoKey: null,
      publicEmail: null,
      showOnWebsite: true,
    })
    expect(
      (await browseBoardMembers()).find(
        (entry) => entry.memberId === member.id,
      ),
    ).toMatchObject({ photoUrl: null })
  })

  it('completes revocation when the photo cannot be deleted', async () => {
    const member = await createBoardMember()
    await upload({ ...photo, as: member.email })
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})

    await revokeBoardAuthority(
      { actorEmail: superuser, memberId: member.id },
      { ...storage, delete: () => Promise.reject(new Error('refused')) },
    )

    expect(await recordOf(member.id)).toBeUndefined()
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining('Unable to delete a stored file'),
    )
  })
})
