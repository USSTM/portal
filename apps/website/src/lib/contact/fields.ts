// The contact form's fields, options, and rules.
import { z } from 'zod'

import { CONTACT_TOPICS } from '../../../settings.mjs'

export const PROGRAMS = [
  'Biology',
  'Biomedical Sciences',
  'Chemistry',
  'Computer Science',
  'Financial Mathematics',
  'Mathematics and Its Applications',
  'Medical Physics',
  'Other',
]
export const YEARS = ['Year 1', 'Year 2', 'Year 3', 'Year 4', 'Year 5', 'Other']
export const TOPICS = CONTACT_TOPICS
export const NAME_MAX = 50
export const SUBJECT_MAX = 50
export const EMAIL_MAX = 254
export const MESSAGE_MAX = 5000

/** In the order the form shows them. */
export const FIELDS = [
  'firstName',
  'lastName',
  'email',
  'program',
  'year',
  'natureOfRequest',
  'subject',
  'message',
] as const

export type Field = (typeof FIELDS)[number]

export const LABELS: Record<Field, string> = {
  firstName: 'First Name',
  lastName: 'Last Name',
  email: 'TMU Email',
  program: 'Program',
  year: 'Year',
  natureOfRequest: 'Nature of Request',
  subject: 'Subject',
  message: 'Message',
}

// Control characters and line separators: none belong in a one-line field.
const ONE_LINE = /^[^\p{Cc}\u2028\u2029]*$/u
// The same, but a message may have tabs and new lines.
const TEXT = /^(?:[\t\n]|[^\p{Cc}])*$/u
// Any script, with the punctuation and joiners that names use.
const NAME = /^[\p{L}\p{M}\p{Zs}.,'’‘()\-‐·\u200c\u200d]*$/u

const NAME_LENGTH = `Name must be between 1 and ${NAME_MAX} letters.`
const name = z
  .string(NAME_LENGTH)
  .trim()
  .min(1, { error: NAME_LENGTH, abort: true })
  .max(NAME_MAX, { error: NAME_LENGTH, abort: true })
  .refine(
    (value) => NAME.test(value) && /\p{L}/u.test(value),
    'Name can only include letters, spaces, hyphens, apostrophes, and full stops.',
  )

const choice = (values: ReadonlyArray<string>) =>
  z.enum(values as [string, ...Array<string>], 'Please select an option.')

const EMAIL = 'Please input your TMU email.'
const SUBJECT_LENGTH = `Subject must be between 3 and ${SUBJECT_MAX} characters.`

export const schema = z.object({
  firstName: name,
  lastName: name,
  // One plain address, so that nothing can add recipients to the reply.
  email: z
    .string(EMAIL)
    .trim()
    .max(EMAIL_MAX, { error: EMAIL, abort: true })
    .regex(/^[a-z0-9._%+'-]+@torontomu\.ca$/i, EMAIL),
  program: choice(PROGRAMS),
  year: choice(YEARS),
  natureOfRequest: choice(TOPICS.map(([value]) => value)),
  subject: z
    .string(SUBJECT_LENGTH)
    .trim()
    .min(3, SUBJECT_LENGTH)
    .max(SUBJECT_MAX, SUBJECT_LENGTH)
    .regex(
      ONE_LINE,
      'Subject cannot include line breaks or control characters.',
    ),
  message: z
    .string('Message must be at least 10 characters.')
    // Browsers send new lines as CR LF, but count them as one character.
    .overwrite((value) => value.replace(/\r\n?/g, '\n').trim())
    .min(10, 'Message must be at least 10 characters.')
    .max(
      MESSAGE_MAX,
      `Message must be at most ${MESSAGE_MAX.toLocaleString('en-CA')} characters.`,
    )
    .regex(TEXT, 'Message cannot include control characters.'),
})

export type Message = z.infer<typeof schema>
export type Values = Partial<Record<Field, string>>
export type Errors = Partial<Record<Field, string>>

export function validate(
  values: Values,
): { message: Message } | { errors: Errors } {
  const result = schema.safeParse(values)
  if (result.success) return { message: result.data }
  const errors: Errors = {}
  for (const issue of result.error.issues)
    errors[issue.path[0] as Field] ??= issue.message
  return { errors }
}
