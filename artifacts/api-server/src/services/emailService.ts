import nodemailer from "nodemailer";
import { db, settingsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "../lib/logger.js";

async function getSmtpSettings() {
  const rows = await db.select().from(settingsTable);
  const map: Record<string, string> = {};
  for (const row of rows) map[row.key] = row.value;
  return map;
}

async function createTransporter() {
  const settings = await getSmtpSettings();
  return nodemailer.createTransport({
    host: settings.smtp_host || "smtp.gmail.com",
    port: parseInt(settings.smtp_port || "587"),
    secure: false,
    auth: {
      user: settings.smtp_user || "",
      pass: settings.smtp_pass || "",
    },
  });
}

export async function getDirectorEmail(): Promise<string> {
  const rows = await db.select().from(settingsTable).where(eq(settingsTable.key, "director_email"));
  return rows[0]?.value || "";
}

interface EmailPayload {
  to: string[];
  cc?: string[];
  subject: string;
  html: string;
  from?: string;
}

async function sendEmail(payload: EmailPayload) {
  try {
    const transporter = await createTransporter();
    const settings = await getSmtpSettings();
    const fromEmail = settings.smtp_user || "noreply@probation-tracker.local";
    const companyName = settings.company_name || "Probation Tracker";
    await transporter.sendMail({
      from: `"${companyName}" <${fromEmail}>`,
      to: payload.to.join(", "),
      cc: payload.cc && payload.cc.length > 0 ? payload.cc.join(", ") : undefined,
      subject: payload.subject,
      html: payload.html,
    });
    logger.info({ to: payload.to, cc: payload.cc, subject: payload.subject }, "Email sent");
  } catch (err) {
    logger.error({ err }, "Failed to send email");
  }
}

interface TaskEmailData {
  taskName: string;
  employeeName: string;
  monthNumber: number;
  dueDate: string;
  description?: string | null;
  position: string;
  supervisorEmail: string;
  employeeEmail: string;
  workingDaysUntilDue?: number;
}

export async function sendPreDeadlineReminder(data: TaskEmailData) {
  const wd = data.workingDaysUntilDue ?? 0;
  const window =
    wd === 0
      ? "due today"
      : wd === 1
      ? "due in 1 working day"
      : `due in ${wd} working days`;
  const subject = `[Probation Tracker] Reminder — Task ${window}: ${data.taskName} (${data.employeeName})`;
  const html = `
    <h2>Upcoming Task Deadline</h2>
    <p>This is a reminder that the following probation task is <strong>${window}</strong>. Please ensure the evaluation is completed before the deadline.</p>
    <table style="border-collapse:collapse;width:100%">
      <tr><td style="padding:8px;border:1px solid #ddd"><strong>Employee</strong></td><td style="padding:8px;border:1px solid #ddd">${data.employeeName}</td></tr>
      <tr><td style="padding:8px;border:1px solid #ddd"><strong>Position</strong></td><td style="padding:8px;border:1px solid #ddd">${data.position}</td></tr>
      <tr><td style="padding:8px;border:1px solid #ddd"><strong>Training Goal</strong></td><td style="padding:8px;border:1px solid #ddd">${data.taskName}</td></tr>
      <tr><td style="padding:8px;border:1px solid #ddd"><strong>Month</strong></td><td style="padding:8px;border:1px solid #ddd">${data.monthNumber}</td></tr>
      <tr><td style="padding:8px;border:1px solid #ddd"><strong>Due Date</strong></td><td style="padding:8px;border:1px solid #ddd">${data.dueDate}</td></tr>
      ${data.description ? `<tr><td style="padding:8px;border:1px solid #ddd"><strong>Training Outcome</strong></td><td style="padding:8px;border:1px solid #ddd">${data.description}</td></tr>` : ""}
    </table>
    <p>Please ensure marks are submitted on time.</p>
    <p style="color:#666;font-size:12px">This is an automated message from Probation Tracker.</p>
  `;
  await sendEmail({ to: [data.supervisorEmail, data.employeeEmail], subject, html });
}

export async function sendOverdueEscalation(data: TaskEmailData, directorEmail: string) {
  const subject = `[Probation Tracker] OVERDUE — Task past due: ${data.taskName} (${data.employeeName})`;
  const html = `
    <h2 style="color:#dc2626">Overdue Task — Escalation</h2>
    <p>The following probation task is now <strong>overdue</strong>. Please submit the evaluation immediately.</p>
    <table style="border-collapse:collapse;width:100%">
      <tr><td style="padding:8px;border:1px solid #ddd"><strong>Employee</strong></td><td style="padding:8px;border:1px solid #ddd">${data.employeeName}</td></tr>
      <tr><td style="padding:8px;border:1px solid #ddd"><strong>Position</strong></td><td style="padding:8px;border:1px solid #ddd">${data.position}</td></tr>
      <tr><td style="padding:8px;border:1px solid #ddd"><strong>Training Goal</strong></td><td style="padding:8px;border:1px solid #ddd">${data.taskName}</td></tr>
      <tr><td style="padding:8px;border:1px solid #ddd"><strong>Month</strong></td><td style="padding:8px;border:1px solid #ddd">${data.monthNumber}</td></tr>
      <tr><td style="padding:8px;border:1px solid #ddd"><strong>Due Date</strong></td><td style="padding:8px;border:1px solid #ddd">${data.dueDate}</td></tr>
      ${data.description ? `<tr><td style="padding:8px;border:1px solid #ddd"><strong>Training Outcome</strong></td><td style="padding:8px;border:1px solid #ddd">${data.description}</td></tr>` : ""}
    </table>
    <p style="color:#dc2626"><strong>Immediate action required.</strong></p>
    <p style="color:#666;font-size:12px">This is an automated escalation from Probation Tracker.${directorEmail ? " The Director has been CC'd on this notice." : ""}</p>
  `;
  await sendEmail({
    to: [data.supervisorEmail, data.employeeEmail],
    cc: directorEmail ? [directorEmail] : undefined,
    subject,
    html,
  });
}
