# 06 — Add the Editor grant

**What to build:** A fourth grant, for people who maintain website content without being Administrators.

**Blocked by:** None

**Status:** resolved

Spec: [`../spec.md`](../spec.md)

- [x] Administrators and the Superuser can grant and revoke Editor from the Members interface; changes are audited.
- [x] Only the Superuser can change it on an Administrator, matching existing rules.
- [x] Editor counts as a current grant for sign-in and for the last-grant deactivation rule. Deactivation removes it.
- [x] An Editor with no other grant can sign in, and gains no access to Club, Event, Member, or Board Member management.
- [x] An ADR revises ADR-0002, and **Editor** is added to `CONTEXT.md`.
- [x] Integration tests cover sign-in, last-grant behaviour, deactivation, and denied access.

## Comments

Editor is an `editors` table (migration `0021_add-editors`), granted and revoked from the Members interface by Administrators and the Superuser (only the Superuser for an Administrator), audited as `editor.granted` and `editor.revoked`. A new Member can be provisioned with Editor alone, and granting it reactivates a deactivated Member (only the Superuser for a former Administrator). ADR-0020 revises ADR-0002.

The last-grant rule now lives in `features/admin/grants.ts` and counts all four grants. Archiving a Club now also deactivates Members it leaves with no grant; before, they stayed active without one.

The Members interface controls have not been clicked through in a browser.
