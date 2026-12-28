CREATE TABLE "discovery_changes" (
	"run_id" uuid NOT NULL,
	"batch_no" integer NOT NULL,
	"items" jsonb NOT NULL,
	CONSTRAINT "discovery_changes_run_id_batch_no_pk" PRIMARY KEY("run_id","batch_no")
);
--> statement-breakpoint
CREATE TABLE "discovery_repositories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"identity" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "discovery_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"repository_id" uuid NOT NULL,
	"author_id" uuid NOT NULL,
	"request_id" text NOT NULL,
	"request_hash" text NOT NULL,
	"config" jsonb NOT NULL,
	"baseline" jsonb NOT NULL,
	"status" text DEFAULT 'collecting' NOT NULL,
	"paused_from" text,
	"receipts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"manifest" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "discovery_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"task_key" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"finding" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "discovery_changes" ADD CONSTRAINT "discovery_changes_run_id_discovery_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."discovery_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discovery_repositories" ADD CONSTRAINT "discovery_repositories_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discovery_runs" ADD CONSTRAINT "discovery_runs_repository_id_discovery_repositories_id_fk" FOREIGN KEY ("repository_id") REFERENCES "public"."discovery_repositories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discovery_runs" ADD CONSTRAINT "discovery_runs_author_id_members_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discovery_tasks" ADD CONSTRAINT "discovery_tasks_run_id_discovery_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."discovery_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "discovery_repo_identity" ON "discovery_repositories" USING btree ("workspace_id","identity");--> statement-breakpoint
CREATE UNIQUE INDEX "discovery_start_key" ON "discovery_runs" USING btree ("author_id","request_id");--> statement-breakpoint
CREATE INDEX "discovery_by_repo" ON "discovery_runs" USING btree ("repository_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "discovery_task_key" ON "discovery_tasks" USING btree ("run_id","task_key");--> statement-breakpoint
CREATE INDEX "discovery_task_state" ON "discovery_tasks" USING btree ("run_id","status");--> statement-breakpoint
-- Preserve historical rows for runs pinned to an earlier revision.
CREATE VIEW knowledge_sources AS
SELECT e.workspace_id, s.entry_id, s.revision, b->>'id' AS block_id,
       src->>'repository' AS repository, src->>'path' AS path, src->>'commit' AS sha
FROM snapshots s JOIN entries e ON e.id = s.entry_id
CROSS JOIN LATERAL jsonb_array_elements(s.content->'blocks') b
CROSS JOIN LATERAL jsonb_array_elements(b->'sources') src
WHERE e.kind = 'knowledge';
