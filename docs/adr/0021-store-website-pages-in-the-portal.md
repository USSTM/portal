# Store website Pages in the Portal as Markdoc

The website's content changes often and is written by Members who should not need a deploy or a GitHub account. The Portal already has sign-in, grants, and the only database ([ADR-0009](0009-use-one-application-owned-postgresql-database.md)), so it stores Pages and serves published ones through a public API. Each Page is a Markdoc document with a title, description, address, published state, and place in the navigation.

Markdoc rather than MDX: evaluating MDX executes JavaScript, so storing it in a database would let an Editor run code on the server. Markdoc is data. It allows only the tags we define, raw HTML stays text, links and embeds are checked against allowlists, and a body that fails validation cannot be saved. A new tag needs a deploy, which is intended.

This is a narrow exception to [ADR-0012](0012-use-a-minimal-pnpm-monorepo.md), which excludes shared domain packages. `packages/content` holds the Markdoc tags, validation, and Page addresses (which are reserved, and where each Page is served), and nothing else: no React, Astro, DOM, or database code. The Portal validates with it and the website renders with it, so the two cannot disagree about what a valid Page is.

The website is a separate app that reads Pages only through the public API. Some Pages are built in: the Portal's migrations seed them, and they cannot be deleted, moved, or unpublished. Home is one of them, with the slug `home`; it is served at `/` and can never be placed in the navigation.

Every save writes a revision with its author's email, and restoring writes a new one. Page edits are not written to `audit_entries` ([ADR-0010](0010-audit-only-privileged-administrative-mutations.md)): revisions already record who changed what, and keep the whole previous version. Deleting an unpublished Page deletes its revisions too, so unlike Audit Entries they are not a permanent record.

The [unified Portal spec](../../.scratch/unified-portal/spec.md) lists a general CMS and file uploads as non-goals. This adds a deliberately limited version of each: one content type with a fixed set of tags, and images and PDFs for those Pages and public profiles. There are still no drag-and-drop blocks, configurable content types, menu builder, scheduled publishing, approval workflows, or rich text editor.
