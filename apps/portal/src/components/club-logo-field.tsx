import { useServerFn } from '@tanstack/react-start'

import { removeClubLogoAction } from '../features/clubs/club-profile-actions'

import { ImageUploadField } from './image-upload-field'

/** Add, replace, or remove a Club's logo. */
export function ClubLogoField({
  club,
  onChanged,
}: {
  club: { id: string; fullName: string; logoUrl: string | null }
  onChanged: () => Promise<void>
}) {
  const removeLogo = useServerFn(removeClubLogoAction)
  return (
    <ImageUploadField
      alt={`${club.fullName} logo`}
      imageUrl={club.logoUrl}
      noun="logo"
      onChanged={onChanged}
      onRemove={() => removeLogo({ data: { clubId: club.id } })}
      uploadFields={{ purpose: 'club-logo', clubId: club.id }}
    />
  )
}
