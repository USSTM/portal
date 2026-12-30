# 13 — Show Clubs and the board

**What to build:** The `clubs` and `board` tags, in the approved design.

**Blocked by:** 02 — Give Clubs public profiles; 04 — Upload files, starting with Club logos; 05 — Give Board Members public profiles; 08 — Choose the website design; 09 — Serve Pages from the website

**Status:** resolved

Spec: [`../spec.md`](../spec.md)

- [x] The `clubs` tag groups Clubs into student groups and course unions, with logo, description, and links.
- [x] Clubs without a type, logo, description, or links still display sensibly.
- [x] The `board` tag groups people by Executive, Director, and Staff, in display order.
- [x] People without photos show initials.
- [x] Tests cover missing fields and grouping.

## Comments

Ticket 12 added `loadClubs()` in `src/lib/site.ts` (cached, `null` if the Portal has never answered) and `src/components/ClubList.astro` (logo or short name on a pennant, with a slot for more). The schema already reads every public field. `Cap.astro` and the `.pen`, `.band`, and `.clubs` styles are ready for the Team page. `Content.astro` still shows the placeholder for `clubs` and `board`; a block that needs full-width bands should be split out in `PageBody.astro`, as `events` is.

The `clubs` and `board` tags are built in `apps/website` (`Clubs.astro`, `Board.astro`, `loadBoard()` in `src/lib/site.ts`). Initials and pennant text are in `src/lib/names.ts`.

Choices worth knowing:

- Clubs: course unions, student groups, then "Other clubs" (no type). Board: Executive, Directors, Staff, then "Board members" (no group). Empty groups are left out.
- The headings and the one-line introductions of the Club groups are in code.
- A Club without a logo shows the shorter of its two names on its pennant, or initials if both are long. The row's text is always the full name, so a Club whose names are entered the wrong way round shows the abbreviation there: fix it in the Portal.
- `##` sections after `clubs` are navy bands with the heading beside the text. After `board` they are white, and `###` headings become a grid, as the sketch's committees do. Buttons at the end of such a section sit below the grid. The rules are in `PageBody.astro` and `Sections.astro`.
- Buttons on navy bands are now white, as in the sketch.
- Checked only in Chrome, against a fake Portal.

For ticket 16: write the Team Page as `{% board /%}`, then `## Committees` with a `###` heading for each committee, then past boards. Write the Clubs Page as `{% clubs /%}`, then `## How to start one`.

For launch: set each Club's type and each Board Member's group in the Portal, or they are listed under "Other clubs" and "Board members".
