import { z } from 'zod'

import { optionalText, publicEmail } from '../clubs/club-profile-input.js'

export const BOARD_GROUPS = [
  { value: 'executive', label: 'Executive' },
  { value: 'director', label: 'Director' },
  { value: 'staff', label: 'Staff' },
] as const

export const DISPLAY_ORDER_MAX = 9999

/** The public profile fields only Administrators and the Superuser may change. */
export const boardProfileInput = z.object({
  memberId: z.string().uuid(),
  group: optionalText.pipe(
    z.enum(['executive', 'director', 'staff']).nullable(),
  ),
  displayOrder: z
    .number()
    .int('Display order must be a whole number.')
    .min(0, 'Display order cannot be negative.')
    .max(
      DISPLAY_ORDER_MAX,
      `Display order cannot be above ${DISPLAY_ORDER_MAX}.`,
    ),
  publicEmail,
  showOnWebsite: z.boolean(),
})

export type BoardProfileValues = z.output<typeof boardProfileInput>
