import { sqliteTable, text, integer, blob } from "drizzle-orm/sqlite-core";
import { monthlyTasksTable } from "./monthly-tasks";
import { usersTable } from "./users";

// Files uploaded against a monthly task (deliverables / evidence: documents,
// images, certificates, reports). The bytes live in the row as a BLOB so the
// whole system stays a single-file SQLite DB (easy backup, atomic). Access is
// authorized per-task at the API layer (uploader employee, their supervisor,
// the task's trainer, and HR).
export const taskAttachmentsTable = sqliteTable("task_attachments", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  // The task this file belongs to. Cascade-deletes with the task (and thus with
  // the employee, since tasks cascade from employees).
  taskId: text("task_id").references(() => monthlyTasksTable.id, { onDelete: "cascade" }).notNull(),
  // Sanitised original file name (for display + download).
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  // The raw file bytes.
  content: blob("content", { mode: "buffer" }).$type<Buffer>().notNull(),
  // The user who uploaded the file. Nullable so the row survives user deletion.
  uploadedBy: text("uploaded_by").references(() => usersTable.id, { onDelete: "set null" }),
  // Denormalised uploader name, captured at write time so the list stays
  // readable even if the user is later renamed or removed.
  uploadedByName: text("uploaded_by_name"),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()).notNull(),
});

export type TaskAttachment = typeof taskAttachmentsTable.$inferSelect;
export type InsertTaskAttachment = typeof taskAttachmentsTable.$inferInsert;
