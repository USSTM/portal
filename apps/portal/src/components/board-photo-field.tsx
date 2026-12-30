import { useServerFn } from '@tanstack/react-start'

import { removeBoardPhotoAction } from '../features/board/board-photo-actions'

import { ImageUploadField } from './image-upload-field'

/**
 * Add, replace, or remove a Board Member's photo. Without a `memberId`, it is
 * the signed-in Board Member's own.
 */
export function BoardPhotoField({
  memberId,
  name,
  photoUrl,
  onChanged,
}: {
  memberId?: string
  name: string
  photoUrl: string | null
  onChanged: () => Promise<void>
}) {
  const removePhoto = useServerFn(removeBoardPhotoAction)
  return (
    <ImageUploadField
      alt={`Photo of ${name}`}
      imageUrl={photoUrl}
      note="This photo is public on the USSTM website."
      noun="photo"
      onChanged={onChanged}
      onRemove={() => removePhoto({ data: { memberId } })}
      uploadFields={{
        purpose: 'board-photo',
        ...(memberId ? { memberId } : {}),
      }}
    />
  )
}
