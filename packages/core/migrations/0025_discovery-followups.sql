CREATE TABLE "discovery_followups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_task_id" uuid NOT NULL,
	"target_repo" text NOT NULL,
	"closing_task_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	CONSTRAINT "discovery_followup_status" CHECK (("discovery_followups"."closing_task_id" is null) = ("discovery_followups"."closed_at" is null))
);
--> statement-breakpoint
ALTER TABLE "discovery_followups" ADD CONSTRAINT "discovery_followups_source_task_id_discovery_tasks_id_fk" FOREIGN KEY ("source_task_id") REFERENCES "public"."discovery_tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discovery_followups" ADD CONSTRAINT "discovery_followups_closing_task_id_discovery_tasks_id_fk" FOREIGN KEY ("closing_task_id") REFERENCES "public"."discovery_tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "discovery_followup_source" ON "discovery_followups" USING btree ("source_task_id","target_repo");--> statement-breakpoint
CREATE INDEX "discovery_followup_pending" ON "discovery_followups" USING btree ("target_repo","created_at") WHERE "discovery_followups"."closing_task_id" is null;