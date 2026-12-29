-- The Pages the website always has, each with its first revision. Also run by
-- the test reset script, so it must stay a single, repeatable statement.
-- Their content is imported separately.
WITH "inserted" AS (
	INSERT INTO "pages" ("slug", "title", "description", "body", "published", "navigation", "navigation_order", "built_in", "created_at", "updated_at")
	SELECT "slug", "title", "description", "body", true, "navigation"::"page_navigation", "navigation_order", true,
		date_trunc('milliseconds', now()), date_trunc('milliseconds', now())
	FROM (VALUES
		('events', 'Events', 'Upcoming and past science student events.', '{% events /%}', 'top_level', 10),
		('clubs', 'Clubs', 'Science student groups and course unions.', '{% clubs /%}', 'top_level', 20),
		('funding', 'Funding', 'Budgets, policies, and conference funding.', '', 'top_level', 30),
		('academics', 'Academics', 'Academic support for science students.', '', 'top_level', 40),
		('lounge', 'Science Lounge', 'Hours, rules, and booking for the science lounge.', '', 'top_level', 50),
		('resources', 'Resources', 'Useful resources for science students.', '', 'top_level', 60),
		('contact', 'Contact', 'Send USSTM a message.', '{% contact-form /%}', 'top_level', 70),
		('team', 'Team', 'The people who run USSTM.', '{% board /%}', 'about', 10),
		('governance', 'Governance', 'Documents, meetings, minutes, and membership.', '', 'about', 20),
		('elections', 'Elections', 'The election process, rules, and results.', '', 'about', 30)
	) AS "built_in_pages" ("slug", "title", "description", "body", "navigation", "navigation_order")
	ON CONFLICT ("slug") DO NOTHING
	RETURNING *
)
INSERT INTO "page_revisions" ("page_id", "title", "description", "body", "slug", "published", "navigation", "navigation_order", "author_email", "created_at")
SELECT "id", "title", "description", "body", "slug", "published", "navigation", "navigation_order", 'system', "updated_at"
FROM "inserted";
