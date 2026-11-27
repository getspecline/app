CREATE TABLE "agent_names" (
	"member_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"name" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_names_member_id_client_id_pk" PRIMARY KEY("member_id","client_id")
);
--> statement-breakpoint
ALTER TABLE "agent_names" ADD CONSTRAINT "agent_names_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_names" ADD CONSTRAINT "agent_names_client_id_oauth_client_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."oauth_client"("client_id") ON DELETE cascade ON UPDATE no action;