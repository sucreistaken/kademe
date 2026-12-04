CREATE TYPE "public"."teil_set_verdict" AS ENUM('FINE', 'RETIRED');--> statement-breakpoint
ALTER TABLE "teil_sets" ADD COLUMN "reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "teil_sets" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "teil_sets" ADD COLUMN "review_verdict" "teil_set_verdict";--> statement-breakpoint
ALTER TABLE "teil_sets" ADD COLUMN "review_note" text;--> statement-breakpoint
ALTER TABLE "teil_sets" ADD CONSTRAINT "teil_sets_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "teil_sets_review_idx" ON "teil_sets" USING btree ("org_id","source","review_verdict");