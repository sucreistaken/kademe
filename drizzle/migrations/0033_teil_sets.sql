CREATE TYPE "public"."teil_set_source" AS ENUM('OFFICIAL', 'PUBLISHER', 'SCHOOL', 'AI');--> statement-breakpoint
CREATE TABLE "teil_sets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"key" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"level" "cefr_level" NOT NULL,
	"part" text NOT NULL,
	"format" text NOT NULL,
	"source" "teil_set_source" NOT NULL,
	"provider" text,
	"source_ref" jsonb,
	"license_note" text DEFAULT '' NOT NULL,
	"title" text NOT NULL,
	"instruction" text DEFAULT '' NOT NULL,
	"status" "item_status" DEFAULT 'DRAFT' NOT NULL,
	"content_hash" text NOT NULL,
	"blind" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "teil_sets_org_key_version" UNIQUE("org_id","key","version")
);
--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "teil_set_id" uuid;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "teil_order" integer;--> statement-breakpoint
ALTER TABLE "stimuli" ADD COLUMN "teil_set_id" uuid;--> statement-breakpoint
ALTER TABLE "stimuli" ADD COLUMN "teil_order" integer;--> statement-breakpoint
ALTER TABLE "stimuli" ADD COLUMN "images" jsonb;--> statement-breakpoint
ALTER TABLE "teil_sets" ADD CONSTRAINT "teil_sets_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "teil_sets_org_level_part_idx" ON "teil_sets" USING btree ("org_id","level","part","status");--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_teil_set_id_teil_sets_id_fk" FOREIGN KEY ("teil_set_id") REFERENCES "public"."teil_sets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stimuli" ADD CONSTRAINT "stimuli_teil_set_id_teil_sets_id_fk" FOREIGN KEY ("teil_set_id") REFERENCES "public"."teil_sets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "items_teil_set_idx" ON "items" USING btree ("teil_set_id","teil_order");