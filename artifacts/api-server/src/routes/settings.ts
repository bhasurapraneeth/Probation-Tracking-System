import { Router } from "express";
import nodemailer from "nodemailer";
import { db, settingsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { recordUpdate, type AuditChange } from "../lib/audit.js";

// Settings keys whose values must never be written to the audit log.
const SENSITIVE_SETTING_KEYS = new Set(["smtp_pass"]);
const maskSetting = (key: string, value: string | null): string | null =>
  value && SENSITIVE_SETTING_KEYS.has(key) ? "(hidden)" : value;

const router = Router();

router.use(requireAuth);
router.use(requireRole("hr_admin"));

router.get("/", async (req, res) => {
  try {
    const rows = await db.select().from(settingsTable);
    const result: Record<string, string> = {};
    for (const row of rows) result[row.key] = row.value;
    res.json(result);
  } catch (err) {
    req.log.error({ err }, "Get settings error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.put("/", async (req, res) => {
  const updates: Record<string, string> = req.body;
  try {
    // Snapshot current values so we can record exactly what changed.
    const before = await db.select().from(settingsTable);
    const beforeByKey = new Map(before.map((r) => [r.key, r.value]));

    const changes: AuditChange[] = [];
    for (const [key, value] of Object.entries(updates)) {
      const prev = beforeByKey.has(key) ? beforeByKey.get(key)! : null;
      if (prev !== value) {
        changes.push({ field: key, oldValue: maskSetting(key, prev), newValue: maskSetting(key, value) });
      }
      await db.insert(settingsTable)
        .values({ key, value })
        .onConflictDoUpdate({ target: settingsTable.key, set: { value } });
    }
    await recordUpdate(req.user!, "settings", null, "Settings", changes);
    const rows = await db.select().from(settingsTable);
    const result: Record<string, string> = {};
    for (const row of rows) result[row.key] = row.value;
    res.json(result);
  } catch (err) {
    req.log.error({ err }, "Update settings error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/test-email", async (req, res) => {
  try {
    const rows = await db.select().from(settingsTable);
    const s: Record<string, string> = {};
    for (const row of rows) s[row.key] = row.value;

    const host = s.smtp_host || "";
    const port = parseInt(s.smtp_port || "587");
    const user = s.smtp_user || "";
    const pass = s.smtp_pass || "";

    if (!host || !user || !pass) {
      res.status(400).json({ success: false, error: "SMTP is not configured. Please fill in Host, Username, and Password in Settings." });
      return;
    }

    const transporter = nodemailer.createTransport({ host, port, secure: false, auth: { user, pass } });

    await transporter.verify();

    const companyName = s.company_name || "Probation Tracker";
    await transporter.sendMail({
      from: `"${companyName}" <${user}>`,
      to: user,
      subject: `[${companyName}] Test Email — SMTP is working`,
      html: `
        <h2 style="color:#1e40af">SMTP Configuration Test</h2>
        <p>This is a test email sent from <strong>${companyName} Probation Tracker</strong>.</p>
        <p>If you received this, your SMTP settings are configured correctly.</p>
        <hr style="border:none;border-top:1px solid #e2e8f0;margin:16px 0"/>
        <table style="border-collapse:collapse;font-size:13px">
          <tr><td style="padding:4px 12px 4px 0;color:#64748b">Host</td><td style="padding:4px 0"><strong>${host}</strong></td></tr>
          <tr><td style="padding:4px 12px 4px 0;color:#64748b">Port</td><td style="padding:4px 0"><strong>${port}</strong></td></tr>
          <tr><td style="padding:4px 12px 4px 0;color:#64748b">User</td><td style="padding:4px 0"><strong>${user}</strong></td></tr>
        </table>
        <p style="color:#64748b;font-size:12px;margin-top:16px">Sent by Probation Tracker</p>
      `,
    });

    res.json({ success: true, message: `Test email sent to ${user}` });
  } catch (err: any) {
    req.log.error({ err }, "Test email failed");
    res.status(500).json({ success: false, error: err?.message || "Failed to send test email" });
  }
});

export default router;
