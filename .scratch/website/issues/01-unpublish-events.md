# 01 — Unpublish Events

**What to build:** A published state for Events, so Clubs can hold a date in the Portal without it appearing publicly.

**Blocked by:** None

**Status:** resolved

Spec: [`../spec.md`](../spec.md)

- [x] Events have a published state that defaults to published; existing Events migrate as published.
- [x] Anyone who can edit an Event can publish or unpublish it when creating or editing it.
- [x] Every signed-in Member and the Superuser can see unpublished Events, labelled "Unpublished", including those of other Clubs.
- [x] `GET /api/v1/events` omits unpublished Events and its response shape is unchanged.
- [x] An ADR revises ADR-0005, and the Event definition in `CONTEXT.md` and `docs/api/events.md` are updated.
- [x] Integration tests cover the default, permissions, cross-Club visibility, and omission from the public API.

## Comments

Events have a `published` column (migration `0017_add-events-published`, default true). The Events page has a "Published" checkbox when creating and editing, and labels other Events "Unpublished". The public Events API returns only published Events. ADR-0019 revises ADR-0005 (and widens ADR-0004 visibility for unpublished Events). The terms and privacy pages no longer say Events have no draft state.

Members without Club Access (Board Members) now have the Events page, read-only. Every signed-in Member sees every Club's Events in this list, published or not, and can change only their own Clubs'.
