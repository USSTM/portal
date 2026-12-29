// What happens when the contact form is posted.
import type { RenderableTreeNode } from '@usstm/content'
import type { AstroGlobal } from 'astro'

import { isTag } from '../content'
import { createSubmitter, type Outcome } from '../forms/submit'
import { log } from '../log'
import { settings } from '../site'
import { readForm } from './body'
import { validate, type Errors, type Message, type Values } from './fields'
import { send } from './postmark'

export type Problem =
  | 'unreadable'
  | 'too_long'
  | 'limit'
  | 'rejected'
  | 'unconfirmed'
  | 'unavailable'

/** What the form on this request's Page should show. */
export interface ContactState {
  /** Where the Page lives, which is where the form posts. */
  path: string
  sent: boolean
  values: Values
  errors: Errors
  problem?: Problem
  /** Seconds until the limit allows another message. */
  wait?: number
  /** Set once the form is on the Page, so that it appears only once. */
  shown?: boolean
}

export function hasContactForm(node: RenderableTreeNode): boolean {
  return (
    isTag(node) &&
    (node.name === 'ContactForm' || node.children.some(hasContactForm))
  )
}

const submit = createSubmitter()

async function deliver(message: Message): Promise<Outcome> {
  const { mail } = settings
  if (mail!.dryRun) {
    log(
      'info',
      'A contact message would have been sent. POSTMARK_SERVER_TOKEN is not set',
    )
    return 'sent'
  }
  return send(message, mail!, (text) => log('warn', text))
}

/**
 * Handles a POST to a Page with the form. Returns the redirect after success,
 * or the state and status with which to show the Page again.
 */
export async function postContact(
  context: AstroGlobal,
  path: string,
): Promise<Response | (Partial<ContactState> & { status: number })> {
  const done = () => context.redirect(`${path}?sent`, 303)
  const { values, trapped, refused } = await readForm(context.request)
  if (refused) return { values, ...refused }
  // Spam is told it worked, so that it does not try another way.
  if (trapped) return done()
  if (!settings.mail) return { values, problem: 'unavailable', status: 503 }

  const checked = validate(values)
  if ('errors' in checked)
    return { values, errors: checked.errors, status: 422 }

  const result = await submit(context, checked.message, () =>
    deliver(checked.message),
  )
  if (result === 'sent') return done()
  if (typeof result === 'object')
    return { values, problem: 'limit', wait: result.wait, status: 429 }
  return { values, problem: result, status: 502 }
}
