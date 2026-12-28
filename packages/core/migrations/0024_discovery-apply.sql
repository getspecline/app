CREATE TABLE "discovery_checks" (
	"task_id" uuid PRIMARY KEY NOT NULL,
	"repository_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"block_id" uuid NOT NULL,
	"block_hash" text NOT NULL,
	"sha" text NOT NULL,
	"old_path" text,
	"path" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "discovery_proposals" ADD COLUMN "applied_revision" integer;--> statement-breakpoint
ALTER TABLE "discovery_proposals" ADD COLUMN "applied_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "discovery_repositories" ADD COLUMN "integration_branch" text;--> statement-breakpoint
ALTER TABLE "discovery_repositories" ADD COLUMN "generation" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "discovery_repositories" ADD COLUMN "checkpoint" text;--> statement-breakpoint
ALTER TABLE "discovery_checks" ADD CONSTRAINT "discovery_checks_task_id_discovery_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."discovery_tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discovery_checks" ADD CONSTRAINT "discovery_checks_repository_id_discovery_repositories_id_fk" FOREIGN KEY ("repository_id") REFERENCES "public"."discovery_repositories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discovery_checks" ADD CONSTRAINT "discovery_checks_entry_id_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "discovery_check_block" ON "discovery_checks" USING btree ("repository_id","entry_id","block_id");