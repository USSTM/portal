CREATE TYPE "public"."page_navigation" AS ENUM('hidden', 'top_level', 'about');--> statement-breakpoint
CREATE TABLE "page_revisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"page_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"body" text NOT NULL,
	"slug" text NOT NULL,
	"published" boolean NOT NULL,
	"navigation" "page_navigation" NOT NULL,
	"navigation_order" integer NOT NULL,
	"author_email" text NOT NULL,
	"restored_from_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "page_revisions_author_email_normalized" CHECK (length("page_revisions"."author_email") > 0 AND "page_revisions"."author_email" = lower(btrim("page_revisions"."author_email"))),
	CONSTRAINT "page_revisions_slug_format" CHECK ("page_revisions"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length("page_revisions"."slug") <= 80),
	CONSTRAINT "page_revisions_title_format" CHECK ("page_revisions"."title" = btrim("page_revisions"."title") AND length("page_revisions"."title") BETWEEN 1 AND 120),
	CONSTRAINT "page_revisions_description_format" CHECK ("page_revisions"."description" = btrim("page_revisions"."description") AND length("page_revisions"."description") BETWEEN 1 AND 300),
	CONSTRAINT "page_revisions_body_length" CHECK (length("page_revisions"."body") <= 100000),
	CONSTRAINT "page_revisions_navigation_order_range" CHECK ("page_revisions"."navigation_order" BETWEEN 0 AND 9999)
);
--> statement-breakpoint
CREATE TABLE "pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"body" text NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"navigation" "page_navigation" DEFAULT 'hidden' NOT NULL,
	"navigation_order" integer DEFAULT 0 NOT NULL,
	"built_in" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pages_slug_unique" UNIQUE("slug"),
	CONSTRAINT "pages_slug_format" CHECK ("pages"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length("pages"."slug") <= 80),
	CONSTRAINT "pages_title_format" CHECK ("pages"."title" = btrim("pages"."title") AND length("pages"."title") BETWEEN 1 AND 120),
	CONSTRAINT "pages_description_format" CHECK ("pages"."description" = btrim("pages"."description") AND length("pages"."description") BETWEEN 1 AND 300),
	CONSTRAINT "pages_body_length" CHECK (length("pages"."body") <= 100000),
	CONSTRAINT "pages_navigation_order_range" CHECK ("pages"."navigation_order" BETWEEN 0 AND 9999)
);
--> statement-breakpoint
ALTER TABLE "page_revisions" ADD CONSTRAINT "page_revisions_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_revisions" ADD CONSTRAINT "page_revisions_restored_from_id_page_revisions_id_fk" FOREIGN KEY ("restored_from_id") REFERENCES "public"."page_revisions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "page_revisions_page_created_idx" ON "page_revisions" USING btree ("page_id","created_at");--> statement-breakpoint
-- Built-in Pages keep their address and stay published.
CREATE FUNCTION "protect_built_in_pages"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'DELETE' THEN
		RAISE EXCEPTION 'Built-in Pages cannot be deleted' USING ERRCODE = 'check_violation';
	END IF;
	IF NEW."slug" <> OLD."slug" OR NOT NEW."published" OR NOT NEW."built_in" THEN
		RAISE EXCEPTION 'Built-in Pages cannot be moved or unpublished' USING ERRCODE = 'check_violation';
	END IF;
	RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "pages_protect_built_in" BEFORE UPDATE OR DELETE ON "pages"
FOR EACH ROW WHEN (OLD."built_in") EXECUTE FUNCTION "protect_built_in_pages"();
