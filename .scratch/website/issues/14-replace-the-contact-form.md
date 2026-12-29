# 14 — Replace the contact form

**What to build:** The contact form, handled by the website instead of the Cloudflare Worker.

**Blocked by:** 08 — Choose the website design; 09 — Serve Pages from the website

**Status:** ready-for-agent

Spec: [`../spec.md`](../spec.md)

- [ ] The current fields, topics, and topic-to-recipient routing are preserved. Recipients come from server configuration.
- [ ] Messages are sent through Postmark with the visitor as reply-to.
- [ ] Input is validated on the server, and visitor text is escaped in HTML email.
- [ ] A rate limit and a hidden spam-trap field are in place.
- [ ] Visitors see clear success and failure messages, and keep their text after a failure.
- [ ] Tests cover routing, escaping, validation, spam handling, and Postmark failure without sending real email.
