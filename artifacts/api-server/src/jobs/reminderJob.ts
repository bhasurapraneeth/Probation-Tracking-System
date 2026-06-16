import cron from "node-cron";
import { db, monthlyTasksTable, emailLogsTable, employeesTable, usersTable } from "@workspace/db";
import { eq, ne } from "drizzle-orm";
import { logger } from "../lib/logger.js";
import {
  sendPreDeadlineReminder,
  sendOverdueEscalation,
  getDirectorEmail,
} from "../services/emailService.js";

function diffDays(dateStr: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(dateStr);
  due.setHours(0, 0, 0, 0);
  return Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function workingDaysUntil(dateStr: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(dateStr);
  due.setHours(0, 0, 0, 0);
  if (due <= today) return 0;
  let count = 0;
  const cursor = new Date(today);
  cursor.setDate(cursor.getDate() + 1);
  while (cursor <= due) {
    const day = cursor.getDay();
    if (day !== 0 && day !== 6) count++;
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
}

async function runReminderJob() {
  logger.info("Running daily reminder job");
  try {
    const tasks = await db
      .select()
      .from(monthlyTasksTable)
      .where(ne(monthlyTasksTable.status, "submitted"));

    const directorEmail = await getDirectorEmail();

    for (const task of tasks) {
      const daysUntilDue = diffDays(task.dueDate);
      const daysOverdue = -daysUntilDue;
      const wdUntilDue = workingDaysUntil(task.dueDate);

      const logs = await db
        .select({ reminderType: emailLogsTable.reminderType })
        .from(emailLogsTable)
        .where(eq(emailLogsTable.taskId, task.id));

      const sentTypes = new Set(logs.map((l) => l.reminderType));

      const employee = await db
        .select({ employee: employeesTable, supervisor: usersTable })
        .from(employeesTable)
        .leftJoin(usersTable, eq(employeesTable.supervisorId, usersTable.id))
        .where(eq(employeesTable.id, task.employeeId))
        .then((r) => r[0]);

      if (!employee) continue;

      const empUser = await db
        .select()
        .from(usersTable)
        .where(eq(usersTable.email, employee.employee.empName))
        .then((r) => r[0]);

      // Resolve task assignee email (trainer or supervisor)
      let assigneeEmail = "";
      if (task.assigneeRole === "trainer" && task.assigneeUserId) {
        const trainer = await db
          .select()
          .from(usersTable)
          .where(eq(usersTable.id, task.assigneeUserId))
          .then((r) => r[0]);
        assigneeEmail = trainer?.email || "";
      } else {
        assigneeEmail = employee.supervisor?.email || "";
      }

      const supervisorEmail = assigneeEmail;
      const employeeEmail = empUser?.email || supervisorEmail;

      if (!supervisorEmail) continue;

      const emailData = {
        taskName: task.taskName,
        employeeName: employee.employee.empName,
        monthNumber: task.monthNumber,
        dueDate: task.dueDate,
        description: task.description,
        position: employee.employee.position,
        supervisorEmail,
        employeeEmail,
        workingDaysUntilDue: wdUntilDue,
      };

      // Pre-deadline reminder: within 5 working days before due (inclusive),
      // not yet overdue, sent only once per task.
      if (
        daysUntilDue >= 0 &&
        wdUntilDue <= 5 &&
        !sentTypes.has("pre_deadline_reminder")
      ) {
        await sendPreDeadlineReminder(emailData);
        await db.insert(emailLogsTable).values({
          employeeId: task.employeeId,
          taskId: task.id,
          reminderType: "pre_deadline_reminder",
          recipients: [supervisorEmail, employeeEmail],
        });
        logger.info({ taskId: task.id, workingDaysUntilDue: wdUntilDue }, "Sent pre_deadline_reminder email");
      }

      // Overdue escalation: 1 day after due date, Director CC'd, sent only once per task.
      if (daysOverdue >= 1 && !sentTypes.has("overdue_escalation")) {
        const recipients = [supervisorEmail, employeeEmail];
        if (directorEmail) recipients.push(directorEmail);
        await sendOverdueEscalation(emailData, directorEmail);
        await db.insert(emailLogsTable).values({
          employeeId: task.employeeId,
          taskId: task.id,
          reminderType: "overdue_escalation",
          recipients,
        });
        await db
          .update(monthlyTasksTable)
          .set({ status: "overdue" })
          .where(eq(monthlyTasksTable.id, task.id));
        logger.info({ taskId: task.id, daysOverdue }, "Sent overdue_escalation email");
      }
    }

    logger.info("Daily reminder job completed");
  } catch (err) {
    logger.error({ err }, "Reminder job failed");
  }
}

export function startReminderJob() {
  cron.schedule("1 0 * * *", runReminderJob);
  logger.info("Reminder cron job scheduled (daily at 00:01)");
}
