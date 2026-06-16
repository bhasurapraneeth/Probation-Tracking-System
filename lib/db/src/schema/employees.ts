import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const employeesTable = sqliteTable("employees", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  empNumber: text("emp_number").unique().notNull(),
  empName: text("emp_name").notNull(),
  position: text("position").notNull(),
  department: text("department").notNull(),
  personalGrade: text("personal_grade", { enum: ["JUNIOR MANAGEMENT", "EXECUTIVE", "FM AND STATION", "SENIOR EXECUTIVE"] }),
  supervisorId: text("supervisor_id").references(() => usersTable.id),
  // Optional explicit link to the user account this employee logs in as. Used to
  // authorize an employee's access to their own records/tasks (preferred over the
  // legacy name-matching). Nullable so unlinked records keep working.
  userId: text("user_id").references(() => usersTable.id, { onDelete: "set null" }),
  probationStartDate: text("probation_start_date").notNull(),
  status: text("status", { enum: ["active", "confirmed", "extended", "terminated"] }).default("active").notNull(),
  preConfirmationMeetingHeld: integer("pre_confirmation_meeting_held", { mode: "boolean" }).default(false).notNull(),
  confirmationMeetingHeld: integer("confirmation_meeting_held", { mode: "boolean" }).default(false).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }).$defaultFn(() => new Date()).notNull(),
});

export const insertEmployeeSchema = createInsertSchema(employeesTable).omit({ id: true, createdAt: true });
export type InsertEmployee = z.infer<typeof insertEmployeeSchema>;
export type Employee = typeof employeesTable.$inferSelect;
