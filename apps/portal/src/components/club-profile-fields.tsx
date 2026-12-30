import { useState } from 'react'

import {
  DESCRIPTION_MAX_LENGTH,
  EMAIL_MAX_LENGTH,
  URL_MAX_LENGTH,
} from '../features/clubs/club-profile-input'
import type { ClubProfile } from '../features/clubs/club-profile'

const inputClassName =
  'w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'

export function ClubProfileFields({ club }: { club: ClubProfile }) {
  const [length, setLength] = useState(club.description?.length ?? 0)
  return (
    <>
      <label className="grid gap-1">
        <span className="text-sm font-medium">Description</span>
        <textarea
          className={inputClassName}
          defaultValue={club.description ?? ''}
          maxLength={DESCRIPTION_MAX_LENGTH}
          name="description"
          onChange={(event) => setLength(event.target.value.length)}
          rows={4}
        />
        <span className="text-xs text-muted-foreground">
          {length} of {DESCRIPTION_MAX_LENGTH} characters
        </span>
      </label>
      <label className="grid gap-1">
        <span className="text-sm font-medium">Instagram link</span>
        <input
          className={inputClassName}
          defaultValue={club.instagramUrl ?? ''}
          maxLength={URL_MAX_LENGTH}
          name="instagramUrl"
          placeholder="https://instagram.com/yourclub"
          type="url"
        />
      </label>
      <label className="grid gap-1">
        <span className="text-sm font-medium">Other link</span>
        <input
          className={inputClassName}
          defaultValue={club.linkUrl ?? ''}
          maxLength={URL_MAX_LENGTH}
          name="linkUrl"
          placeholder="https://"
          type="url"
        />
      </label>
      <label className="grid gap-1">
        <span className="text-sm font-medium">Public email</span>
        <input
          className={inputClassName}
          defaultValue={club.publicEmail ?? ''}
          maxLength={EMAIL_MAX_LENGTH}
          name="publicEmail"
          type="email"
        />
      </label>
    </>
  )
}

export function readClubProfileForm(form: FormData) {
  return {
    description: String(form.get('description') ?? ''),
    instagramUrl: String(form.get('instagramUrl') ?? ''),
    linkUrl: String(form.get('linkUrl') ?? ''),
    publicEmail: String(form.get('publicEmail') ?? ''),
  }
}
