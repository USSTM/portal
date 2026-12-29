import { useServerFn } from '@tanstack/react-start'
import { useEffect, useRef, useState } from 'react'

import { overrideEditClubProfileAction } from '../features/clubs/club-profile-actions'
import { administratorClubProfileInput } from '../features/clubs/club-profile-input'
import type { ClubProfile } from '../features/clubs/club-profile'

import { ClubLogoField } from './club-logo-field'
import { ClubProfileFields, readClubProfileForm } from './club-profile-fields'
import { Button } from './ui/button'

/** The Administrator's editor for a Club's public profile, including type. */
export function ClubProfileDialog({
  club,
  onClose,
  onLogoChanged,
  onSaved,
}: {
  club: ClubProfile & {
    id: string
    fullName: string
    logoUrl: string | null
    type: 'student_group' | 'course_union' | null
  }
  onClose: () => void
  onLogoChanged: () => Promise<void>
  onSaved: () => Promise<void>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const editProfile = useServerFn(overrideEditClubProfileAction)
  const [error, setError] = useState<string>()

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const data = {
      ...readClubProfileForm(form),
      clubId: club.id,
      type: String(form.get('type') ?? ''),
    }
    const parsed = administratorClubProfileInput.safeParse(data)
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the profile.')
      return
    }
    try {
      await editProfile({ data })
      await onSaved()
    } catch {
      setError('Unable to save the profile. Reload the page and try again.')
    }
  }

  return (
    <dialog
      aria-labelledby="club-profile-dialog-title"
      className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-xl border border-border bg-card p-6 text-foreground shadow-xl backdrop:bg-black/50"
      onClose={onClose}
      ref={dialog}
    >
      <h3 className="font-semibold text-lg" id="club-profile-dialog-title">
        Public profile: {club.fullName}
      </h3>
      <div className="mt-4">
        <ClubLogoField club={club} onChanged={onLogoChanged} />
      </div>
      <form className="mt-4 grid gap-4" noValidate onSubmit={save}>
        <label className="grid gap-1">
          <span className="text-sm font-medium">Type</span>
          <select
            className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            defaultValue={club.type ?? ''}
            name="type"
          >
            <option value="">Not set</option>
            <option value="student_group">Student group</option>
            <option value="course_union">Course union</option>
          </select>
        </label>
        <ClubProfileFields club={club} />
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button
            onClick={() => dialog.current?.close()}
            type="button"
            variant="outline"
          >
            Cancel
          </Button>
          <Button type="submit">Save profile</Button>
        </div>
      </form>
    </dialog>
  )
}
