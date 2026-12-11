import { index, integer, jsonb, pgTable, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { WritingChunk } from "@/lib/writing-process/log";
import { attempts, itemResponses } from "./assessment";
import { organizations } from "./org";

/**
 * The writing process of one writing answer: every edit and, with the camera
 * on, the head direction while it was written (src/lib/writing-process/log.ts).
 * Teacher-only, never shown to the student. One row per answer; the browser's
 * ~10 second chunks are appended to `chunks`.
 *
 * Retention follows the proctoring evidence: `purge_after` is the first write
 * plus the organisation's evidence retention, and the purge-retention cron
 * removes the row behind the same two switches (src/server/writing-process.ts).
 * The row also goes with its attempt (cascade).
 */
export const writingProcess = pgTable(
  "writing_process",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    attemptId: uuid("attempt_id")
      .notNull()
      .references(() => attempts.id, { onDelete: "cascade" }),
    itemResponseId: uuid("item_response_id")
      .notNull()
      .references(() => itemResponses.id, { onDelete: "cascade" }),
    /** Format version of the chunks, for a later change of the log format. */
    version: integer("version").notNull().default(1),
    chunks: jsonb("chunks").$type<WritingChunk[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    purgeAfter: timestamp("purge_after", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("writing_process_response").on(t.itemResponseId),
    index("writing_process_attempt_idx").on(t.attemptId),
    index("writing_process_purge_idx").on(t.purgeAfter),
  ],
);
