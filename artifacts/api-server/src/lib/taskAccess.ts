import { db, monthlyTasksTable, employeesTable, type MonthlyTask, type Employee } from "@workspace/db";
import { eq } from "drizzle-orm";
import type { AuthUser } from "../middleware/auth.js";

export type TaskWithEmployee = { task: MonthlyTask; employee: Employee };

// Load a task together with the employee it belongs to. Returns null if either
// is missing, so callers can answer 404 uniformly.
export async function loadTaskWithEmployee(taskId: string): Promise<TaskWithEmployee | null> {
  const task = await db.select().from(monthlyTasksTable).where(eq(monthlyTasksTable.id, taskId)).then(r => r[0]);
  if (!task) return null;
  const employee = await db.select().from(employeesTable).where(eq(employeesTable.id, task.employeeId)).then(r => r[0]);
  if (!employee) return null;
  return { task, employee };
}

// Who may see/upload attachments on a task: the task's own employee, that
// employee's supervisor, the trainer assigned to the task, and HR admins.
// Employee ownership prefers the explicit employees.user_id link, falling back
// to the legacy name match only for records that have not been linked yet.
export function canAccessTask(user: AuthUser, task: MonthlyTask, employee: Employee): boolean {
  switch (user.role) {
    case "hr_admin":
      return true;
    case "supervisor":
      return employee.supervisorId === user.id;
    case "trainer":
      return task.assigneeRole === "trainer" && task.assigneeUserId === user.id;
    case "employee":
      return employee.userId ? employee.userId === user.id : employee.empName === user.name;
    default:
      return false;
  }
}
