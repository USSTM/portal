# 12 — Show Events and build Home

**What to build:** The Home page and the `events` tag, in the approved design ([`../design.md`](../design.md)).

**Blocked by:** 01 — Unpublish Events; 08 — Choose the website design; 09 — Serve Pages from the website

**Status:** ready-for-agent

Spec: [`../spec.md`](../spec.md)

- [ ] The approved design is applied to the site layout, navigation, footer, and text Pages.
- [ ] Home has the hero, this week's Events, What is USSTM, Clubs, funding, questions, and land acknowledgement, and has a useful state when nothing is scheduled.
- [ ] What is USSTM, the questions, and the land acknowledgement come from the `home` Page's body, split by `##` section as the spec describes. A new `question` tag renders a question that opens in place.
- [ ] The `events` tag lists upcoming and past Events with date, time, location, and participating Clubs.
- [ ] The `events` tag also offers a monthly calendar with previous and next months. Multi-day Events span their days, and phones get a compact grid with the selected day's Events below.
- [ ] All dates and times display in Toronto time, including across daylight saving changes.
- [ ] Pages work without JavaScript, by keyboard, and at mobile widths.
- [ ] Tests cover the empty state, month boundaries, time zones, multi-day Events, and cross-Club Events.
