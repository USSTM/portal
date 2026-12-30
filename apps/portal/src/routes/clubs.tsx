import { Link, createFileRoute, useRouter } from '@tanstack/react-router'
import { useServerFn } from '@tanstack/react-start'
import { useState } from 'react'
import { toast } from 'sonner'

import { getPortalShell } from '../auth/shell'
import { AccessDenied, SignIn } from '../components/auth-state'
import { ClubLogoField } from '../components/club-logo-field'
import {
  ClubProfileFields,
  readClubProfileForm,
} from '../components/club-profile-fields'
import { Button } from '../components/ui/button'
import {
  editClubProfileAction,
  getEditableClubProfiles,
} from '../features/clubs/club-profile-actions'
import { clubProfileInput } from '../features/clubs/club-profile-input'

export const Route = createFileRoute('/clubs')({
  component: ClubProfiles,
  loader: async () => {
    const shell = await getPortalShell()
    const clubs =
      shell.kind === 'member' && shell.capabilities.clubProfile
        ? await getEditableClubProfiles()
        : []
    return { clubs, shell }
  },
})

function ClubProfiles() {
  const { clubs, shell } = Route.useLoaderData()
  if (shell.kind === 'anonymous') return <SignIn />
  if (shell.kind === 'denied') return <AccessDenied />

  return (
    <>
      <div>
        <h1 className="text-3xl md:text-4xl font-bold text-foreground tracking-tight">
          Club profile
        </h1>
        <p className="text-base text-muted-foreground mt-1">
          Everything on this page is public. Leave a field empty to remove it.
        </p>
      </div>

      {shell.capabilities.administrator ? (
        <p>
          Edit Club profiles from the{' '}
          <Link className="text-primary underline" to="/admin/clubs">
            Clubs administration page
          </Link>
          .
        </p>
      ) : clubs.length === 0 ? (
        <p className="text-muted-foreground">
          You have no Club profiles to edit.
        </p>
      ) : (
        clubs.map((club) => <ClubProfileForm club={club} key={club.id} />)
      )}
    </>
  )
}

function ClubProfileForm({
  club,
}: {
  club: ReturnType<typeof Route.useLoaderData>['clubs'][number]
}) {
  const router = useRouter()
  const editProfile = useServerFn(editClubProfileAction)
  const [error, setError] = useState<string>()

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = {
      ...readClubProfileForm(new FormData(event.currentTarget)),
      clubId: club.id,
    }
    const parsed = clubProfileInput.safeParse(data)
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the profile.')
      return
    }
    try {
      await editProfile({ data })
      setError(undefined)
      await router.invalidate()
      toast.success('Club profile saved.')
    } catch {
      setError('Unable to save the profile. Reload the page and try again.')
    }
  }

  return (
    <section className="bg-card border border-border rounded-xl p-6 shadow-sm max-w-2xl">
      <h2 className="text-xl font-semibold mb-4">{club.fullName}</h2>
      <div className="mb-4">
        <ClubLogoField club={club} onChanged={() => router.invalidate()} />
      </div>
      <form className="grid gap-4" noValidate onSubmit={save}>
        <ClubProfileFields club={club} />
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        <Button className="justify-self-start" type="submit">
          Save profile
        </Button>
      </form>
    </section>
  )
}
