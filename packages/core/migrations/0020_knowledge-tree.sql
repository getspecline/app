ALTER TABLE "entries" ADD COLUMN "parent_slug" text;--> statement-breakpoint
ALTER TABLE "entries" ADD COLUMN "related_slugs" text[] DEFAULT ARRAY[]::text[] NOT NULL;