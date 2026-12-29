import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'

import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'

/** Stored objects never change: every upload gets a new key. */
export const FILE_CACHE_CONTROL = 'public, max-age=31536000, immutable'
export const LOCAL_FILES_PATH = '/local-files/'
const LOCAL_DIRECTORY = '.local-files'
const STORAGE_KEY =
  /^(logos|pages|photos)\/[a-z0-9-]+(\.webp|\/[a-z0-9-]+\.pdf)$/

export type FileStorage = {
  put: (key: string, body: Uint8Array, contentType: string) => Promise<void>
  delete: (key: string) => Promise<void>
}

export function createS3Storage({
  bucket,
  client,
}: {
  bucket: string
  client: Pick<S3Client, 'send'>
}): FileStorage {
  return {
    async put(key, body, contentType) {
      await client.send(
        new PutObjectCommand({
          Body: body,
          Bucket: bucket,
          CacheControl: FILE_CACHE_CONTROL,
          ContentType: contentType,
          Key: key,
        }),
      )
    },
    async delete(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
    },
  }
}

/** For development and tests, so neither needs AWS access. */
export function createLocalStorage(directory: string) {
  function path(key: string) {
    if (!STORAGE_KEY.test(key)) throw new Error('Invalid storage key')
    return join(directory, key)
  }
  return {
    async put(key: string, body: Uint8Array) {
      await mkdir(dirname(path(key)), { recursive: true })
      await writeFile(path(key), body)
    },
    async delete(key: string) {
      await rm(path(key), { force: true })
    },
    /** `undefined` when there is no such file. */
    async read(key: string) {
      if (!STORAGE_KEY.test(key)) return undefined
      return readFile(path(key)).catch(() => undefined)
    },
  }
}

/**
 * S3 when both settings are present. Otherwise a local directory outside
 * production, and nothing in production: files must never be written to the
 * container's disk.
 */
function storageSettings() {
  const bucket = process.env.FILES_S3_BUCKET
  const region = process.env.FILES_S3_REGION
  if (bucket && region) return { kind: 's3' as const, bucket, region }
  if (!bucket && !region && process.env.NODE_ENV !== 'production') {
    return { kind: 'local' as const, directory: resolve(LOCAL_DIRECTORY) }
  }
  return undefined
}

let s3Client: S3Client | undefined

export function getFileStorage(): FileStorage | undefined {
  const settings = storageSettings()
  if (settings?.kind === 'local') return createLocalStorage(settings.directory)
  if (settings?.kind !== 's3') return undefined
  // Credentials come from the default AWS chain (the EC2 instance role).
  s3Client ??= new S3Client({ region: settings.region })
  return createS3Storage({ bucket: settings.bucket, client: s3Client })
}

/** The local directory behind the dev server, if local storage is in use. */
export function getLocalStorage() {
  const settings = storageSettings()
  return settings?.kind === 'local'
    ? createLocalStorage(settings.directory)
    : undefined
}

/** The only place a public file URL is built. */
export function fileUrl(key: string | null) {
  const settings = storageSettings()
  if (key === null || settings === undefined) return null
  return settings.kind === 's3'
    ? `https://${settings.bucket}.s3.${settings.region}.amazonaws.com/${key}`
    : `${LOCAL_FILES_PATH}${key}`
}

/** Removes an object nothing refers to. A failure is logged, never thrown. */
export async function deleteStoredFile(
  storage: FileStorage | undefined,
  key: string,
) {
  try {
    if (storage === undefined) throw new Error('File storage is not configured')
    await storage.delete(key)
  } catch (error) {
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'Unable to delete a stored file',
        key,
        error: String(error),
        service: 'portal',
        timestamp: new Date().toISOString(),
      }),
    )
  }
}
