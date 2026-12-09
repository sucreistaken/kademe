ALTER TABLE "teil_sets" ADD COLUMN "edited_by" uuid;--> statement-breakpoint
ALTER TABLE "teil_sets" ADD COLUMN "edited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "teil_sets" ADD CONSTRAINT "teil_sets_edited_by_users_id_fk" FOREIGN KEY ("edited_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;