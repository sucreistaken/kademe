ALTER TYPE "public"."ai_purpose" ADD VALUE 'TEIL_RUBRIC';--> statement-breakpoint
ALTER TABLE "response_gradings" ADD COLUMN "teil_proposal" jsonb;--> statement-breakpoint
ALTER TABLE "response_gradings" ADD COLUMN "teil_bands" jsonb;--> statement-breakpoint
ALTER TABLE "attempts" ADD COLUMN "second_sitting_checked_at" timestamp with time zone;