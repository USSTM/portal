// What a visitor answered: reading it, checking it, and writing what is sent.
import { TRAP } from '../forms/body'
import { SECTIONS, type Question } from './questions'

/** Every question, in the order shown and sent, with its section. */
export const QUESTIONS = SECTIONS.flatMap(({ heading, questions }) =>
  questions.flatMap((question) =>
    (question.type === 'ratings' ? question.rows : [question]).map((one) => ({
      ...one,
      section: heading,
    })),
  ),
)

/** By question id. A radio question nobody answered has no entry. */
export type Values = Partial<Record<string, string>>
export type Errors = Partial<Record<string, string>>

export function readAnswers(form: URLSearchParams) {
  const values: Values = {}
  // A name two questions share arrives twice, in the order of the questions.
  const waiting = new Map<string, Array<string>>()
  for (const { name } of QUESTIONS) waiting.set(name, form.getAll(name))
  for (const { id, name } of QUESTIONS) values[id] = waiting.get(name)!.shift()
  // More answers than questions, or a field that is not on the form.
  const odd =
    [...waiting.values()].some((left) => left.length > 0) ||
    [...form.keys()].some((name) => name !== TRAP && !waiting.has(name))
  return { values, trapped: Boolean(form.get(TRAP)), odd }
}

// What a browser accepts in an email field, from the HTML standard.
const EMAIL =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/

/** The value as a browser would submit it from this kind of control. */
function asSubmitted({ type }: Question, value: string) {
  if (type === 'textarea') return value.replace(/\r\n?/g, '\n')
  if (type === 'email')
    return value.replace(/[\r\n]/g, '').replace(/^[\t\f ]+|[\t\f ]+$/g, '')
  return value
}

function isDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

/** The browser's rules, and no others. */
function problem(question: Question, value: string | undefined) {
  if (question.type === 'radios') {
    if (value === undefined)
      return question.required ? 'Please select an option.' : undefined
    return question.options.includes(value)
      ? undefined
      : 'Please select an option.'
  }
  if (!value)
    return question.required ? 'Please answer this question.' : undefined
  if (question.maxlength && value.length > question.maxlength)
    return `Use at most ${question.maxlength} characters.`
  if (question.type === 'textarea') return
  if (question.type === 'email' && !EMAIL.test(value))
    return 'Enter an email address, such as name@example.com.'
  if (question.type === 'date' && !isDate(value)) return 'Enter a date.'
  // As the `pattern` attribute is applied: to the whole value.
  if (
    question.pattern &&
    !new RegExp(`^(?:${question.pattern})$`, 'v').test(value)
  )
    return question.mismatch ?? 'Enter a date.'
}

/** The fields to send, in order, or what is wrong. */
export function validate(
  values: Values,
): { fields: Array<[string, string]> } | { errors: Errors } {
  const fields: Array<[string, string]> = []
  const errors: Errors = {}
  for (const question of QUESTIONS) {
    let value = values[question.id]
    // Like a browser: an empty box is sent, an unanswered radio is not.
    if (question.type !== 'radios') value = asSubmitted(question, value ?? '')
    const error = problem(question, value)
    if (error) errors[question.id] = error
    if (value !== undefined) fields.push([question.name, value])
  }
  return Object.keys(errors).length ? { errors } : { fields }
}
