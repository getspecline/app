CREATE TABLE "verification_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entry_id" uuid NOT NULL,
	"block_id" uuid NOT NULL,
	"verifier_id" uuid NOT NULL,
	"verified_at" timestamp with time zone NOT NULL,
	"verified_revision" integer NOT NULL,
	"verified_hash" text NOT NULL,
	"changed_revision" integer NOT NULL,
	"proposal_id" uuid NOT NULL,
	"task_id" uuid NOT NULL,
	"status" text NOT NULL,
	"reviewer_id" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "verification_history_status" CHECK ("verification_history"."status" in ('archived', 'changed', 'possible_regression', 'confirmed')),
	CONSTRAINT "verification_history_order" CHECK ("verification_history"."verified_revision" < "verification_history"."changed_revision")
);
--> statement-breakpoint
ALTER TABLE "verification_history" ADD CONSTRAINT "verification_history_verifier_id_members_id_fk" FOREIGN KEY ("verifier_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_history" ADD CONSTRAINT "verification_history_proposal_id_discovery_proposals_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."discovery_proposals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_history" ADD CONSTRAINT "verification_history_task_id_discovery_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."discovery_tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_history" ADD CONSTRAINT "verification_history_reviewer_id_members_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_history" ADD CONSTRAINT "verification_history_entry_id_verified_revision_snapshots_entry_id_revision_fk" FOREIGN KEY ("entry_id","verified_revision") REFERENCES "public"."snapshots"("entry_id","revision") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_history" ADD CONSTRAINT "verification_history_entry_id_changed_revision_snapshots_entry_id_revision_fk" FOREIGN KEY ("entry_id","changed_revision") REFERENCES "public"."snapshots"("entry_id","revision") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "verification_history_change" ON "verification_history" USING btree ("entry_id","block_id","changed_revision");