# USSTM Website Specification

Status: approved 2026-12-28

Replaces the public site at `usstm.ca` with `apps/website`, a server-rendered app in this monorepo. The Portal becomes the source of truth for page content, Clubs, Events, and the public team list.

Domain language is defined in [`CONTEXT.md`](../../CONTEXT.md). The public Event contract is in [`docs/api/events.md`](../../docs/api/events.md).

## Goals

- Current students can quickly find Events, Clubs, and funding.
- Content changes appear within about a minute, without a deploy.
- Clubs maintain their own public profiles.
- The website stays small: no database, no admin interface, very little client JavaScript.

## Non-goals

- Drag-and-drop blocks, configurable content types, a menu builder, scheduled publishing, or approval workflows.
- Per-Club pages, a photo gallery, search, or full committee rosters.
- Changing the academic feedback form's questions, wording, or destination.
- Direct database access from the website.

## System shape

```text
apps/portal     editing, S3 uploads, public read API
apps/website    Astro, server-rendered
packages/content  Markdoc tag definitions and validation, used by both
```

- The website reads the Portal's public API over the internal Docker network and caches responses for about 60 seconds.
- If the Portal is unavailable, the website serves its last cached copy. That cache is in memory, so it does not survive a website restart.
- It runs as another container on the existing EC2 host. An EC2 outage takes `usstm.ca` down; this is an accepted tradeoff.

## Pages

A **Page** is a Markdoc document stored by the Portal, with a title, description, slug, published state, and navigation placement.

Markdoc rather than MDX: evaluating MDX executes JavaScript, so storing it in a database would let an Editor run code on the server. Markdoc allows only the tags we define and is validated before saving.

| Path | Main content | Tags |
| --- | --- | --- |
| `/` | Hero, this week's Events, What is USSTM, Clubs, funding, questions, land acknowledgement | layout in code, text from the `home` Page, `question` |
| `/events` | Upcoming and past Events as a list or monthly calendar; Orientation section | `events` |
| `/clubs` | Student groups and course unions; how to start one | `clubs` |
| `/team` | Board, committee paragraphs, past boards as text | `board` |
| `/governance` | Documents, meetings, minutes, membership | |
| `/elections` | Process, rules, results | |
| `/funding` | Budgets, policies, conference funding | |
| `/academics` | Crash courses; link to the feedback form | |
| `/lounge` | Hours, rules, booking | |
| `/resources` | Housing booklet, Ment | |
| `/contact` | Contact form | `contact-form` |
| `/academics/feedback-form` | Existing form | page in code |

General-purpose tags: `button`, `image`, `file`, `callout`, `embed` (allowlisted hosts only). New tags need a deploy.

Rules:

- The paths above, other than the feedback form, are **built-in Pages**: editable, but they cannot be deleted, moved, or unpublished.
- Home is the built-in Page with the slug `home`, served at `/` and never at `/home`. Its hero, Events, Clubs, and funding sections are in code. Its body is ordinary Markdoc: the first `##` section (What is USSTM) appears after this week's Events, and the remaining sections (questions, land acknowledgement) appear after funding.
- Editors can create other Pages at a single-segment slug, such as `/orientation`. Slugs used by the website itself are reserved.
- New Pages start unpublished. Saving a published Page updates the live site.
- Navigation placement is hidden, top level, or under About, plus an order number. Unpublished Pages never appear in navigation.
- Every save creates a revision recording its author's email. Restoring creates a new revision.
- Invalid Markdoc cannot be saved; the editor shows the error and line.
- Preview is rendered by the website, so it matches the real page. The preview endpoint is not reachable publicly.

## Portal changes

### Editor grant

- An **Editor** can create, edit, publish, and restore Pages and upload files. Nothing else.
- Administrators and the Superuser have the same abilities and assign the grant.
- Editor counts as a current grant: it can make a Member active, and must be included when deciding whether removing a last grant deactivates a Member. Deactivation removes it.

### Clubs

- New public fields: type (student group or course union), description (300 characters), logo, Instagram, one other link, and public email.
- The existing `contactEmail` stays private to the Portal.
- Members with Club Access edit everything except type. Administrators control type, names, and archiving.
- The website lists active Clubs, excluding the USSTM Club.

### Events

- Events gain a published state and default to published. Existing Events are migrated as published.
- Unpublished Events are visible to everyone signed in, labelled "Unpublished", so Clubs can spot conflicts.
- The public API omits unpublished Events. Its response shape does not change.

### Board Members

- New fields: photo, group (Executive, Director, Staff), display order, optional public email, and "show on website".
- "Show on website" defaults to on: names and positions are already public on the Office Hours calendar. Without a photo, the site shows initials.
- Administrators manage these fields. Board Members can upload their own photo.
- Losing Board Member authority removes the person from the website.

### Files

- Files are stored in S3 with bucket versioning enabled.
- Images: PNG, JPEG, or WebP. The Portal resizes them, converts them to WebP, and strips metadata. SVG is rejected because it can contain scripts.
- Documents: PDF, up to 30 MB. The largest existing file, the housing booklet, is 26 MB.
- The proxy currently limits request bodies to 1 MB, so the upload route needs a higher limit. The Portal and website content security policies must also allow the bucket.

### Public API

All read-only, credential-free, and `public, max-age=60`, matching the Events API:

- `GET /api/v1/clubs`
- `GET /api/v1/board`
- `GET /api/v1/pages` for navigation, and `GET /api/v1/pages/{slug}`

Unpublished Pages return `404`. Responses never include private emails, Member IDs, or revision authors.

## Forms

**Contact.** Handled by the website and sent with Postmark, keeping the current topics and recipients. All visitor input is escaped, and the endpoint has a rate limit and a hidden spam-trap field. The Cloudflare Worker is retired after launch.

**Academic feedback.** Kept as is: same address, questions, wording, required fields, and Google Apps Script destination, except that names and course codes may have accents and punctuation. The questions move from Supabase into code, and the page picks up the new site's styling.

## Design

A fresh design made with the `impeccable` skill. The approved direction is in [`design.md`](design.md).

- Audience: current science students. Home opens with a hero, followed directly by what is happening this week.
- Tone: confident and student-run.
- Starts from the existing logo and Portal navy, `#002956`.
- No parallax or carousels. The four pillars appear on Home as four short pennants.
- Mobile-first, WCAG 2.2 AA, and usable without JavaScript except for the forms.
- Dates and times display in Toronto time.

## Content import

A one-time script imports the content worth keeping from Supabase and the current site's source.

- Clubs are matched to import logos and Instagram links. Portal names win conflicts. Unmatched Clubs are reported for a person to resolve.
- Existing PDFs keep working at their `/assets/...` addresses through redirects.
- Old page addresses redirect to their replacements.
- Budgets for 2024/25 to 2026/27, and Club logos come from the USSTM shared drives. The source list is kept outside this public repository.
- Budgets are published as reviewed PDF summaries, never as links to the working spreadsheets.
- The most recently edited version of each budget and of the financial policies is treated as final and approved.
- Board photos are added after launch and do not block it. The Team page shows initials until then.
- Still needed from execs: election results after 2024/25. Launch does not wait for them.

### Old pages

| Old page | Goes to |
| --- | --- |
| Your Team, committee pages, Past Boards | `/team` |
| Governance, Meetings | `/governance` |
| Groups & Unions | `/clubs` |
| Calendar, Annual Events, Orientation, Formal, Yearbook/Gallery | `/events` |
| Budget, Policies, Conferences & Competitions | `/funding` |
| Crash Courses, Synergize | `/academics` |
| Science Lounge | `/lounge` |
| Resources, Ment | `/resources` |
| Elections, 2025 election pages | `/elections` |
| FAQ, Startup Certified, Student Spotlight | `/`; Home keeps a shortened FAQ, without Startup Certified |
| Section index pages | The closest Page above |

## Launch

1. Deploy to `beta.usstm.ca`, blocked from search engines.
2. Import content; execs review and correct it.
3. Remove the "Hhh" test Event and unpublish the "Hold for AWS X WiCS X Blueprint Case Comp" Event.
4. Point `usstm.ca` at EC2. Email DNS records are not touched.
5. Keep the GitHub Pages site available for rollback, then retire it, the Worker, and the website's Supabase project.

## Deployment changes

- CI builds a website image. The website is its own Compose project with its own Systems Manager document, release entry point, and deploy role.
- The shared proxy, owned by the infrastructure repository, gains the `beta.usstm.ca` and `usstm.ca` routes.
- A website-only change must not restart the Portal or run migrations.

## Conflicts with existing decisions

Each needs a new ADR or a revision:

- **ADR-0002** fixes authorization at three grants. Editor is a fourth.
- **ADR-0005** says Events have no draft state. They gain a published state.
- **ADR-0010** limits auditing to privileged changes. Administrator changes to grants, Clubs, and Board Members are audited; Page edits are tracked through revisions instead.
- **ADR-0012** excludes shared domain packages. `packages/content` is a narrow exception, because both apps must agree on the same tags.
- The **unified Portal spec** lists a general CMS and file uploads as non-goals. This adds deliberately limited versions of both.

ADR-0009 still holds: only the Portal touches the database. `CONTEXT.md` gains **Page** and **Editor**, and its **Event** definition changes because an Event may now be unpublished.

## Build order

Tracked as tickets in [`issues/`](issues/).
