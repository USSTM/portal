// Sends a file to the upload handler from the browser.
import { UPLOAD_PATH } from './limits'

/** Refused by the server, with a message to show. */
export class UploadFailed extends Error {}

/** `fields` are the purpose and target. Returns the stored file's address. */
export async function uploadFile(
  fields: Record<string, string>,
  file: File,
  failure: string,
) {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.set(name, value)
  form.set('file', file)
  const response = await fetch(UPLOAD_PATH, { method: 'POST', body: form })
  const body = (await response.json().catch(() => null)) as {
    url?: string
    error?: string
  } | null
  if (!response.ok || !body?.url) throw new UploadFailed(body?.error ?? failure)
  return body.url
}
