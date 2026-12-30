ALTER TABLE "clubs" ADD COLUMN "logo_key" text;--> statement-breakpoint
ALTER TABLE "clubs" ADD CONSTRAINT "clubs_logo_key_format" CHECK ("clubs"."logo_key" LIKE 'logos/%.webp');