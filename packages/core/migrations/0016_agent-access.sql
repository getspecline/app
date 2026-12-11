CREATE TABLE "agent_access" (
	"user_id" text NOT NULL,
	"client_id" text NOT NULL,
	"all_workspaces" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_access_user_id_client_id_pk" PRIMARY KEY("user_id","client_id")
);
--> statement-breakpoint
ALTER TABLE "agent_workspaces" DROP CONSTRAINT "agent_workspaces_user_id_client_id_pk";--> statement-breakpoint
ALTER TABLE "agent_workspaces" ADD CONSTRAINT "agent_workspaces_user_id_client_id_member_id_pk" PRIMARY KEY("user_id","client_id","member_id");--> statement-breakpoint
ALTER TABLE "agent_access" ADD CONSTRAINT "agent_access_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_access" ADD CONSTRAINT "agent_access_client_id_oauth_client_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_client"("client_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Connections made before: each worked in the one workspace it was bound to.
INSERT INTO "agent_access" ("user_id", "client_id", "all_workspaces", "created_at") SELECT "user_id", "client_id", false, "created_at" FROM "agent_workspaces" ON CONFLICT DO NOTHING;
