import { useServerFn } from '@tanstack/react-start'
import { useEffect, useRef, useState } from 'react'

import { updateBoardProfileAction } from '../features/admin/board-member-actions'
import {
  BOARD_GROUPS,
  DISPLAY_ORDER_MAX,
  boardProfileInput,
} from '../features/board/board-profile-input'
import { EMAIL_MAX_LENGTH } from '../features/clubs/club-profile-input'

import { BoardPhotoField } from './board-photo-field'
import { Button } from './ui/button'

const inputClassName =
  'w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring'

/** The editor for what the website shows about a Board Member. */
export function BoardProfileDialog({
  boardMember,
  onClose,
  onPhotoChanged,
  onSaved,
}: {
  boardMember: {
    memberId: string
    displayName: string
    group: 'executive' | 'director' | 'staff' | null
    displayOrder: number
    publicEmail: string | null
    showOnWebsite: boolean
    photoUrl: string | null
  }
  onClose: () => void
  onPhotoChanged: () => Promise<void>
  onSaved: () => Promise<void>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const updateProfile = useServerFn(updateBoardProfileAction)
  const [error, setError] = useState<string>()

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const data = {
      memberId: boardMember.memberId,
      group: String(form.get('group') ?? ''),
      displayOrder: Number(form.get('displayOrder') ?? 0),
      publicEmail: String(form.get('publicEmail') ?? ''),
      showOnWebsite: form.get('showOnWebsite') === 'on',
    }
    const parsed = boardProfileInput.safeParse(data)
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the profile.')
      return
    }
    try {
      await updateProfile({ data })
      await onSaved()
    } catch {
      setError('Unable to save the profile. Reload the page and try again.')
    }
  }

  return (
    <dialog
      aria-labelledby="board-profile-dialog-title"
      className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-xl border border-border bg-card p-6 text-foreground shadow-xl backdrop:bg-black/50"
      onClose={onClose}
      ref={dialog}
    >
      <h3 className="font-semibold text-lg" id="board-profile-dialog-title">
        Public profile: {boardMember.displayName}
      </h3>
      <div className="mt-4">
        <BoardPhotoField
          memberId={boardMember.memberId}
          name={boardMember.displayName}
          onChanged={onPhotoChanged}
          photoUrl={boardMember.photoUrl}
        />
      </div>
      <form className="mt-4 grid gap-4" noValidate onSubmit={save}>
        <label className="grid gap-1">
          <span className="text-sm font-medium">Group</span>
          <select
            className={inputClassName}
            defaultValue={boardMember.group ?? ''}
            name="group"
          >
            <option value="">Not set</option>
            {BOARD_GROUPS.map((group) => (
              <option key={group.value} value={group.value}>
                {group.label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          <span className="text-sm font-medium">Display order</span>
          <input
            className={inputClassName}
            defaultValue={boardMember.displayOrder}
            max={DISPLAY_ORDER_MAX}
            min={0}
            name="displayOrder"
            step={1}
            type="number"
          />
          <span className="text-xs text-muted-foreground">
            Lower numbers appear first.
          </span>
        </label>
        <label className="grid gap-1">
          <span className="text-sm font-medium">Public email</span>
          <input
            className={inputClassName}
            defaultValue={boardMember.publicEmail ?? ''}
            maxLength={EMAIL_MAX_LENGTH}
            name="publicEmail"
            type="email"
          />
          <span className="text-xs text-muted-foreground">
            Optional. Shown on the website.
          </span>
        </label>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            defaultChecked={boardMember.showOnWebsite}
            name="showOnWebsite"
            type="checkbox"
          />
          Show on website
        </label>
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
