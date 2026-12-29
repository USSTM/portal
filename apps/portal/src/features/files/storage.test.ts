import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DeleteObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3'
import { afterEach, describe, expect, it, vi } from 'vitest'

import localFiles from '../../../server/local-files.js'

import {
  createLocalStorage,
  createS3Storage,
  deleteStoredFile,
  fileUrl,
  getFileStorage,
  getLocalStorage,
} from './storage.js'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

function configure(bucket: string, region: string, nodeEnv = 'test') {
  vi.stubEnv('FILES_S3_BUCKET', bucket)
  vi.stubEnv('FILES_S3_REGION', region)
  vi.stubEnv('NODE_ENV', nodeEnv)
}

describe('S3 storage', () => {
  it('puts immutable objects and deletes them', async () => {
    const send = vi.fn().mockResolvedValue({})
    const storage = createS3Storage({ bucket: 'files', client: { send } })
    const body = Buffer.from('image')

    await storage.put('logos/a.webp', body, 'image/webp')
    await storage.delete('logos/a.webp')

    const [[put], [remove]] = send.mock.calls
    expect(put).toBeInstanceOf(PutObjectCommand)
    expect(put.input).toEqual({
      Body: body,
      Bucket: 'files',
      CacheControl: 'public, max-age=31536000, immutable',
      ContentType: 'image/webp',
      Key: 'logos/a.webp',
    })
    expect(remove).toBeInstanceOf(DeleteObjectCommand)
    expect(remove.input).toEqual({ Bucket: 'files', Key: 'logos/a.webp' })
  })

  it('is selected, with bucket URLs, when both settings are present', () => {
    configure('usstm-website-files', 'ca-central-1', 'production')

    expect(getFileStorage()).toBeDefined()
    expect(getLocalStorage()).toBeUndefined()
    expect(fileUrl('logos/a.webp')).toBe(
      'https://usstm-website-files.s3.ca-central-1.amazonaws.com/logos/a.webp',
    )
    expect(fileUrl(null)).toBeNull()
  })
})

describe('storage configuration', () => {
  it('uses a local directory outside production', () => {
    configure('', '')

    expect(getFileStorage()).toBeDefined()
    expect(fileUrl('logos/a.webp')).toBe('/local-files/logos/a.webp')
  })

  it.each([
    ['', '', 'production'],
    ['files', '', 'production'],
    ['', 'ca-central-1', 'production'],
    ['files', '', 'development'],
  ])('has no storage for %j %j in %s', (bucket, region, nodeEnv) => {
    configure(bucket, region, nodeEnv)

    expect(getFileStorage()).toBeUndefined()
    expect(getLocalStorage()).toBeUndefined()
    expect(fileUrl('logos/a.webp')).toBeNull()
  })

  it('logs, without throwing, when a file cannot be deleted', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})

    await deleteStoredFile(undefined, 'logos/a.webp')

    expect(log).toHaveBeenCalledOnce()
  })
})

describe('local storage', () => {
  it('writes, reads, and deletes, and refuses keys outside its layout', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'usstm-files-'))
    const storage = createLocalStorage(directory)

    await storage.put('pages/abc/a-b.pdf', Buffer.from('pdf'))
    expect(await readFile(join(directory, 'pages/abc/a-b.pdf'), 'utf8')).toBe(
      'pdf',
    )
    expect(await storage.read('pages/abc/a-b.pdf')).toEqual(Buffer.from('pdf'))
    await storage.delete('pages/abc/a-b.pdf')
    expect(await storage.read('pages/abc/a-b.pdf')).toBeUndefined()

    for (const key of ['../secret', 'logos/../../secret.webp', '/etc/passwd']) {
      await expect(storage.put(key, Buffer.from('x'))).rejects.toThrow()
      await expect(storage.delete(key)).rejects.toThrow()
      expect(await storage.read(key)).toBeUndefined()
    }
    await rm(directory, { recursive: true })
  })

  it('serves stored files in development only', async () => {
    const key = 'logos/served-by-storage-test.webp'
    const request = () => ({
      req: new Request(`http://portal.test/local-files/${key}`),
    })
    configure('', '')
    await getFileStorage()!.put(key, Buffer.from('webp'), 'image/webp')

    const response = await localFiles(request())
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('image/webp')
    expect(response.headers.get('Cache-Control')).toBe(
      'public, max-age=31536000, immutable',
    )

    configure('', '', 'production')
    expect((await localFiles(request())).status).toBe(404)

    configure('', '')
    await getFileStorage()!.delete(key)
    expect((await localFiles(request())).status).toBe(404)
  })
})
