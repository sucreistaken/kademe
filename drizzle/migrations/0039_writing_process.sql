CREATE TABLE "writing_process" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"attempt_id" uuid NOT NULL,
	"item_response_id" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"chunks" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"purge_after" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "writing_process" ADD CONSTRAINT "writing_process_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "writing_process" ADD CONSTRAINT "writing_process_attempt_id_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."attempts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "writing_process" ADD CONSTRAINT "writing_process_item_response_id_item_responses_id_fk" FOREIGN KEY ("item_response_id") REFERENCES "public"."item_responses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "writing_process_response" ON "writing_process" USING btree ("item_response_id");--> statement-breakpoint
CREATE INDEX "writing_process_attempt_idx" ON "writing_process" USING btree ("attempt_id");--> statement-breakpoint
CREATE INDEX "writing_process_purge_idx" ON "writing_process" USING btree ("purge_after");