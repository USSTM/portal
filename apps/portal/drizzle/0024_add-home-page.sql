-- The built-in home Page, served at `/`, with its first revision. Also run by
-- the test reset script, so it must stay a single, repeatable statement.
WITH "inserted" AS (
	INSERT INTO "pages" ("slug", "title", "description", "body", "published", "navigation", "navigation_order", "built_in", "created_at", "updated_at")
	VALUES (
		'home',
		'Home',
		'Events, student groups, and funding for undergraduate science students at Toronto Metropolitan University.',
		'## What is USSTM?

We represent undergraduate students in the Faculty of Science at Toronto Metropolitan University. We''re run by students that you elect.

We put on events, provide services, support student groups, and speak up for science students. We follow a constitution, by-laws, and financial policies.',
		true, 'hidden', 0, true,
		date_trunc('milliseconds', now()), date_trunc('milliseconds', now())
	)
	ON CONFLICT ("slug") DO NOTHING
	RETURNING *
)
INSERT INTO "page_revisions" ("page_id", "title", "description", "body", "slug", "published", "navigation", "navigation_order", "author_email", "created_at")
SELECT "id", "title", "description", "body", "slug", "published", "navigation", "navigation_order", 'system', "updated_at"
FROM "inserted";
