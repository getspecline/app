CREATE TABLE "workspaces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspaces_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
-- Everything that exists so far becomes one workspace. Nothing is made on an empty database.
INSERT INTO "workspaces" ("slug", "name")
SELECT 'main', 'Specline' WHERE EXISTS (SELECT 1 FROM "members");
--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "workspace_id" uuid;
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "workspace_id" uuid;
--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "workspace_id" uuid;
--> statement-breakpoint
UPDATE "members" SET "workspace_id" = (SELECT "id" FROM "workspaces" WHERE "slug" = 'main');
--> statement-breakpoint
UPDATE "documents" SET "workspace_id" = (SELECT "id" FROM "workspaces" WHERE "slug" = 'main');
--> statement-breakpoint
UPDATE "files" SET "workspace_id" = (SELECT "id" FROM "workspaces" WHERE "slug" = 'main');
--> statement-breakpoint
ALTER TABLE "members" ALTER COLUMN "workspace_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "documents" ALTER COLUMN "workspace_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "files" ALTER COLUMN "workspace_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "documents" DROP CONSTRAINT "documents_slug_unique";--> statement-breakpoint
ALTER TABLE "members" DROP CONSTRAINT "members_email_unique";--> statement-breakpoint
ALTER TABLE "members" DROP CONSTRAINT "members_user_id_unique";--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "members" ADD CONSTRAINT "members_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "documents_workspace_slug_idx" ON "documents" USING btree ("workspace_id","slug");--> statement-breakpoint
CREATE UNIQUE INDEX "members_workspace_email_idx" ON "members" USING btree ("workspace_id","email");--> statement-breakpoint
CREATE UNIQUE INDEX "members_workspace_user_idx" ON "members" USING btree ("workspace_id","user_id");--> statement-breakpoint
CREATE INDEX "members_user_idx" ON "members" USING btree ("user_id");--> statement-breakpoint
CREATE TABLE "agent_workspaces" (
	"user_id" text NOT NULL,
	"client_id" text NOT NULL,
	"member_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_workspaces_user_id_client_id_pk" PRIMARY KEY("user_id","client_id")
);
--> statement-breakpoint
ALTER TABLE "agent_workspaces" ADD CONSTRAINT "agent_workspaces_client_id_oauth_client_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_client"("client_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_workspaces" ADD CONSTRAINT "agent_workspaces_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Agents connected before workspaces existed keep working, in the one workspace there was.
INSERT INTO "agent_workspaces" ("user_id", "client_id", "member_id")
SELECT c."user_id", c."client_id", m."id"
FROM "oauth_consent" c
JOIN "members" m ON m."user_id" = c."user_id" AND m."removed_at" IS NULL
ON CONFLICT DO NOTHING;
