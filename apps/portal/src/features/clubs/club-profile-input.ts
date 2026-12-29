import { z } from 'zod'

export const DESCRIPTION_MAX_LENGTH = 300
export const URL_MAX_LENGTH = 2048
export const EMAIL_MAX_LENGTH = 254

/** Empty input clears a field. */
export const optionalText = z
  .string()
  .trim()
  .transform((value) => value || null)

const description = optionalText.pipe(
  z
    .string()
    .max(
      DESCRIPTION_MAX_LENGTH,
      `Description must be ${DESCRIPTION_MAX_LENGTH} characters or fewer.`,
    )
    .nullable(),
)

function httpsUrl(message: string, allowedHosts?: Array<string>) {
  return optionalText.transform((value, context) => {
    if (value === null) return null
    const url = /^https:\/\//i.test(value) ? URL.parse(value) : null
    if (
      url === null ||
      url.username ||
      url.password ||
      url.href.length > URL_MAX_LENGTH ||
      (allowedHosts && (!allowedHosts.includes(url.hostname) || url.port))
    ) {
      context.addIssue({ code: 'custom', message })
      return z.NEVER
    }
    return url.href
  })
}

export const publicEmail = optionalText
  .transform((email) => email?.toLowerCase() ?? null)
  .pipe(
    z
      .email('Public email must be a valid email address.')
      .max(EMAIL_MAX_LENGTH, 'Public email is too long.')
      .nullable(),
  )

/** The fields a Member with Club Access may change. */
export const clubProfileInput = z.object({
  clubId: z.string().uuid(),
  description,
  instagramUrl: httpsUrl(
    'Instagram must be a link starting with https://instagram.com/.',
    ['instagram.com', 'www.instagram.com'],
  ),
  linkUrl: httpsUrl('Other link must be a link starting with https://.'),
  publicEmail,
})

/** Administrators and the Superuser may also set the type. */
export const administratorClubProfileInput = clubProfileInput.extend({
  type: optionalText.pipe(z.enum(['student_group', 'course_union']).nullable()),
})
