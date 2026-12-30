# 07 — Write and publish Pages

**What to build:** Markdoc Pages stored in the Portal, with an editor, revisions, and a public API.

**Blocked by:** 06 — Add the Editor grant

**Status:** resolved

Spec: [`../spec.md`](../spec.md)

- [x] Editors, Administrators, and the Superuser can create, edit, publish, unpublish, and restore Pages at `/admin/pages`.
- [x] A Page has a title, description, single-segment slug, Markdoc body, published state, and navigation placement (hidden, top level, or under About) with an order number.
- [x] New Pages start unpublished. Slugs are unique, and slugs used by the website are reserved.
- [x] The built-in Pages listed in the spec are seeded and cannot be deleted, moved, or unpublished.
- [x] `packages/content` defines the allowed tags and validation, used by both apps. `embed` accepts only allowlisted hosts.
- [x] Invalid Markdoc cannot be saved; the error message and line are shown.
- [x] Every save creates a revision with its author's email. Restoring creates a new revision.
- [x] `GET /api/v1/pages` and `GET /api/v1/pages/{slug}` return published content only, without authors. Unpublished Pages return `404`.
- [x] ADRs record the narrow exceptions to ADR-0012 and to the Portal spec's CMS and upload non-goals. **Page** is added to `CONTEXT.md`.
- [x] Integration tests cover permissions, slug rules, built-in Pages, validation, revisions, and unpublished content.

## Comments

Pages are `pages` and `page_revisions` (migration `0022_add-pages`, which also has a trigger protecting built-in Pages; `0023_add-built-in-pages` creates the ten built-ins, each with a first revision by `system`). The test reset runs `0023` too. `packages/content` (`@usstm/content`, `@markdoc/markdoc` 0.7.0) has the tags, validation, `renderContent`, and reserved addresses. ADR-0021 records the decision, and the API is in `docs/api/pages.md`.

Only the Portal uses the package so far; the website arrives in ticket 09. It must render with `renderContent`, not `markdocConfig` alone: unknown syntax, variables, annotations, and code blocks are handled outside the Markdoc config. Custom tags render as `Button`, `Image`, `File`, `Callout`, `Embed`, `Events`, `Clubs`, `Board`, and `ContactForm`; Markdown's own images render as `img`.

Choices worth knowing for tickets 09, 11, and 16:

- Restoring brings back title, description, body, and navigation. The address and published state stay.
- Markdown images need alt text, like the `image` tag. Ticket 11's "marked decorative" option is not built.
- In `pnpm dev`, a missing Page is an HTML `404` rather than the JSON one, because Vite replaces Nitro's `404`. The built server answers with JSON.
- Editors can now use the `page-file` upload purpose. The editor has no upload control yet (ticket 11).
