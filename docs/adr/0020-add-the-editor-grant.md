# Add the Editor grant

This revises [ADR-0002](0002-use-three-fixed-authorization-grants.md), which fixed authorization at three grants. People who maintain website content should not need Administrator authority, so Editor is a fourth fixed grant, stored as row presence in an `editors` table like the others. There is still no generic roles or grants engine.

Administrators and the Superuser grant and revoke Editor, and only the Superuser may do so for an Administrator. Administrators have every Editor ability without the grant, but may also hold it, so that it survives if they stop being an Administrator.

Editor is a current grant: on its own it makes a Member active. Removing any grant, including by archiving a Club, deactivates a Member only when no grant of any kind remains. Deactivating a Member removes the Editor grant, and reactivation does not restore it.
