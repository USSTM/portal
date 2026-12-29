# 09 — Serve Pages from the website

**What to build:** A minimal `apps/website` that renders Portal Pages. Styling can be basic until the design is ready.

**Blocked by:** 07 — Write and publish Pages

**Status:** resolved

Spec: [`../spec.md`](../spec.md)

- [x] `apps/website` is a server-rendered Astro app that reads the Portal only through its public API.
- [x] Published Pages render at their slugs, with navigation built from the Pages API.
- [x] The Portal has a built-in `home` Page, served at `/`. `/home` redirects to `/`, and Home cannot be placed in the navigation or be deleted, moved, or unpublished.
- [x] Portal responses are cached for about 60 seconds. If the Portal fails, the last cached copy is served.
- [x] With no cached copy, visitors get a clear error page with a `503` status. Unknown slugs return `404`.
- [x] Raw HTML and unknown tags in Page content are never executed.
- [x] Titles, descriptions, social metadata, and a sitemap are generated.
- [x] The app has a health endpoint and runs with the Portal under `pnpm dev`.
- [x] Tests cover rendering, caching, Portal failure, and missing Pages.

## Comments

`apps/website` (`@usstm/website`, Astro 7 with the Node adapter) renders Pages from the public API; `pnpm dev` serves it at `http://localhost:4321`. Migrations `0024_add-home-page` (seeds Home, and the test reset runs it) and `0025_keep-home-out-of-navigation` (a check constraint) add the built-in `home` Page. `pagePath` in `@usstm/content` gives each Page's address on the website.

Choices worth knowing:

- Home is in `GET /api/v1/pages` like any hidden Page, so the API shape is unchanged and the sitemap needs no special case.
- Answers are cached in memory for 60 seconds. A failure serves the last good copy and leaves the Portal alone for 10 seconds. A body that `renderContent` rejects counts as a failure. A `404` replaces the copy.
- A Page nobody has requested since it was unpublished keeps its old copy. If the Portal then fails before anyone asks for it again, that copy is served.
- `events`, `clubs`, `board`, and `contact-form` show "This section is coming soon."

For ticket 10:

- Set `PORTAL_API_URL` (the Portal's internal address), `WEBSITE_ORIGIN`, `HOST=0.0.0.0`, and `PORT`. Run `node server.mjs`, which refuses to start without the first two. The health check is `GET /health`.
- The build is self-contained: the runtime image needs `dist`, `server.mjs`, and `settings.mjs`, without `node_modules`. The build stage needs `apps/website` and `packages/content`. The Portal and auth Dockerfiles build unchanged.
- `robots.txt` allows everything, so beta must be blocked by the proxy (for example `X-Robots-Tag: noindex`).
- The content security policy needs no inline scripts or styles. It must allow the embed hosts in `frame-src` and the files bucket in `img-src`.
- `deployment/release-changes.sh` treats any change outside docs as a Portal release.

For tickets 11 to 13:

- `src/components/Content.astro` turns the renderable tree into HTML. It creates only the elements listed there, so a new tag (such as `question`) needs a branch in it.
- The home heading is the society's full name, written in `PageScreen.astro`; the hero replaces it (ticket 12). The styles are the design's colours and fonts only.
- In `pnpm dev`, uploaded files are served by the Portal at `/local-files/...`, which does not resolve on the website (ticket 11).

For ticket 16: Home has only a short "What is USSTM?" section. The questions and land acknowledgement are still to be imported.
