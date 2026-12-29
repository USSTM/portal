// Toronto dates and times, whatever time zone the server is in. A calendar day
// is text such as `2026-10-05` and a month `2026-10`, so arithmetic on them
// cannot be disturbed by daylight saving.

const clock = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Toronto',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function read(date: Date) {
  return Object.fromEntries(
    clock.formatToParts(date).map(({ type, value }) => [type, value]),
  )
}

export function dayOf(date: Date) {
  const { year, month, day } = read(date)
  return `${year}-${month}-${day}`
}

/** `4 pm`, `7:07 pm`. */
export function timeOf(date: Date) {
  const { hour, minute } = read(date)
  const hours = Number(hour)
  const minutes = minute === '00' ? '' : `:${minute}`
  return `${hours % 12 || 12}${minutes} ${hours < 12 ? 'am' : 'pm'}`
}

const utc = (day: string) => new Date(`${day}T00:00:00Z`)
const key = (date: Date) => date.toISOString().slice(0, 10)

export function addDays(day: string, count: number) {
  const date = utc(day)
  date.setUTCDate(date.getUTCDate() + count)
  return key(date)
}

/** 0 for Monday to 6 for Sunday. */
export function weekdayOf(day: string) {
  return (utc(day).getUTCDay() + 6) % 7
}

export function isDay(text: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const date = utc(text)
  return !Number.isNaN(date.getTime()) && key(date) === text
}

export function isMonth(text: string) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(text)
}

export function addMonths(month: string, count: number) {
  const date = utc(`${month}-01`)
  date.setUTCMonth(date.getUTCMonth() + count)
  return key(date).slice(0, 7)
}

export function daysIn(month: string) {
  return Number(addDays(`${addMonths(month, 1)}-01`, -1).slice(8))
}

function formatter(options: Intl.DateTimeFormatOptions) {
  const format = new Intl.DateTimeFormat('en-US', {
    ...options,
    timeZone: 'UTC',
  })
  return (day: string) => format.format(utc(day))
}

export const format = {
  /** `Mon` */
  weekday: formatter({ weekday: 'short' }),
  /** `Oct 5` */
  short: formatter({ month: 'short', day: 'numeric' }),
  /** `Oct 5, 2026` */
  withYear: formatter({ month: 'short', day: 'numeric', year: 'numeric' }),
  /** `Monday, October 5` */
  long: formatter({ weekday: 'long', month: 'long', day: 'numeric' }),
  /** `October 5` */
  monthDay: formatter({ month: 'long', day: 'numeric' }),
  /** `October 2026`, from `2026-10`. */
  month: (
    (full) => (month: string) =>
      full(`${month}-01`)
  )(formatter({ month: 'long', year: 'numeric' })),
}
