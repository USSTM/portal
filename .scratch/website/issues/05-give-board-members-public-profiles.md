# 05 — Give Board Members public profiles

**What to build:** The public details the Team page needs, exposed through a board API.

**Blocked by:** 04 — Upload files, starting with Club logos

**Status:** resolved

Spec: [`../spec.md`](../spec.md)

- [x] Board Members gain a photo, group (Executive, Director, or Staff), display order, optional public email, and "show on website", which defaults to on.
- [x] Administrators and the Superuser manage these fields; changes are audited.
- [x] Board Members can upload or remove their own photo, but not change the other fields.
- [x] `GET /api/v1/board` returns only visible Board Members of active Members, in display order.
- [x] The API never returns sign-in emails or Member IDs. It is documented in `docs/api/`.
- [x] Integration tests cover visibility, revoked authority, deactivation, ordering, and private fields.

## Comments

- Administrators and the Superuser use "Edit public profile" on `/admin/board-members`, and those changes are audited. Only the Superuser sees and changes Administrators' records there.
- Board Members manage their own photo on `/account`, unaudited. `POST /api/uploads` takes a `board-photo` purpose; a `memberId` selects the Administrator path. Photos fit inside 800×800 under `photos/`.
- Replacing or removing a photo, revoking Board Member authority, and deactivating a Member delete the old object after the change commits. Granting authority again starts with an empty profile.
- `GET /api/v1/board` is documented in `docs/api/board.md`. Migration `0020_add-board-profiles` adds the columns; `group` is stored as `board_group`.
- Image processing now handles one image at a time per process.
- Not checked against real S3, and the pages were not clicked through in a browser; the built server rendered `/account` and `/admin/board-members`.
