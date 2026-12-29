# 17 — Launch

**What to build:** The switch from the old site to the new one. Requires DNS access.

**Blocked by:** 10 — Deploy the website to beta; 12 — Show Events and build Home; 13 — Show Clubs and the board; 14 — Replace the contact form; 15 — Carry over the academic feedback form; 16 — Import content and redirects

**Status:** ready-for-human

Spec: [`../spec.md`](../spec.md)

- [ ] Execs have reviewed the content on `beta.usstm.ca`.
- [ ] The "Hhh" test Event is deleted, and "Hold for AWS X WiCS X Blueprint Case Comp" is unpublished.
- [ ] A real contact message arrives, and the feedback form is confirmed working with the VP Academic.
- [ ] Accessibility and mobile checks pass on the main Pages.
- [ ] `usstm.ca` points at EC2 with a valid certificate. Email DNS records are unchanged.
- [ ] Search engine blocking is removed, and `beta.usstm.ca` redirects to `usstm.ca`.
- [ ] The rollback to GitHub Pages is written down before the switch.
- [ ] After a stable period, GitHub Pages, the Cloudflare Worker, and the website's Supabase project are retired. Confirm nothing else uses them first.
- [ ] Follow-ups are recorded: board photos and election results after 2024/25.
