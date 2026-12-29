// Reads the posted contact form, without trusting its shape.
import { readPost, refusal, TRAP, type Refusal } from '../forms/body'
import { FIELDS, type Values } from './fields'

export interface Posted {
  values: Values
  trapped: boolean
  /** Why the form cannot be used, with the status to answer. */
  refused?: Refusal
}

export async function readForm(request: Request): Promise<Posted> {
  const posted = await readPost(request)
  if ('refused' in posted) return { values: {}, trapped: false, ...posted }

  const { form } = posted
  const names = [...form.keys()]
  const known: ReadonlyArray<string> = [...FIELDS, TRAP]
  const values: Values = {}
  for (const field of FIELDS) {
    const value = form.get(field)
    if (value !== null) values[field] = value
  }
  // The form sends each of its own fields once, and nothing else.
  const odd =
    new Set(names).size !== names.length ||
    names.some((name) => !known.includes(name))
  return {
    values,
    trapped: Boolean(form.get(TRAP)),
    ...(odd && { refused: refusal(400) }),
  }
}
