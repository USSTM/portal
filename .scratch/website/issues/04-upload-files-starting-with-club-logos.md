# 04 — Upload files, starting with Club logos

**What to build:** File uploads to S3, proven end to end with Club logos.

**Blocked by:** 02 — Give Clubs public profiles; 03 — Provision file storage

**Status:** resolved

Spec: [`../spec.md`](../spec.md)

- [x] PNG, JPEG, and WebP images are resized, converted to WebP, and stripped of metadata. SVG is rejected.
- [x] PDFs up to 30 MB are accepted. File type is checked from content, not just the name.
- [x] Uploads require a signed-in identity with permission for the thing being uploaded to.
- [x] Members with Club Access can add, replace, or remove their Club's logo, and the Clubs API returns its URL.
- [x] Local development and tests work without AWS credentials.
- [x] Tests cover rejected types, oversized files, disguised files, metadata removal, and permissions.

## Comments

- `POST /api/uploads` takes a purpose (`club-logo` or `page-file`), a `clubId` for logos, and one file. `page-file` is for Administrators and the Superuser until the Editor grant exists, and has no UI yet.
- Members with Club Access manage logos on `/clubs`; Administrators and the Superuser use "Edit public profile" on `/admin/clubs`, and those changes are audited. `GET /api/v1/clubs` returns `logoUrl`. Migration `0019_add-club-logo` adds the storage key.
- Without `FILES_S3_BUCKET` and `FILES_S3_REGION`, development uses `apps/portal/.local-files` and production answers 503.
- Nitro does not trace sharp's native binaries, so `apps/portal/scripts/copy-sharp-binaries.mjs` copies them after each build. Checked in a `linux/arm64` image with S3 pointed at a local fake.
- Not checked against real S3 or the EC2 instance role. Uploads in production still need the two settings, and the proxy limit and image policy from ticket 03.
