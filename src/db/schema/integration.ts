import { pgTable, uuid, text, timestamp, integer, index, uniqueIndex } from "drizzle-orm/pg-core";
import { organizations } from "./org";
import { assessments } from "./assessment";

/**
 * One student another system (the CRM) asked for through the machine API
 * (`/api/integration/candidates`, docs/INTEGRATION.md). The invitation itself
 * is an ordinary exam invitation (src/server/invite.ts); this row only ties it
 * to the caller's id, so a second call with the same `externalId` and exam
 * hands back the same link, and remembers which status the caller was last
 * told about by webhook.
 *
 * `examKey` is the exam asked for: `placement`, or `level-check:B1` for a
 * verification of a claimed level. Removed with its invitation (retention).
 */
export const integrationCandidates = pgTable(
  "integration_candidates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    externalId: text("external_id").notNull(),
    examKey: text("exam_key").notNull(),
    assessmentId: uuid("assessment_id")
      .notNull()
      .references(() => assessments.id, { onDelete: "cascade" }),
    /** The status (integration status names) the last delivered webhook carried; null: none delivered. */
    notifiedStatus: text("notified_status"),
    /** Failed deliveries of the current change; reset when one succeeds. */
    webhookAttempts: integer("webhook_attempts").notNull().default(0),
    /** No delivery is tried before this instant (backoff after a failure). */
    webhookNextAt: timestamp("webhook_next_at", { withTimezone: true }),
    webhookLastError: text("webhook_last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("integration_candidates_external_exam").on(t.orgId, t.externalId, t.examKey),
    index("integration_candidates_assessment_idx").on(t.assessmentId),
  ],
);
