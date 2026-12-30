# 14 — Replace the contact form

**What to build:** The contact form, handled by the website instead of the Cloudflare Worker.

**Blocked by:** 08 — Choose the website design; 09 — Serve Pages from the website

**Status:** resolved

Spec: [`../spec.md`](../spec.md)

- [x] The current fields, topics, and topic-to-recipient routing are preserved. Recipients come from server configuration.
- [x] Messages are sent through Postmark with the visitor as reply-to.
- [x] Input is validated on the server, and visitor text is escaped in HTML email.
- [x] A rate limit and a hidden spam-trap field are in place.
- [x] Visitors see clear success and failure messages, and keep their text after a failure.
- [x] Tests cover routing, escaping, validation, spam handling, and Postmark failure without sending real email.

## Comments

`contact-form` still shows the placeholder. The `.button`, `.band`, and `.prose` styles apply. A form that posts needs no client script.

Built in `apps/website` with no client script: `ContactForm.astro`, `src/lib/contact/`, `src/lib/serve-page.ts`, and `src/middleware.ts`. The form posts to the Page it is on, so there is no new route. Settings are in the README. Tested against a fake Postmark only: no real email has been sent.

For ticket 15:

- Reuse `Field.astro` and the `.form`, `.field`, `.row`, `.select`, `.choices`, and `.notice` styles. `.choices` (radio rows in a `fieldset`) is styled but not yet used.
- `src/middleware.ts` refuses every cross-site post. Astro's `checkOrigin` is off, because behind the proxy it compares with the wrong address.

For ticket 16: the old page's heading and introduction ("Get in Touch!", "If you have any questions, concerns, or requests, please feel free to reach out to us. We are here to help you!") are not in the form. Put them in the `contact` Page's body.

For launch: send one real message for each topic. The Postmark sender must be verified. The privacy policy covers the Portal, not this form.
