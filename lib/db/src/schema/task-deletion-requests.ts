import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
import { monthlyTasksTable } from "./monthly-tasks";
import { usersTable } from "./users";

// Supervisor-initiated requests to delete a monthly task, pending HR approval.
// Supervisors cannot delete tasks directly; they raise a request with a reason,
// and an HR admin approves (the task is deleted) or rejects (task untouched).
// The row is an accountability record, so it deliberately outlives the task it
// targets: `taskId` is set null on task deletion (like audit_log) and the task
// details are denormalised here so the history stays readable after approval.
export const taskDeletionRequestsTable = sqliteTable("task_deletion_requests", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  // The task targeted for deletion. Set null (not cascade) on task deletion so
  // an approved request keeps its history once the task is gone.
  taskId: text("task_id").references(() => monthlyTasksTable.id, { onDelete: "set null" }),
  // Denormalised task/employee snapshot, captured at request time so the record
  // remains meaningful even after the task is deleted on approval.
  employeeId: text("employee_id"),
  employeeName: text("employee_name"),
  taskName: text("task_name").notNull(),
  monthNumber: integer("month_number").notNull(),
  // The supervisor's stated reason for requesting deletion (required).
  reason: text("reason").notNull(),
  // Lifecycle: starts "pending", moves to "approved" or "rejected" by HR.
  status: text("status", { enum: ["pending", "approved", "rejected"] }).default("pending").notNull(),
  // Who raised the request. Nullable so history survives user deletion.
  requestedBy: text("requested_by").references(() => usersTable.id, { onDelete: "set null" }),
  requestedByName: text("requested_by_name"),
  requestedAt: integer("requested_at", { mode: "timestamp" }).$defaultFn(() => new Date()).notNull(),
  // Who reviewed it (HR), when, and an optional note (e.g. reason for rejection).
  // Null while the request is still pending.
  reviewedBy: text("reviewed_by").references(() => usersTable.id, { onDelete: "set null" }),
  reviewedByName: text("reviewed_by_name"),
  reviewedAt: integer("reviewed_at", { mode: "timestamp" }),
  reviewNote: text("review_note"),
});

export type TaskDeletionRequest = typeof taskDeletionRequestsTable.$inferSelect;
export type InsertTaskDeletionRequest = typeof taskDeletionRequestsTable.$inferInsert;
