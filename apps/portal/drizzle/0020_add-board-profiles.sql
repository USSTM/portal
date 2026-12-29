CREATE TYPE "public"."board_group" AS ENUM('executive', 'director', 'staff');--> statement-breakpoint
ALTER TABLE "board_members" ADD COLUMN "board_group" "board_group";--> statement-breakpoint
ALTER TABLE "board_members" ADD COLUMN "display_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "board_members" ADD COLUMN "public_email" text;--> statement-breakpoint
ALTER TABLE "board_members" ADD COLUMN "show_on_website" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "board_members" ADD COLUMN "photo_key" text;--> statement-breakpoint
ALTER TABLE "board_members" ADD CONSTRAINT "board_members_photo_key_format" CHECK ("board_members"."photo_key" LIKE 'photos/%.webp');--> statement-breakpoint
ALTER TABLE "board_members" ADD CONSTRAINT "board_members_display_order_not_negative" CHECK ("board_members"."display_order" >= 0);--> statement-breakpoint
ALTER TABLE "board_members" ADD CONSTRAINT "board_members_public_email_normalized" CHECK ("board_members"."public_email" = lower(btrim("board_members"."public_email")) AND "board_members"."public_email" <> '');--> statement-breakpoint
ALTER TABLE "board_members" ADD CONSTRAINT "board_members_public_email_length" CHECK (length("board_members"."public_email") <= 254);