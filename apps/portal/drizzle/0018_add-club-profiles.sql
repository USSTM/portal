CREATE TYPE "public"."club_type" AS ENUM('student_group', 'course_union');--> statement-breakpoint
ALTER TABLE "clubs" ADD COLUMN "type" "club_type";--> statement-breakpoint
ALTER TABLE "clubs" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "clubs" ADD COLUMN "instagram_url" text;--> statement-breakpoint
ALTER TABLE "clubs" ADD COLUMN "link_url" text;--> statement-breakpoint
ALTER TABLE "clubs" ADD COLUMN "public_email" text;--> statement-breakpoint
ALTER TABLE "clubs" ADD CONSTRAINT "clubs_description_length" CHECK (length("clubs"."description") <= 300);--> statement-breakpoint
ALTER TABLE "clubs" ADD CONSTRAINT "clubs_description_trimmed" CHECK ("clubs"."description" = btrim("clubs"."description") AND "clubs"."description" <> '');--> statement-breakpoint
ALTER TABLE "clubs" ADD CONSTRAINT "clubs_instagram_url_instagram" CHECK ("clubs"."instagram_url" ~ '^https://(www\.)?instagram\.com/');--> statement-breakpoint
ALTER TABLE "clubs" ADD CONSTRAINT "clubs_instagram_url_length" CHECK (length("clubs"."instagram_url") <= 2048);--> statement-breakpoint
ALTER TABLE "clubs" ADD CONSTRAINT "clubs_link_url_https" CHECK ("clubs"."link_url" ~ '^https://');--> statement-breakpoint
ALTER TABLE "clubs" ADD CONSTRAINT "clubs_link_url_length" CHECK (length("clubs"."link_url") <= 2048);--> statement-breakpoint
ALTER TABLE "clubs" ADD CONSTRAINT "clubs_public_email_normalized" CHECK ("clubs"."public_email" = lower(btrim("clubs"."public_email")) AND "clubs"."public_email" <> '');--> statement-breakpoint
ALTER TABLE "clubs" ADD CONSTRAINT "clubs_public_email_length" CHECK (length("clubs"."public_email") <= 254);