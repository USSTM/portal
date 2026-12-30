import { useRef, useState } from 'react'

import {
  IMAGE_ACCEPT,
  IMAGE_MAX_BYTES,
  PDF_MAX_BYTES,
} from '../features/files/limits'
import { UploadFailed, uploadFile } from '../features/files/upload-request'
import { fileTag, imageTag } from '../features/pages/insert'

import { fieldClass } from './page-placement'
import { Button } from './ui/button'

type Kind = 'image' | 'file'

const kinds = {
  image: {
    accept: IMAGE_ACCEPT,
    maxBytes: IMAGE_MAX_BYTES,
    wrong: 'Choose a PNG, JPEG, or WebP image.',
    tooLarge: 'Images must be 10 MB or smaller.',
    hint: 'PNG, JPEG, or WebP up to 10 MB.',
  },
  file: {
    accept: 'application/pdf',
    maxBytes: PDF_MAX_BYTES,
    wrong: 'Choose a PDF.',
    tooLarge: 'PDFs must be 30 MB or smaller.',
    hint: 'PDF up to 30 MB.',
  },
}

/** Uploads an image or a PDF and hands back the tag that shows it. */
export function PageFiles({
  onInsert,
  onBusy,
}: {
  /** `ownLine` for a tag that must not share its line. */
  onInsert: (tag: string, ownLine: boolean) => void
  onBusy: (busy: boolean) => void
}) {
  const [kind, setKind] = useState<Kind>()
  const [words, setWords] = useState('')
  const [caption, setCaption] = useState('')
  const [decorative, setDecorative] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const fileInput = useRef<HTMLInputElement>(null)

  function open(next: Kind | undefined) {
    setKind(next)
    setWords('')
    setCaption('')
    setDecorative(false)
    setError(undefined)
  }

  async function insert(chosen: Kind) {
    const rules = kinds[chosen]
    const file = fileInput.current?.files?.[0]
    const problem = !file
      ? 'Choose a file.'
      : !rules.accept.split(',').includes(file.type)
        ? rules.wrong
        : file.size > rules.maxBytes
          ? rules.tooLarge
          : !words.trim() && chosen === 'file'
            ? 'Write the text of the link.'
            : !words.trim() && !decorative
              ? 'Describe the image, or mark it as decorative.'
              : undefined
    setError(problem)
    if (problem || !file) return
    setBusy(true)
    onBusy(true)
    try {
      const url = await uploadFile(
        { purpose: 'page-file' },
        file,
        'Unable to upload the file. Try again.',
      )
      if (chosen === 'image')
        onInsert(imageTag(url, decorative ? null : words, caption), true)
      else onInsert(fileTag(url, words), false)
      open(undefined)
    } catch (failure) {
      setError(
        failure instanceof UploadFailed
          ? failure.message
          : 'Unable to upload the file. Try again.',
      )
    } finally {
      setBusy(false)
      onBusy(false)
    }
  }

  // These fields are inside the Page's form: Enter must not save the Page.
  const enter = (event: React.KeyboardEvent) => {
    if (event.key !== 'Enter' || !kind) return
    event.preventDefault()
    if (!busy) void insert(kind)
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {(['image', 'file'] as const).map((value) => (
          <Button
            aria-expanded={kind === value}
            disabled={busy}
            key={value}
            onClick={() => open(value)}
            size="sm"
            type="button"
            variant="outline"
          >
            {value === 'image' ? 'Insert image' : 'Insert PDF'}
          </Button>
        ))}
      </div>
      {kind ? (
        <fieldset
          className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-4"
          disabled={busy}
          // Any change to the fields below may have fixed what was wrong.
          onChange={() => setError(undefined)}
        >
          <legend className="sr-only">
            {kind === 'image' ? 'Insert image' : 'Insert PDF'}
          </legend>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {kind === 'image' ? 'Image' : 'PDF'}
            <input
              accept={kinds[kind].accept}
              className="text-sm font-normal"
              key={kind}
              ref={fileInput}
              type="file"
            />
            <span className="text-xs font-normal text-muted-foreground">
              {kinds[kind].hint} Anyone with its address can open it as soon as
              it is uploaded, even before you save.
            </span>
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            {kind === 'image' ? 'Alt text (describes the image)' : 'Link text'}
            <input
              className={fieldClass}
              disabled={decorative}
              maxLength={300}
              onChange={(event) => setWords(event.target.value)}
              onKeyDown={enter}
              value={decorative ? '' : words}
            />
          </label>
          {kind === 'image' ? (
            <>
              <label className="flex items-start gap-2 text-sm">
                <input
                  checked={decorative}
                  className="mt-1"
                  onChange={(event) => setDecorative(event.target.checked)}
                  type="checkbox"
                />
                Decorative: it adds nothing that the text does not say
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium">
                Caption (optional)
                <input
                  className={fieldClass}
                  maxLength={300}
                  onChange={(event) => setCaption(event.target.value)}
                  onKeyDown={enter}
                  value={caption}
                />
              </label>
            </>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void insert(kind)} size="sm" type="button">
              Upload and insert
            </Button>
            <Button
              onClick={() => open(undefined)}
              size="sm"
              type="button"
              variant="outline"
            >
              Cancel
            </Button>
          </div>
          <p className="text-sm text-muted-foreground" role="status">
            {busy ? 'Uploading…' : null}
          </p>
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </fieldset>
      ) : null}
    </div>
  )
}
