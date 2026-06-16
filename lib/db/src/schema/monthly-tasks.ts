import { sqliteTable, text, integer, check } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { employeesTable } from "./employees";
import { usersTable } from "./users";

export const monthlyTasksTable = sqliteTable("monthly_tasks", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  employeeId: text("employee_id").references(() => employeesTable.id, { onDelete: "cascade" }).notNull(),
  monthNumber: integer("month_number").notNull(),
  taskName: text("task_name").notNull(),
  description: text("description"),
  evaluationTechniques: text("evaluation_techniques", { mode: "json" }).$type<string[]>(),
  trainingTechniques: text("training_techniques", { mode: "json" }).$type<string[]>(),
  dueDate: text("due_date").notNull(),
  marks: integer("marks"),
  status: text("status", { enum: ["pending", "submitted", "overdue"] }).default("pending").notNull(),
  assigneeRole: text("assignee_role", { enum: ["supervisor", "trainer"] }).default("supervisor").notNull(),
  assigneeUserId: text("assignee_user_id").references(() => usersTable.id, { onDelete: "set null" }),
  // References either a user (supervisor/trainer) or the probation employee
  // (employees.id), so it is intentionally not a strict foreign key.
  resourcePersonId: text("resource_person_id"),
  isScored: integer("is_scored", { mode: "boolean" }).default(true).notNull(),
  completed: integer("completed", { mode: "boolean" }),
  submittedAt: integer("submitted_at", { mode: "timestamp" }),
  updatedBy: text("updated_by").references(() => usersTable.id),
  // The user who actually entered the marks / completion (set only when
  // marks or completion are submitted, unlike updatedBy which tracks any edit).
  markedBy: text("marked_by").references(() => usersTable.id),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()).notNull(),
}, (table) => [
  check("month_number_range", sql`${table.monthNumber} BETWEEN 1 AND 6`),
  check("marks_range", sql`${table.marks} IS NULL OR (${table.marks} BETWEEN 0 AND 100)`),
]);

export const insertMonthlyTaskSchema = createInsertSchema(monthlyTasksTable).omit({ id: true, createdAt: true });
export type InsertMonthlyTask = z.infer<typeof insertMonthlyTaskSchema>;
export type MonthlyTask = typeof monthlyTasksTable.$inferSelect;
