CREATE TABLE "discovery_proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"document_key" text NOT NULL,
	"entry_id" uuid,
	"base_revision" integer,
	"proposed" jsonb NOT NULL,
	"discarded" boolean DEFAULT false NOT NULL,
	CONSTRAINT "proposal_base" CHECK (("discovery_proposals"."entry_id" is null) = ("discovery_proposals"."base_revision" is null))
);
--> statement-breakpoint
ALTER TABLE "discovery_proposals" ADD CONSTRAINT "discovery_proposals_run_id_discovery_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."discovery_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discovery_proposals" ADD CONSTRAINT "discovery_proposals_entry_id_base_revision_snapshots_entry_id_revision_fk" FOREIGN KEY ("entry_id","base_revision") REFERENCES "public"."snapshots"("entry_id","revision") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "active_discovery_proposal" ON "discovery_proposals" USING btree ("run_id","document_key") WHERE not "discovery_proposals"."discarded";