# 11 — Preview Pages and insert files

**What to build:** The remaining editing tools: an accurate preview, and files inside Pages.

**Blocked by:** 04 — Upload files, starting with Club logos; 09 — Serve Pages from the website

**Status:** resolved

Spec: [`../spec.md`](../spec.md)

- [x] Editors can preview unsaved changes, rendered by the website exactly as they will appear.
- [x] The preview endpoint is not reachable from the public internet, and previews cannot run scripts in the Portal.
- [x] Editors can upload images and PDFs and insert the matching tag. Images require alt text, or must be marked decorative.
- [x] If the website is unavailable, preview shows an error but saving still works.
- [x] Tests cover preview rendering, isolation, invalid content, and upload permissions.

## Comments

`question` is a new tag (`title` attribute, Markdown answer). Home now shows Club logos, so in `pnpm dev` an uploaded logo (`/local-files/...`) appears broken until the address problem noted in ticket 09 is fixed. Preview should render through `PageScreen.astro`, which now lays Home and other Pages out differently.

Done. The editor has **Preview** (phone and desktop widths), **Insert image**, and **Insert PDF**.

Choices worth knowing:

- The website renders previews on a second listener (`PREVIEW_PORT`, `apps/website/listeners.mjs`) that serves only `POST /preview`. A request is marked as a preview by which listener it came in on, so nothing a visitor sends can forge it. Astro's Node adapter in standalone mode cannot pass `locals` to its handler, so `AsyncLocalStorage` carries the mark. `server.mjs` now creates both listeners itself. Without the setting there is no second listener.
- The Portal shows the answer with `srcdoc` in a frame with an empty `sandbox`. The website adds a content security policy and `<base target="_blank">`, so scripts, forms, and links do nothing, including "On this page" links. Embeds show a placeholder.
- Navigation, Events, Clubs, and Board Members are what the public website currently has, up to a minute old. A new title or navigation place appears in the menu only after saving.
- `image` takes `decorative=true` in place of `alt`. Markdown images still need alt text.
- A file is uploaded, and public by its address, before the Page is saved. Page files that end up unused are not deleted.

Production previews depend on settings and a proxy change listed in ticket 10. Checked with the built Portal and website, the Portal headers from `deployment/Caddyfile`, and a fake S3, in headless Chrome only. Safari and Firefox have not been tried, nor the shared proxy or real S3.

