ALTER TYPE "public"."ai_purpose" ADD VALUE 'DIALOG_BRANCH';--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN "dialog_turn" smallint;