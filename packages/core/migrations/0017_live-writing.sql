CREATE TABLE "writing_passes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"part" text NOT NULL,
	"key" text NOT NULL,
	"number" integer NOT NULL,
	"markdown" text NOT NULL,
	"summary" jsonb NOT NULL,
	"written_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "writing_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"client_name" text,
	"frontmatter" jsonb NOT NULL,
	"outline" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"previous_outline" jsonb,
	"step" text DEFAULT 'outlining' NOT NULL,
	"section_key" text,
	"note" text DEFAULT '' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"active_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "writing_sessions_document_id_unique" UNIQUE("document_id")
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "step" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "section_key" text;--> statement-breakpoint
ALTER TABLE "writing_passes" ADD CONSTRAINT "writing_passes_session_id_writing_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."writing_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "writing_sessions" ADD CONSTRAINT "writing_sessions_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "writing_sessions" ADD CONSTRAINT "writing_sessions_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "writing_passes_session_tab_number_idx" ON "writing_passes" USING btree ("session_id","part","key","number");