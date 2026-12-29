import { z } from 'zod'

import { admitPortalCookie } from '../../auth/admission.js'
import type { PortalIdentity } from '../../auth/access.js'
import { hasTrustedOrigin } from '../../security/request-origin.js'
import {
  authorizeBoardPhoto,
  changeBoardPhoto,
  isBoardPhotoDenial,
} from '../board/board-photo.js'
import {
  authorizeClubLogo,
  changeClubLogo,
  isClubLogoDenial,
} from '../clubs/club-logo.js'
import { hasPageAuthority } from '../pages/authority.js'

import { detectImageFormat, toWebp } from './image.js'
import { IMAGE_MAX_BYTES, PDF_MAX_BYTES } from './limits.js'
import { deleteStoredFile, fileUrl, getFileStorage } from './storage.js'
import type { FileStorage } from './storage.js'

const LOGO_SIZE = 512
const PHOTO_SIZE = 800
const PAGE_IMAGE_SIZE = 2000
/** Room for the multipart boundaries and the text fields. */
const FORM_OVERHEAD_BYTES = 256 * 1024

const fields = z.discriminatedUnion('purpose', [
  z.object({ purpose: z.literal('club-logo'), clubId: z.string().uuid() }),
  // No `memberId` means the signed-in Board Member's own photo.
  z.object({
    purpose: z.literal('board-photo'),
    memberId: z.string().uuid().nullable(),
  }),
  z.object({ purpose: z.literal('page-file') }),
])

type Actor = Extract<PortalIdentity, { email: string }>

class UploadError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** `POST /api/uploads`. */
export async function handleUpload(
  request: Request,
  storage: FileStorage | undefined = getFileStorage(),
) {
  try {
    return await upload(request, storage)
  } catch (error) {
    if (error instanceof UploadError)
      return errorResponse(error.status, error.message)
    if (isBoardPhotoDenial(error))
      return errorResponse(403, 'You cannot change this photo.')
    if (isClubLogoDenial(error))
      return errorResponse(403, 'You cannot change this logo.')
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'Upload failed',
        error: error instanceof Error ? error.stack : String(error),
        service: 'portal',
        timestamp: new Date().toISOString(),
      }),
    )
    return errorResponse(500, 'Unable to upload the file. Try again.')
  }
}

async function upload(request: Request, storage: FileStorage | undefined) {
  if (request.method !== 'POST') {
    return errorResponse(405, 'Method not allowed.', { Allow: 'POST' })
  }
  // The CSRF middleware only covers server functions, not Nitro handlers.
  if (!hasTrustedOrigin(request))
    throw new UploadError(403, 'This request came from another site.')

  const identity = await admitPortalCookie(
    request.headers.get('cookie') ?? undefined,
  )
  if (identity.kind === 'anonymous')
    throw new UploadError(401, 'Sign in to upload files.')
  if (identity.kind === 'denied')
    throw new UploadError(403, 'You cannot upload files.')
  if (storage === undefined)
    throw new UploadError(503, 'File uploads are not available yet.')

  const editsPages = await hasPageAuthority(identity)
  const form = await readForm(request, editsPages)
  const parsed = fields.safeParse({
    purpose: form.get('purpose'),
    clubId: form.get('clubId'),
    memberId: form.get('memberId'),
  })
  const files = form.getAll('file')
  const file = files[0]
  if (!parsed.success || files.length !== 1 || typeof file === 'string')
    throw new UploadError(400, 'Send a purpose, its target, and one file.')
  const target = parsed.data

  // `undefined` for Page files, which belong to no record.
  const image =
    target.purpose === 'page-file'
      ? undefined
      : recordImage(identity, target, storage)
  if (image) {
    await image.authorize()
  } else if (!editsPages) {
    throw new UploadError(403, 'You cannot upload files for Pages.')
  }

  const stored = await prepareFile(image, file)
  try {
    await storage.put(stored.key, stored.body, stored.contentType)
  } catch (error) {
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'Unable to store a file',
        error: String(error),
        service: 'portal',
        timestamp: new Date().toISOString(),
      }),
    )
    throw new UploadError(503, 'Unable to store the file. Try again.')
  }

  if (image) {
    try {
      await image.save(stored.key)
    } catch (error) {
      await deleteStoredFile(storage, stored.key)
      throw error
    }
  }

  return Response.json(
    { key: stored.key, url: fileUrl(stored.key) },
    { status: 201 },
  )
}

/** An image saved on a record: where it goes and who may put it there. */
function recordImage(
  identity: Actor,
  target: Exclude<z.infer<typeof fields>, { purpose: 'page-file' }>,
  storage: FileStorage,
) {
  if (target.purpose === 'club-logo') {
    const { clubId } = target
    return {
      folder: 'logos',
      size: LOGO_SIZE,
      authorize: () => authorizeClubLogo(identity, clubId),
      save: (key: string) => changeClubLogo(identity, clubId, key, storage),
    }
  }
  const memberId = target.memberId ?? undefined
  return {
    folder: 'photos',
    size: PHOTO_SIZE,
    authorize: () => authorizeBoardPhoto(identity, memberId),
    save: (key: string) => changeBoardPhoto(identity, memberId, key, storage),
  }
}

async function prepareFile(
  image: { folder: string; size: number } | undefined,
  file: File,
) {
  const bytes = Buffer.from(await file.arrayBuffer())

  if (!image && bytes.toString('latin1', 0, 5) === '%PDF-') {
    if (bytes.length > PDF_MAX_BYTES)
      throw new UploadError(413, 'PDFs must be 30 MB or smaller.')
    return {
      key: `pages/${crypto.randomUUID()}/${pdfName(file.name)}.pdf`,
      body: bytes,
      contentType: 'application/pdf',
    }
  }

  if (!detectImageFormat(bytes)) {
    throw new UploadError(
      415,
      image
        ? 'Choose a PNG, JPEG, or WebP image.'
        : 'Choose a PNG, JPEG, WebP, or PDF file.',
    )
  }
  if (bytes.length > IMAGE_MAX_BYTES)
    throw new UploadError(413, 'Images must be 10 MB or smaller.')

  let body: Buffer
  try {
    body = await toWebp(bytes, image?.size ?? PAGE_IMAGE_SIZE)
  } catch (error) {
    if (String(error).includes('exceeds pixel limit'))
      throw new UploadError(413, 'That image has too many pixels.')
    throw new UploadError(415, 'That image could not be read.')
  }
  return {
    key: `${image?.folder ?? 'pages'}/${crypto.randomUUID()}.webp`,
    body,
    contentType: 'image/webp',
  }
}

/** The client's filename, reduced to something safe inside a key and URL. */
function pdfName(filename: string) {
  const name = filename
    .replace(/\.pdf$/i, '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 80)
    .replace(/^-+|-+$/g, '')
  return name || 'document'
}

/** Reads the body with a hard limit, whatever Content-Length claims. */
async function readForm(request: Request, allowPdf: boolean) {
  const contentType = request.headers.get('content-type') ?? ''
  if (!contentType.toLowerCase().startsWith('multipart/form-data'))
    throw new UploadError(415, 'Send the file as multipart form data.')

  // Only Page files can be PDFs, so nobody else needs the larger allowance.
  const limit =
    (allowPdf ? PDF_MAX_BYTES : IMAGE_MAX_BYTES) + FORM_OVERHEAD_BYTES
  const tooLarge = new UploadError(413, 'That file is too large.')
  if (Number(request.headers.get('content-length')) > limit) throw tooLarge
  if (!request.body) throw new UploadError(400, 'The request is empty.')

  const chunks: Array<Uint8Array> = []
  let length = 0
  const reader = request.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.byteLength
    if (length > limit) throw tooLarge
    chunks.push(value)
  }

  try {
    return await new Response(Buffer.concat(chunks), {
      headers: { 'content-type': contentType },
    }).formData()
  } catch {
    throw new UploadError(400, 'The form data could not be read.')
  }
}

function errorResponse(
  status: number,
  message: string,
  headers?: Record<string, string>,
) {
  return Response.json({ error: message }, { headers, status })
}
