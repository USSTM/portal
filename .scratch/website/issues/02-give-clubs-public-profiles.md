# 02 — Give Clubs public profiles

**What to build:** Public profile fields that Clubs maintain themselves, exposed through a public Clubs API. Logos follow in ticket 04.

**Blocked by:** None

**Status:** resolved

Spec: [`../spec.md`](../spec.md)

- [x] Clubs gain a type (student group or course union), a description of up to 300 characters, Instagram, one other link, and a public email.
- [x] Members with Club Access can edit their Club's description, links, and public email.
- [x] Only Administrators and the Superuser can change type, names, and archiving. Their changes are audited.
- [x] Links must be HTTPS. The existing `contactEmail` stays private.
- [x] `GET /api/v1/clubs` returns active Clubs except the USSTM Club, with the same CORS and cache behaviour as the Events API.
- [x] The API is documented in `docs/api/`.
- [x] Integration tests cover edit permissions, archived and protected Clubs, and that `contactEmail` is never exposed.

## Comments

Clubs have `type`, `description`, `instagram_url`, `link_url`, and `public_email` columns (migration `0018_add-club-profiles`), all null until set, with named check constraints. Members with Club Access edit their Club on the new `/clubs` page ("Club profile" in the navigation). Administrators and the Superuser use "Edit public profile" on the Clubs administration page, which also sets the type and writes a `club.updated` Audit Entry. `GET /api/v1/clubs` is documented in `docs/api/clubs.md`, and the privacy page now lists the public profile fields.

The USSTM Club has no editable profile. Administrators are sent to the administration page even if they hold other Club Access, so their changes are always audited.
