import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
import { usersTable } from "./users";

// Generic, append-only audit trail for the whole system. One row per change:
//  - "create"/"delete" → a single row summarising the record (in `newValue`
//    for creates, `oldValue` for deletes).
//  - "update"          → one row per changed field, with before/after values.
// Values are stored as text (stringified) so the log is uniform across all
// entity types and column types. The table deliberately has NO foreign key to
// the audited entity (other than the actor) so deleting an employee/task/user
// never erases its own history.
export const auditLogTable = sqliteTable("audit_log", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  // What kind of record changed: "employee" | "user" | "task" | "settings".
  entityType: text("entity_type", {
    enum: ["employee", "user", "task", "settings"],
  }).notNull(),
  // The id (or key, for settings) of the changed record. Nullable so the entry
  // survives even when the id is not meaningful.
  entityId: text("entity_id"),
  // Denormalised, human-readable label for the record (e.g. employee name,
  // user name, task name) captured at write time so the log stays readable.
  entityLabel: text("entity_label"),
  // The operation performed: "create" | "update" | "delete".
  action: text("action", { enum: ["create", "update", "delete"] }).notNull(),
  // For "update" rows, the (labelled) field that changed. Null for
  // create/delete summary rows.
  field: text("field"),
  oldValue: text("old_value"),
  newValue: text("new_value"),
  // The user who made the change. Nullable so history survives user deletion.
  changedBy: text("changed_by").references(() => usersTable.id, { onDelete: "set null" }),
  // Denormalised name of the actor, captured at write time so the entry stays
  // readable even if the user is later renamed or removed.
  changedByName: text("changed_by_name"),
  changedAt: integer("changed_at", { mode: "timestamp" }).$defaultFn(() => new Date()).notNull(),
});

export type AuditLog = typeof auditLogTable.$inferSelect;
export type InsertAuditLog = typeof auditLogTable.$inferInsert;
