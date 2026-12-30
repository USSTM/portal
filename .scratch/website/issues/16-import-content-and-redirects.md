# 16 — Import content and redirects

**What to build:** A repeatable import of the content worth keeping, plus redirects from old addresses. Internal Drive links stay out of this public repository.

**Blocked by:** 02 — Give Clubs public profiles; 04 — Upload files, starting with Club logos; 07 — Write and publish Pages; 11 — Preview Pages and insert files

**Status:** ready-for-agent

Spec: [`../spec.md`](../spec.md)

- [ ] Built-in Pages are filled from the current site according to the page audit in the spec; dated 2025 content is left out.
- [ ] Club types, logos, and Instagram links are imported. Portal names win, and unmatched Clubs are listed for a person to resolve.
- [ ] The import can be rerun without duplicating content or overwriting later edits.
- [ ] Budget summaries for 2024/25 to 2026/27 and the latest financial policies are exported to PDF, and a person reviews them before upload.
- [ ] The financial policies are checked for both changes in the November 2026 motion.
- [ ] Every old page address redirects to its replacement, and existing `/assets/...` PDF links still work.
- [ ] Tests cover the redirects and rerunning the import.

## Comments

Home: add the questions as `## Questions` with `{% question title="..." %}` tags (text before the first question sits under the heading), then `## Land acknowledgement`. Events: put orientation under a `##` heading after `{% events /%}`. Documents are ruled when each list item starts with a `file` tag. Home's numbers and four values are in `apps/website/src/components/Home.astro`, so Editors cannot change them.
