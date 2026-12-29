import { useState } from 'react'

import {
  IMAGE_ACCEPT,
  IMAGE_MAX_BYTES,
  UPLOAD_PATH,
} from '../features/files/limits'

import { Button } from './ui/button'

/** Add, replace, or remove a record's image. Each change is saved at once. */
export function ImageUploadField({
  noun,
  imageUrl,
  alt,
  uploadFields,
  note,
  onRemove,
  onChanged,
}: {
  noun: 'logo' | 'photo'
  imageUrl: string | null
  alt: string
  /** The purpose and target sent with the file. */
  uploadFields: Record<string, string>
  note?: string
  onRemove: () => Promise<void>
  onChanged: () => Promise<void>
}) {
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<string>()

  async function change(label: string, action: () => Promise<void>) {
    setError(undefined)
    setBusy(label)
    try {
      await action()
      await onChanged()
    } catch (failure) {
      setError(
        failure instanceof UploadFailed
          ? failure.message
          : `Unable to change the ${noun}. Reload the page and try again.`,
      )
    } finally {
      setBusy(undefined)
    }
  }

  function upload(input: HTMLInputElement) {
    const file = input.files?.[0]
    // Cleared so choosing the same file again retries it.
    input.value = ''
    if (!file) return
    if (file.size > IMAGE_MAX_BYTES) {
      setError('Images must be 10 MB or smaller.')
      return
    }
    void change(`Uploading ${noun}…`, async () => {
      const form = new FormData()
      for (const [name, value] of Object.entries(uploadFields))
        form.set(name, value)
      form.set('file', file)
      const response = await fetch(UPLOAD_PATH, { method: 'POST', body: form })
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: string
        } | null
        throw new UploadFailed(body?.error ?? `Unable to upload the ${noun}.`)
      }
    })
  }

  return (
    <div className="grid gap-2">
      {imageUrl ? (
        <img
          alt={alt}
          className="h-24 w-24 rounded-md border border-border object-contain"
          src={imageUrl}
        />
      ) : null}
      <label className="grid gap-1">
        <span className="text-sm font-medium">
          {imageUrl ? `Replace ${noun}` : `Add ${noun}`}
        </span>
        <input
          accept={IMAGE_ACCEPT}
          className="text-sm"
          disabled={busy !== undefined}
          onChange={(event) => upload(event.currentTarget)}
          type="file"
        />
        <span className="text-xs text-muted-foreground">
          PNG, JPEG, or WebP up to 10 MB. Saved as soon as you choose it.
          {note ? ` ${note}` : null}
        </span>
      </label>
      {imageUrl ? (
        <Button
          className="justify-self-start"
          disabled={busy !== undefined}
          onClick={() => void change(`Removing ${noun}…`, onRemove)}
          type="button"
          variant="outline"
        >
          Remove {noun}
        </Button>
      ) : null}
      <p className="text-sm text-muted-foreground" role="status">
        {busy}
      </p>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}

class UploadFailed extends Error {}
