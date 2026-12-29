# 11 — Preview Pages and insert files

**What to build:** The remaining editing tools: an accurate preview, and files inside Pages.

**Blocked by:** 04 — Upload files, starting with Club logos; 09 — Serve Pages from the website

**Status:** ready-for-agent

Spec: [`../spec.md`](../spec.md)

- [ ] Editors can preview unsaved changes, rendered by the website exactly as they will appear.
- [ ] The preview endpoint is not reachable from the public internet, and previews cannot run scripts in the Portal.
- [ ] Editors can upload images and PDFs and insert the matching tag. Images require alt text, or must be marked decorative.
- [ ] If the website is unavailable, preview shows an error but saving still works.
- [ ] Tests cover preview rendering, isolation, invalid content, and upload permissions.
