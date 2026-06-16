import { Router } from "express";
import { db, monthlyTasksTable, taskDeletionRequestsTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { recordDelete } from "../lib/audit.js";
import { loadTaskWithEmployee, canAccessTask } from "../lib/taskAccess.js";

// Supervisor/trainer-initiated task deletion requests, approved or rejected by
// HR. The request is an accountability record (who asked, why, who decided,
// when); the task itself is only removed when HR approves, reusing the same
// delete + audit path HR's direct delete uses.
const router = Router();
router.use(requireAuth);

// Roles allowed to raise a deletion request (everyone who works tasks but
// cannot delete directly). HR deletes tasks directly and does not use this.
const REQUESTER_ROLES = ["supervisor", "trainer"];

// Supervisor / trainer raises a request to delete a task they can access.
router.post("/tasks/:taskId/deletion-request", async (req, res) => {
  const user = req.user!;
  const taskId = String(req.params.taskId);
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";

  if (!REQUESTER_ROLES.includes(user.role)) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  if (!reason) {
    res.status(400).json({ error: "reason is required" });
    return;
  }

  try {
    const loaded = await loadTaskWithEmployee(taskId);
    if (!loaded) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    const { task, employee } = loaded;
    if (!canAccessTask(user, task, employee)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    // Only one open request per task at a time.
    const existing = await db
      .select({ id: taskDeletionRequestsTable.id })
      .from(taskDeletionRequestsTable)
      .where(and(
        eq(taskDeletionRequestsTable.taskId, taskId),
        eq(taskDeletionRequestsTable.status, "pending"),
      ));
    if (existing.length > 0) {
      res.status(409).json({ error: "A deletion request is already pending for this task" });
      return;
    }

    const [created] = await db.insert(taskDeletionRequestsTable).values({
      taskId,
      employeeId: employee.id,
      employeeName: employee.empName,
      taskName: task.taskName,
      monthNumber: task.monthNumber,
      reason,
      status: "pending",
      requestedBy: user.id,
      requestedByName: user.name,
    }).returning();

    res.status(201).json(created);
  } catch (err) {
    req.log.error({ err }, "Create deletion request error");
    res.status(500).json({ error: "Internal server error" });
  }
});

// List deletion requests. HR sees all (optionally filtered by ?status=),
// requesters see only their own.
router.get("/task-deletion-requests", async (req, res) => {
  const user = req.user!;
  if (user.role === "employee") {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  try {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const conditions = [];
    if (user.role !== "hr_admin") {
      conditions.push(eq(taskDeletionRequestsTable.requestedBy, user.id));
    }
    if (status === "pending" || status === "approved" || status === "rejected") {
      conditions.push(eq(taskDeletionRequestsTable.status, status));
    }

    const rows = await db
      .select()
      .from(taskDeletionRequestsTable)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(taskDeletionRequestsTable.requestedAt));

    res.json(rows);
  } catch (err) {
    req.log.error({ err }, "List deletion requests error");
    res.status(500).json({ error: "Internal server error" });
  }
});

// Lightweight pending count for the HR nav badge.
router.get("/task-deletion-requests/pending-count", requireRole("hr_admin"), async (req, res) => {
  try {
    const rows = await db
      .select({ id: taskDeletionRequestsTable.id })
      .from(taskDeletionRequestsTable)
      .where(eq(taskDeletionRequestsTable.status, "pending"));
    res.json({ count: rows.length });
  } catch (err) {
    req.log.error({ err }, "Pending count error");
    res.status(500).json({ error: "Internal server error" });
  }
});

// HR approves: delete the task (if it still exists), then mark the request
// approved. Operations are sequential — matching the rest of the codebase —
// and the task delete reuses the same audit trail as HR's direct delete.
router.post("/task-deletion-requests/:id/approve", requireRole("hr_admin"), async (req, res) => {
  const user = req.user!;
  const id = String(req.params.id);

  try {
    const [request] = await db.select().from(taskDeletionRequestsTable).where(eq(taskDeletionRequestsTable.id, id));
    if (!request) {
      res.status(404).json({ error: "Deletion request not found" });
      return;
    }
    if (request.status !== "pending") {
      res.status(409).json({ error: "Request has already been reviewed" });
      return;
    }

    // Delete the task if it is still present (HR may have deleted it directly,
    // or it cascaded with its employee). taskId is nulled on task deletion, so
    // guard on it as well.
    if (request.taskId) {
      const [task] = await db.select().from(monthlyTasksTable).where(eq(monthlyTasksTable.id, request.taskId));
      if (task) {
        await db.delete(monthlyTasksTable).where(eq(monthlyTasksTable.id, task.id));
        await recordDelete(
          user,
          "task",
          task.id,
          task.taskName,
          `${task.taskName} (Month ${task.monthNumber}) — deletion request approved`,
        );
      }
    }

    const [updated] = await db.update(taskDeletionRequestsTable)
      .set({
        status: "approved",
        reviewedBy: user.id,
        reviewedByName: user.name,
        reviewedAt: new Date(),
        reviewNote: typeof req.body?.reviewNote === "string" ? req.body.reviewNote.trim() || null : null,
      })
      .where(eq(taskDeletionRequestsTable.id, id))
      .returning();

    res.json(updated);
  } catch (err) {
    req.log.error({ err }, "Approve deletion request error");
    res.status(500).json({ error: "Internal server error" });
  }
});

// HR rejects: the task is left untouched; the request records the decision.
router.post("/task-deletion-requests/:id/reject", requireRole("hr_admin"), async (req, res) => {
  const user = req.user!;
  const id = String(req.params.id);

  try {
    const [request] = await db.select().from(taskDeletionRequestsTable).where(eq(taskDeletionRequestsTable.id, id));
    if (!request) {
      res.status(404).json({ error: "Deletion request not found" });
      return;
    }
    if (request.status !== "pending") {
      res.status(409).json({ error: "Request has already been reviewed" });
      return;
    }

    const [updated] = await db.update(taskDeletionRequestsTable)
      .set({
        status: "rejected",
        reviewedBy: user.id,
        reviewedByName: user.name,
        reviewedAt: new Date(),
        reviewNote: typeof req.body?.reviewNote === "string" ? req.body.reviewNote.trim() || null : null,
      })
      .where(eq(taskDeletionRequestsTable.id, id))
      .returning();

    res.json(updated);
  } catch (err) {
    req.log.error({ err }, "Reject deletion request error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
