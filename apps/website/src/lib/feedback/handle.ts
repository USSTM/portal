// What happens when the academic feedback form is posted. The form promises
// anonymity towards the professor: nothing here may log an answer, a name, or
// an address, and only the form's own fields are passed on.
import type { AstroGlobal } from 'astro'

import { readPost, refusal } from '../forms/body'
import { createSubmitter, type Outcome } from '../forms/submit'
import { log } from '../log'
import { settings } from '../site'
import { readAnswers, validate, type Errors, type Values } from './answers'
import { PATH } from './questions'
import { relay } from './relay'

export interface FeedbackState {
  sent: boolean
  values: Values
  errors: Errors
  problem?: 'unreadable' | 'too_long' | 'limit' | 'rejected' | 'unconfirmed'
  /** Seconds until the limit allows another submission. */
  wait?: number
}

const submit = createSubmitter()

async function deliver(fields: Array<[string, string]>): Promise<Outcome> {
  const { dryRun, url } = settings.feedback
  if (dryRun) {
    log(
      'info',
      'Academic feedback would have been sent. Nothing is sent in development',
    )
    return 'sent'
  }
  return relay(fields, url, (text) => log('warn', text))
}

/**
 * Returns the redirect after success, or the state and status with which to
 * show the form again.
 */
export async function postFeedback(
  context: AstroGlobal,
): Promise<Response | (Partial<FeedbackState> & { status: number })> {
  const done = () => context.redirect(`${PATH}?sent`, 303)
  const posted = await readPost(context.request)
  if ('refused' in posted) return posted.refused
  const { values, trapped, odd } = readAnswers(posted.form)
  if (odd) return { values, ...refusal(400) }
  // Spam is told it worked, so that it does not try another way.
  if (trapped) return done()

  const checked = validate(values)
  if ('errors' in checked)
    return { values, errors: checked.errors, status: 422 }

  const result = await submit(context, checked.fields, () =>
    deliver(checked.fields),
  )
  if (result === 'sent') return done()
  if (typeof result === 'object')
    return { values, problem: 'limit', wait: result.wait, status: 429 }
  return { values, problem: result, status: 502 }
}
