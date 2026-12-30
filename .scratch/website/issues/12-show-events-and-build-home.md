# 12 — Show Events and build Home

**What to build:** The Home page and the `events` tag, in the approved design ([`../design.md`](../design.md)).

**Blocked by:** 01 — Unpublish Events; 08 — Choose the website design; 09 — Serve Pages from the website

**Status:** resolved

Spec: [`../spec.md`](../spec.md)

- [x] The approved design is applied to the site layout, navigation, footer, and text Pages.
- [x] Home has the hero, this week's Events, What is USSTM, Clubs, funding, questions, and land acknowledgement, and has a useful state when nothing is scheduled.
- [x] What is USSTM, the questions, and the land acknowledgement come from the `home` Page's body, split by `##` section as the spec describes. A new `question` tag renders a question that opens in place.
- [x] The `events` tag lists upcoming and past Events with date, time, location, and participating Clubs.
- [x] The `events` tag also offers a monthly calendar with previous and next months. Multi-day Events span their days, and phones get a compact grid with the selected day's Events below.
- [x] All dates and times display in Toronto time, including across daylight saving changes.
- [x] Pages work without JavaScript, by keyboard, and at mobile widths.
- [x] Tests cover the empty state, month boundaries, time zones, multi-day Events, and cross-Club Events.

## Comments

The design is applied across `apps/website`, with the `events` tag (list, month, past), Home, and a `question` tag. There is still no client JavaScript: views, months, and days are query parameters (`view`, `month`, `day`, `when`, `page`), and unknown values are ignored.

Choices worth knowing:

- Dates come from `src/lib/toronto.ts` and `src/lib/events.ts`. The calendar reaches from the first Event to the last, at most 24 months from today. Past Events are 20 to a page.
- Home's numbers, value pennants, Clubs, and funding are in code. Its first `##` section (with any text before it) follows this week; each later section gets a band.
- Home shows eight Clubs, those with logos first.
- Below 960px the header links move into one Menu button.
- Text Pages get a contents list from three `##` headings. A list whose every item starts with a `file` tag or a PDF link is ruled. On a Page with the `events` tag, the `##` sections after it get coral bands (orientation).
- The pages have been checked only in Chrome. Safari and Firefox have not been tried.

