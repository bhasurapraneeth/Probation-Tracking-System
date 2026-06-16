import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { employeesTable } from "./employees";
import { monthlyTasksTable } from "./monthly-tasks";

export const emailLogsTable = sqliteTable("email_logs", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  employeeId: text("employee_id").references(() => employeesTable.id),
  taskId: text("task_id").references(() => monthlyTasksTable.id),
  reminderType: text("reminder_type", { enum: ["pre_deadline_reminder", "overdue_escalation"] }).notNull(),
  sentAt: integer("sent_at", { mode: "timestamp" }).$defaultFn(() => new Date()).notNull(),
  recipients: text("recipients", { mode: "json" }),
});

export const insertEmailLogSchema = createInsertSchema(emailLogsTable).omit({ id: true, sentAt: true });
export type InsertEmailLog = z.infer<typeof insertEmailLogSchema>;
export type EmailLog = typeof emailLogsTable.$inferSelect;
