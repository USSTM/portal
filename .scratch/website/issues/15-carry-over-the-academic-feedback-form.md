# 15 — Carry over the academic feedback form

**What to build:** The existing feedback form, kept as is in the new site's styling.

**Blocked by:** 08 — Choose the website design; 09 — Serve Pages from the website

**Status:** resolved

Spec: [`../spec.md`](../spec.md)

- [x] The form stays at `/academics/feedback-form`.
- [x] Its questions, wording, required fields, and submitted field names match the current site exactly.
- [x] It submits to the same Google Apps Script address.
- [x] Questions are defined in code rather than Supabase.
- [x] A test compares the submitted field names with the current form. No test submits to the live address.

## Comments

`/academics/feedback-form` needs its own route. Use `Layout.astro` with `Cap.astro` and a `.band.white` for the design.

Built in `apps/website` with no client script: `src/pages/academics/feedback-form.astro`, `FeedbackForm.astro`, `Radios.astro`, and `src/lib/feedback/`. What the contact form also needs moved to `src/lib/forms/`. The website checks the answers and posts them to the Apps Script as `multipart/form-data`, as the old page's browser did. The fixture in `tests/fixtures/feedback-form.json` was taken from the rendered live page. Tested against a fake script only: nothing has been sent to the real one.

Kept on purpose, odd as they are:

- The first rating table's names start with a space and have no title. The second table's all start "Instructor was available for communication (office hours) [".
- "Describe your feedback…" and "What is one positive aspect…" are each sent twice under one name.
- "Is there anything else you would like to mention" is sent without the question mark its label has.
- Instructor Name has `autocomplete="name"`, so a browser may offer the visitor's own name.
- There are two email questions, "Email" and "TMU Email".

Changed with the owner's approval: Full Name, Instructor Name, and Course Code and Name now accept accents, hyphens, apostrophes, and other ordinary punctuation, which the old page refused. They must start with a letter (or a number, for a course), so that the spreadsheet cannot read one as a formula.

For launch: send one real, clearly marked test submission, and check with the VP Academic that it arrived with every column filled. The script's reply has never been seen, so also check that the website logged no warning.

For ticket 16: nothing links to the form yet. The `academics` Page's body needs the link.

