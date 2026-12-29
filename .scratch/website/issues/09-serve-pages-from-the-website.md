# 09 — Serve Pages from the website

**What to build:** A minimal `apps/website` that renders Portal Pages. Styling can be basic until the design is ready.

**Blocked by:** 07 — Write and publish Pages

**Status:** ready-for-agent

Spec: [`../spec.md`](../spec.md)

- [ ] `apps/website` is a server-rendered Astro app that reads the Portal only through its public API.
- [ ] Published Pages render at their slugs, with navigation built from the Pages API.
- [ ] The Portal has a built-in `home` Page, served at `/`. `/home` redirects to `/`, and Home cannot be placed in the navigation or be deleted, moved, or unpublished.
- [ ] Portal responses are cached for about 60 seconds. If the Portal fails, the last cached copy is served.
- [ ] With no cached copy, visitors get a clear error page with a `503` status. Unknown slugs return `404`.
- [ ] Raw HTML and unknown tags in Page content are never executed.
- [ ] Titles, descriptions, social metadata, and a sitemap are generated.
- [ ] The app has a health endpoint and runs with the Portal under `pnpm dev`.
- [ ] Tests cover rendering, caching, Portal failure, and missing Pages.
