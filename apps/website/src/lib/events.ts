// What the pages show about Events. Nothing here reads the clock: callers pass
// the current time, so that cached Events are still sorted as of this request.
import {
  addDays,
  addMonths,
  dayOf,
  daysIn,
  format,
  isDay,
  isMonth,
  timeOf,
  weekdayOf,
} from './toronto'

/** Pennant colours. They rotate and carry no meaning. */
const COLOURS = ['sky', 'coral', 'mint'] as const
/** However far Events reach, the calendar stops this far from today. */
const MONTH_LIMIT = 24
export const PAST_PAGE_SIZE = 20

interface Club {
  shortName: string
  fullName: string
}

export interface PublicEvent {
  id: string
  title: string
  description: string
  location: string
  address: string
  startAt: string
  endAt: string
  owningClub: Club
  organizingClubs: Array<Club>
}

export interface SiteEvent {
  id: string
  title: string
  description: string
  location: string
  address: string
  start: Date
  end: Date
  firstDay: string
  lastDay: string
  colour: (typeof COLOURS)[number]
  host: Club
  partners: Array<Club>
}

/** In the order they start. */
export function toEvents(events: Array<PublicEvent>): Array<SiteEvent> {
  return events
    .map(({ startAt, endAt, owningClub, organizingClubs, ...event }) => {
      const start = new Date(startAt)
      const end = new Date(endAt)
      const firstDay = dayOf(start)
      // An Event that ends at midnight does not cover the day that begins then.
      const lastDay = dayOf(new Date(end.getTime() - 1))
      return {
        ...event,
        start,
        end,
        firstDay,
        lastDay: lastDay < firstDay ? firstDay : lastDay,
        host: owningClub,
        partners: organizingClubs.filter(
          (club) => club.fullName !== owningClub.fullName,
        ),
      }
    })
    .sort(
      (a, b) =>
        a.start.getTime() - b.start.getTime() || a.title.localeCompare(b.title),
    )
    .map((event, index) => ({
      ...event,
      colour: COLOURS[index % COLOURS.length],
    }))
}

/** Running now, or still to come. */
export function upcoming(events: Array<SiteEvent>, now: Date) {
  return events.filter((event) => event.end > now)
}

/** Finished, the latest first. */
export function past(events: Array<SiteEvent>, now: Date) {
  return events.filter((event) => event.end <= now).reverse()
}

export function onDay(events: Array<SiteEvent>, day: string) {
  return events.filter((event) => event.firstDay <= day && event.lastDay >= day)
}

/** Both dates of an Event that covers more than one day. */
export function dateRange({ firstDay, lastDay }: SiteEvent) {
  if (firstDay === lastDay) return null
  const name =
    firstDay.slice(0, 4) === lastDay.slice(0, 4)
      ? format.short
      : format.withYear
  return `${name(firstDay)} to ${name(lastDay)}`
}

export function timeRange({ start, end }: SiteEvent) {
  return `${timeOf(start)} to ${timeOf(end)}`
}

/** `Math Course Union, with ArtSci and VIRO` */
export function byline({ host, partners }: SiteEvent) {
  if (!partners.length) return host.fullName
  const names = new Intl.ListFormat('en-CA').format(
    partners.map((club) => club.fullName),
  )
  return `${host.fullName}, with ${names}`
}

/** Groups neighbours by the month they start in, keeping their order. */
export function byMonth(events: Array<SiteEvent>) {
  const groups: Array<{ month: string; events: Array<SiteEvent> }> = []
  for (const event of events) {
    const month = event.firstDay.slice(0, 7)
    const last = groups.at(-1)
    if (last?.month === month) last.events.push(event)
    else groups.push({ month, events: [event] })
  }
  return groups
}

/** Monday to Sunday of the week that holds `now`. */
export function thisWeek(events: Array<SiteEvent>, now: Date) {
  const today = dayOf(now)
  const monday = addDays(today, -weekdayOf(today))
  return Array.from({ length: 7 }, (_, index) => {
    const day = addDays(monday, index)
    return { day, events: onDay(events, day) }
  })
}

/** The months the calendar can show. */
export function monthLimits(events: Array<SiteEvent>, now: Date) {
  const current = dayOf(now).slice(0, 7)
  const months = [
    current,
    ...events.flatMap((event) => [
      event.firstDay.slice(0, 7),
      event.lastDay.slice(0, 7),
    ]),
  ].sort()
  const earliest = addMonths(current, -MONTH_LIMIT)
  const latest = addMonths(current, MONTH_LIMIT)
  return {
    first: months[0] < earliest ? earliest : months[0],
    last: months.at(-1)! > latest ? latest : months.at(-1)!,
  }
}

export type Query =
  | { view: 'list'; past: boolean; page: number }
  | { view: 'month'; month: string; day: string | null }

/** The address is untrusted: anything unexpected is ignored. */
export function readQuery(
  params: URLSearchParams,
  events: Array<SiteEvent>,
  now: Date,
): Query {
  if (params.get('view') !== 'month') {
    const isPast = params.get('when') === 'past'
    const pages = Math.ceil(past(events, now).length / PAST_PAGE_SIZE) || 1
    const asked = params.get('page') ?? ''
    const page = /^[1-9]\d{0,3}$/.test(asked) ? Number(asked) : 1
    return {
      view: 'list',
      past: isPast,
      page: isPast && page <= pages ? page : 1,
    }
  }
  const today = dayOf(now)
  const { first, last } = monthLimits(events, now)
  const asked = params.get('month') ?? ''
  const month =
    isMonth(asked) && asked >= first && asked <= last
      ? asked
      : today.slice(0, 7)
  const day = params.get('day') ?? ''
  return {
    view: 'month',
    month,
    day:
      isDay(day) && day.startsWith(month)
        ? day
        : defaultDay(events, month, today),
  }
}

/** Today or the next day with something on, else the first such day. */
function defaultDay(
  events: Array<SiteEvent>,
  month: string,
  today: string,
): string | null {
  const busy = daysOf(month).filter((day) => onDay(events, day).length)
  return busy.find((day) => day >= today) ?? busy[0] ?? null
}

function daysOf(month: string) {
  return Array.from(
    { length: daysIn(month) },
    (_, index) => `${month}-${String(index + 1).padStart(2, '0')}`,
  )
}

export interface Bar {
  event: SiteEvent
  /** The first day this bar covers. */
  day: string
  /** 1 for Monday. */
  column: number
  span: number
  /** It began before this bar. */
  continues: boolean
  /** A multi-day Event finishes on this bar. */
  ends: boolean
}

/**
 * The month's weeks, each with its days and a bar for every Event in it. Bars
 * are in the order the grid should fill them.
 */
export function monthWeeks(events: Array<SiteEvent>, month: string) {
  const days = daysOf(month)
  const weeks = []
  for (let start = 0; start < days.length;) {
    const from = weekdayOf(days[start])
    const week = days.slice(start, start + 7 - from)
    start += week.length
    const first = week[0]
    const last = week.at(-1)!
    const bars: Array<Bar> = events
      .filter((event) => event.firstDay <= last && event.lastDay >= first)
      .map((event) => {
        const day = event.firstDay < first ? first : event.firstDay
        const until = event.lastDay > last ? last : event.lastDay
        return {
          event,
          day,
          column: weekdayOf(day) + 1,
          span: weekdayOf(until) - weekdayOf(day) + 1,
          continues: event.firstDay < day,
          ends: event.firstDay !== event.lastDay && event.lastDay === until,
        }
      })
      .sort((a, b) => a.column - b.column || b.span - a.span)
    weeks.push({
      days: week.map((day) => ({
        day,
        column: weekdayOf(day) + 1,
        events: onDay(events, day),
      })),
      bars,
    })
  }
  return weeks
}
