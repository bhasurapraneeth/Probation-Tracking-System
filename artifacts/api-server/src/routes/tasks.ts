import { Router } from "express";
import multer from "multer";
import { db, monthlyTasksTable, employeesTable, usersTable, taskAttachmentsTable } from "@workspace/db";
import { eq, and, inArray, sql, desc } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { recordCreate, recordUpdate, recordDelete, diffChanges, type AuditActor, type FieldSpec } from "../lib/audit.js";
import { loadTaskWithEmployee, canAccessTask } from "../lib/taskAccess.js";

// Human-readable labels for audited task fields. Internal bookkeeping columns
// (updatedBy, submittedAt, markedBy) are intentionally omitted.
const TASK_AUDIT_FIELDS: FieldSpec[] = [
  { key: "taskName", label: "Task" },
  { key: "description", label: "Description" },
  { key: "evaluationTechniques", label: "Evaluation Techniques" },
  { key: "trainingTechniques", label: "Training Techniques" },
  { key: "dueDate", label: "Due Date" },
  { key: "monthNumber", label: "Month" },
  { key: "assigneeRole", label: "Assignee Role" },
  { key: "isScored", label: "Scored" },
  { key: "marks", label: "Marks" },
  { key: "status", label: "Status" },
  { key: "completed", label: "Completed" },
];

// Diff a task before/after an update and write the audit entries, resolving the
// assignee / resource-person ids (which may be a user or an employee) to names.
async function auditTaskUpdate(actor: AuditActor, before: any, after: any): Promise<void> {
  const ids = new Set<string>();
  for (const key of ["assigneeUserId", "resourcePersonId"] as const) {
    for (const v of [before?.[key], after?.[key]]) if (v) ids.add(v as string);
  }
  const nameById = new Map<string, string>();
  if (ids.size > 0) {
    const us = await db.select({ id: usersTable.id, name: usersTable.name }).from(usersTable).where(inArray(usersTable.id, [...ids]));
    for (const u of us) nameById.set(u.id, u.name);
    const es = await db.select({ id: employeesTable.id, name: employeesTable.empName }).from(employeesTable).where(inArray(employeesTable.id, [...ids]));
    for (const e of es) if (!nameById.has(e.id)) nameById.set(e.id, e.name);
  }
  const idRender = (raw: unknown): string | null => (raw ? nameById.get(raw as string) ?? String(raw) : null);
  const specs: FieldSpec[] = [
    ...TASK_AUDIT_FIELDS,
    { key: "assigneeUserId", label: "Assignee", render: idRender },
    { key: "resourcePersonId", label: "Resource Person", render: idRender },
  ];
  const changes = diffChanges(before, after, specs);
  await recordUpdate(actor, "task", after.id, after.taskName, changes);
}

const router = Router();

router.use(requireAuth);

router.get("/tasks/by-employees", async (req, res) => {
  const user = req.user!;

  try {
    let empScope: string[] | null = null;

    if (user.role === "supervisor") {
      const rows = await db
        .select({ id: employeesTable.id })
        .from(employeesTable)
        .where(eq(employeesTable.supervisorId, user.id));
      empScope = rows.map(r => r.id);
    } else if (user.role === "trainer") {
      const rows = await db
        .selectDistinct({ employeeId: monthlyTasksTable.employeeId })
        .from(monthlyTasksTable)
        .where(and(
          eq(monthlyTasksTable.assigneeRole, "trainer"),
          eq(monthlyTasksTable.assigneeUserId, user.id),
        ));
      empScope = rows.map(r => r.employeeId);
    } else if (user.role !== "hr_admin") {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    if (empScope !== null && empScope.length === 0) {
      res.json([]);
      return;
    }

    const baseQuery = db
      .select({
        id: monthlyTasksTable.id,
        employeeId: monthlyTasksTable.employeeId,
        monthNumber: monthlyTasksTable.monthNumber,
        taskName: monthlyTasksTable.taskName,
        marks: monthlyTasksTable.marks,
        status: monthlyTasksTable.status,
        isScored: monthlyTasksTable.isScored,
        completed: monthlyTasksTable.completed,
        dueDate: monthlyTasksTable.dueDate,
      })
      .from(monthlyTasksTable);

    const tasks = empScope !== null
      ? await baseQuery.where(inArray(monthlyTasksTable.employeeId, empScope))
      : await baseQuery;

    res.json(tasks);
  } catch (err) {
    req.log.error({ err }, "Tasks by employees error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/employees/:id/tasks", async (req, res) => {
  const { id } = req.params;
  const user = req.user!;

  try {
    if (user.role === "supervisor") {
      const emp = await db.select().from(employeesTable).where(eq(employeesTable.id, id)).then(r => r[0]);
      if (!emp || emp.supervisorId !== user.id) {
        res.status(403).json({ error: "Forbidden" });
        return;
      }
    }

    if (user.role === "trainer") {
      const trainerTasks = await db
        .select({ id: monthlyTasksTable.id })
        .from(monthlyTasksTable)
        .where(and(
          eq(monthlyTasksTable.employeeId, id),
          eq(monthlyTasksTable.assigneeRole, "trainer"),
          eq(monthlyTasksTable.assigneeUserId, user.id),
        ));
      if (trainerTasks.length === 0) {
        res.status(403).json({ error: "Forbidden" });
        return;
      }
    }

    const resourcePersonUser = alias(usersTable, "resource_person");
    const resourcePersonEmployee = alias(employeesTable, "resource_person_employee");
    const markedByUser = alias(usersTable, "marked_by_user");

    const tasks = await db
      .select({
        id: monthlyTasksTable.id,
        employeeId: monthlyTasksTable.employeeId,
        monthNumber: monthlyTasksTable.monthNumber,
        taskName: monthlyTasksTable.taskName,
        description: monthlyTasksTable.description,
        evaluationTechniques: monthlyTasksTable.evaluationTechniques,
        trainingTechniques: monthlyTasksTable.trainingTechniques,
        dueDate: monthlyTasksTable.dueDate,
        marks: monthlyTasksTable.marks,
        status: monthlyTasksTable.status,
        assigneeRole: monthlyTasksTable.assigneeRole,
        assigneeUserId: monthlyTasksTable.assigneeUserId,
        assigneeName: usersTable.name,
        resourcePersonId: monthlyTasksTable.resourcePersonId,
        resourcePersonName: sql<string | null>`coalesce(${resourcePersonUser.name}, ${resourcePersonEmployee.empName})`,
        isScored: monthlyTasksTable.isScored,
        completed: monthlyTasksTable.completed,
        submittedAt: monthlyTasksTable.submittedAt,
        markedBy: monthlyTasksTable.markedBy,
        markedByName: markedByUser.name,
        createdAt: monthlyTasksTable.createdAt,
      })
      .from(monthlyTasksTable)
      .leftJoin(usersTable, eq(monthlyTasksTable.assigneeUserId, usersTable.id))
      .leftJoin(resourcePersonUser, eq(monthlyTasksTable.resourcePersonId, resourcePersonUser.id))
      .leftJoin(resourcePersonEmployee, eq(monthlyTasksTable.resourcePersonId, resourcePersonEmployee.id))
      .leftJoin(markedByUser, eq(monthlyTasksTable.markedBy, markedByUser.id))
      .where(eq(monthlyTasksTable.employeeId, id));

    const monthlyTasks: Record<number, any[]> = {};
    for (let m = 1; m <= 6; m++) monthlyTasks[m] = [];
    for (const t of tasks) monthlyTasks[t.monthNumber].push(t);

    const groups = Object.entries(monthlyTasks).map(([month, tasks]) => ({
      monthNumber: parseInt(month),
      tasks,
    }));

    res.json(groups);
  } catch (err) {
    req.log.error({ err }, "Get employee tasks error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/employees/:id/tasks", async (req, res) => {
  const { id } = req.params;
  const user = req.user!;
  const { monthNumber, taskName, description, dueDate, assigneeRole, assigneeUserId, resourcePersonId, isScored, evaluationTechniques, trainingTechniques } = req.body;

  if (!monthNumber || !taskName || !dueDate) {
    res.status(400).json({ error: "monthNumber, taskName, dueDate are required" });
    return;
  }

  // Supervisors can only add tasks for their own employees
  if (user.role === "supervisor") {
    const emp = await db.select().from(employeesTable).where(eq(employeesTable.id, id)).then(r => r[0]);
    if (!emp || emp.supervisorId !== user.id) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
  } else if (user.role !== "hr_admin") {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  // The Evaluator (assignee) drives the marks/permission flow. Derive the
  // assignee role from the selected user so a Supervisor or Trainer can be
  // picked from one combined list.
  let role: "supervisor" | "trainer" = assigneeRole === "trainer" ? "trainer" : "supervisor";
  let resolvedAssignee: string | null = assigneeUserId || null;

  if (resolvedAssignee) {
    const assignee = await db.select().from(usersTable).where(eq(usersTable.id, resolvedAssignee)).then(r => r[0]);
    if (assignee && (assignee.role === "supervisor" || assignee.role === "trainer")) {
      role = assignee.role;
    }
  } else if (role === "supervisor") {
    // No evaluator chosen — default assignee to the employee's supervisor
    const emp = await db.select().from(employeesTable).where(eq(employeesTable.id, id)).then(r => r[0]);
    resolvedAssignee = emp?.supervisorId || null;
  }

  // Role-aware scoping: when a supervisor creates the task, a "supervisor"
  // evaluator must be that same supervisor (the employee's own supervisor).
  // Task marking is keyed to the employee's supervisor, so assigning a different
  // supervisor would produce a task nobody appropriate could evaluate. Trainer
  // evaluators are left as chosen.
  if (user.role === "supervisor" && role === "supervisor") {
    resolvedAssignee = user.id;
  }

  try {
    const [task] = await db.insert(monthlyTasksTable).values({
      employeeId: id,
      monthNumber,
      taskName,
      description: description || null,
      evaluationTechniques: Array.isArray(evaluationTechniques) ? evaluationTechniques : null,
      trainingTechniques: Array.isArray(trainingTechniques) ? trainingTechniques : null,
      dueDate,
      assigneeRole: role,
      assigneeUserId: resolvedAssignee,
      resourcePersonId: resourcePersonId || null,
      isScored: isScored !== undefined ? !!isScored : true,
    }).returning();
    await recordCreate(req.user!, "task", task.id, task.taskName, `${task.taskName} (Month ${task.monthNumber})`);
    res.status(201).json(task);
  } catch (err) {
    req.log.error({ err }, "Create task error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/employees/:id/tasks/apply-template", async (req, res) => {
  const { id } = req.params;
  const user = req.user!;

  if (user.role !== "hr_admin") {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const tasks = Array.isArray(req.body?.tasks) ? req.body.tasks : null;
  if (!tasks || tasks.length === 0) {
    res.status(400).json({ error: "tasks array is required" });
    return;
  }

  const emp = await db.select().from(employeesTable).where(eq(employeesTable.id, id)).then(r => r[0]);
  if (!emp) {
    res.status(404).json({ error: "Employee not found" });
    return;
  }

  try {
    const values = tasks.map((t: any) => ({
      employeeId: id,
      monthNumber: t.monthNumber,
      taskName: t.taskName,
      description: t.description || null,
      dueDate: t.dueDate,
      assigneeRole: (t.assigneeRole === "trainer" ? "trainer" : "supervisor") as "supervisor" | "trainer",
      assigneeUserId: t.assigneeRole === "trainer" ? (t.assigneeUserId || null) : emp.supervisorId,
      isScored: t.isScored !== undefined ? !!t.isScored : true,
    }));

    const inserted = await db.insert(monthlyTasksTable).values(values).returning();
    for (const t of inserted) {
      await recordCreate(req.user!, "task", t.id, t.taskName, `${t.taskName} (Month ${t.monthNumber}, from template)`);
    }
    res.status(201).json({ created: inserted.length, tasks: inserted });
  } catch (err) {
    req.log.error({ err }, "Apply template error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.put("/tasks/:taskId", async (req, res) => {
  const { taskId } = req.params;
  const user = req.user!;

  try {
    const task = await db.select().from(monthlyTasksTable).where(eq(monthlyTasksTable.id, taskId)).then(r => r[0]);
    if (!task) {
      res.status(404).json({ error: "Task not found" });
      return;
    }

    // Permission check for supervisor and trainer (marks/completion only)
    if (user.role === "supervisor" || user.role === "trainer") {
      // Supervisors: can only update tasks where they are the employee's supervisor AND task assignee is supervisor
      if (user.role === "supervisor") {
        const emp = await db.select().from(employeesTable).where(eq(employeesTable.id, task.employeeId)).then(r => r[0]);
        if (!emp || emp.supervisorId !== user.id || task.assigneeRole !== "supervisor") {
          res.status(403).json({ error: "Forbidden" });
          return;
        }
      }
      // Trainers: can only update tasks assigned to them
      if (user.role === "trainer") {
        if (task.assigneeRole !== "trainer" || task.assigneeUserId !== user.id) {
          res.status(403).json({ error: "Forbidden" });
          return;
        }
      }

      const updates: Record<string, any> = { updatedBy: user.id };

      if (task.isScored && req.body.marks !== undefined) {
        const marks = parseInt(req.body.marks);
        if (isNaN(marks) || marks < 0 || marks > 100) {
          res.status(400).json({ error: "Marks must be 0-100" });
          return;
        }
        updates.marks = marks;
        updates.status = "submitted";
        updates.submittedAt = new Date();
        updates.markedBy = user.id;
      } else if (!task.isScored && req.body.completed !== undefined) {
        updates.completed = !!req.body.completed;
        updates.status = req.body.completed ? "submitted" : "pending";
        updates.submittedAt = req.body.completed ? new Date() : null;
        updates.markedBy = req.body.completed ? user.id : null;
      } else {
        res.status(403).json({ error: "Can only update marks (scored) or completion (non-scored)" });
        return;
      }

      const [updated] = await db.update(monthlyTasksTable)
        .set(updates)
        .where(eq(monthlyTasksTable.id, taskId))
        .returning();
      await auditTaskUpdate(req.user!, task, updated);
      res.json(updated);
      return;
    }

    if (user.role === "hr_admin") {
      const updates: Record<string, any> = { updatedBy: user.id };
      if (req.body.taskName !== undefined) updates.taskName = req.body.taskName;
      if (req.body.description !== undefined) updates.description = req.body.description;
      if (req.body.evaluationTechniques !== undefined)
        updates.evaluationTechniques = Array.isArray(req.body.evaluationTechniques) ? req.body.evaluationTechniques : null;
      if (req.body.trainingTechniques !== undefined)
        updates.trainingTechniques = Array.isArray(req.body.trainingTechniques) ? req.body.trainingTechniques : null;
      if (req.body.dueDate !== undefined) updates.dueDate = req.body.dueDate;
      if (req.body.monthNumber !== undefined) updates.monthNumber = req.body.monthNumber;
      if (req.body.assigneeRole !== undefined) updates.assigneeRole = req.body.assigneeRole;
      if (req.body.assigneeUserId !== undefined) {
        updates.assigneeUserId = req.body.assigneeUserId || null;
        // Keep assignee role in sync with the chosen evaluator's role
        if (updates.assigneeUserId) {
          const assignee = await db.select().from(usersTable).where(eq(usersTable.id, updates.assigneeUserId)).then(r => r[0]);
          if (assignee && (assignee.role === "supervisor" || assignee.role === "trainer")) {
            updates.assigneeRole = assignee.role;
          }
        }
      }
      if (req.body.resourcePersonId !== undefined) updates.resourcePersonId = req.body.resourcePersonId || null;
      if (req.body.isScored !== undefined) updates.isScored = !!req.body.isScored;

      if (req.body.marks !== undefined) {
        updates.marks = parseInt(req.body.marks);
        updates.markedBy = user.id;
        if (task.status !== "submitted") {
          updates.status = "submitted";
          updates.submittedAt = new Date();
        }
      }
      if (req.body.completed !== undefined) {
        updates.completed = !!req.body.completed;
        updates.status = req.body.completed ? "submitted" : "pending";
        updates.submittedAt = req.body.completed ? new Date() : null;
        updates.markedBy = req.body.completed ? user.id : null;
      }

      const [updated] = await db.update(monthlyTasksTable)
        .set(updates)
        .where(eq(monthlyTasksTable.id, taskId))
        .returning();
      await auditTaskUpdate(req.user!, task, updated);
      res.json(updated);
      return;
    }

    res.status(403).json({ error: "Forbidden" });
  } catch (err) {
    req.log.error({ err }, "Update task error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.delete("/tasks/:taskId", requireRole("hr_admin"), async (req, res) => {
  const taskId = String(req.params.taskId);
  try {
    const [existing] = await db.select().from(monthlyTasksTable).where(eq(monthlyTasksTable.id, taskId));
    await db.delete(monthlyTasksTable).where(eq(monthlyTasksTable.id, taskId));
    if (existing) {
      await recordDelete(req.user!, "task", taskId, existing.taskName, `${existing.taskName} (Month ${existing.monthNumber})`);
    }
    res.status(204).send();
  } catch (err) {
    req.log.error({ err }, "Delete task error");
    res.status(500).json({ error: "Internal server error" });
  }
});

// ---------------------------------------------------------------------------
// Task attachments — files (deliverables / evidence) uploaded against a task.
// Stored as BLOBs in `task_attachments`. Access is authorized per-task via
// canAccessTask: the task's employee, their supervisor, the task's trainer,
// and HR may view/upload; only the uploader (or HR) may delete.
// ---------------------------------------------------------------------------

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_ATTACHMENT_MIME = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "text/plain",
  "text/csv",
]);

const attachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_ATTACHMENT_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_ATTACHMENT_MIME.has(file.mimetype)) cb(null, true);
    else cb(new Error("Unsupported file type"));
  },
});

// Run multer's single-file parse as a promise so we can return JSON 400s for
// size/type errors instead of falling through to a generic 500.
function parseSingleUpload(req: any, res: any): Promise<void> {
  return new Promise((resolve, reject) => {
    attachmentUpload.single("file")(req, res, (err: any) => (err ? reject(err) : resolve()));
  });
}

// Strip any path component and characters that are unsafe in a filename/header.
function sanitizeFileName(name: string): string {
  const base = (name || "file").split(/[\\/]/).pop() || "file";
  const cleaned = base.replace(/[\x00-\x1f<>:"/\\|?*]+/g, "_").trim();
  return (cleaned || "file").slice(0, 200);
}

// Metadata projection (everything except the bytes) for list/return payloads.
const attachmentMetaCols = {
  id: taskAttachmentsTable.id,
  taskId: taskAttachmentsTable.taskId,
  fileName: taskAttachmentsTable.fileName,
  mimeType: taskAttachmentsTable.mimeType,
  sizeBytes: taskAttachmentsTable.sizeBytes,
  uploadedBy: taskAttachmentsTable.uploadedBy,
  uploadedByName: taskAttachmentsTable.uploadedByName,
  createdAt: taskAttachmentsTable.createdAt,
};

router.post("/tasks/:taskId/attachments", async (req, res) => {
  const { taskId } = req.params;
  const user = req.user!;
  try {
    const loaded = await loadTaskWithEmployee(taskId);
    if (!loaded) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    if (!canAccessTask(user, loaded.task, loaded.employee)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    try {
      await parseSingleUpload(req, res);
    } catch (err: any) {
      const msg =
        err?.code === "LIMIT_FILE_SIZE"
          ? "File exceeds the 10 MB limit"
          : err?.message || "Upload failed";
      res.status(400).json({ error: msg });
      return;
    }

    if (!req.file) {
      res.status(400).json({ error: "No file provided (form field must be named 'file')" });
      return;
    }

    const fileName = sanitizeFileName(req.file.originalname);
    const [row] = await db
      .insert(taskAttachmentsTable)
      .values({
        taskId,
        fileName,
        mimeType: req.file.mimetype,
        sizeBytes: req.file.size,
        content: req.file.buffer,
        uploadedBy: user.id,
        uploadedByName: user.name,
      })
      .returning(attachmentMetaCols);

    await recordCreate(user, "task", taskId, loaded.task.taskName, `Uploaded attachment: ${fileName}`);
    res.status(201).json(row);
  } catch (err) {
    req.log.error({ err }, "Upload attachment error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/tasks/:taskId/attachments", async (req, res) => {
  const { taskId } = req.params;
  const user = req.user!;
  try {
    const loaded = await loadTaskWithEmployee(taskId);
    if (!loaded) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    if (!canAccessTask(user, loaded.task, loaded.employee)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    const rows = await db
      .select(attachmentMetaCols)
      .from(taskAttachmentsTable)
      .where(eq(taskAttachmentsTable.taskId, taskId))
      .orderBy(desc(taskAttachmentsTable.createdAt));
    res.json(rows);
  } catch (err) {
    req.log.error({ err }, "List attachments error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/tasks/:taskId/attachments/:attId/download", async (req, res) => {
  const { taskId, attId } = req.params;
  const user = req.user!;
  try {
    const loaded = await loadTaskWithEmployee(taskId);
    if (!loaded) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    if (!canAccessTask(user, loaded.task, loaded.employee)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    const row = await db
      .select()
      .from(taskAttachmentsTable)
      .where(and(eq(taskAttachmentsTable.id, attId), eq(taskAttachmentsTable.taskId, taskId)))
      .then((r) => r[0]);
    if (!row) {
      res.status(404).json({ error: "Attachment not found" });
      return;
    }
    res.setHeader("Content-Type", row.mimeType || "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${row.fileName}"`);
    res.send(Buffer.from(row.content as Buffer));
  } catch (err) {
    req.log.error({ err }, "Download attachment error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.delete("/tasks/:taskId/attachments/:attId", async (req, res) => {
  const { taskId, attId } = req.params;
  const user = req.user!;
  try {
    const loaded = await loadTaskWithEmployee(taskId);
    if (!loaded) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    if (!canAccessTask(user, loaded.task, loaded.employee)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    const row = await db
      .select({ id: taskAttachmentsTable.id, fileName: taskAttachmentsTable.fileName, uploadedBy: taskAttachmentsTable.uploadedBy })
      .from(taskAttachmentsTable)
      .where(and(eq(taskAttachmentsTable.id, attId), eq(taskAttachmentsTable.taskId, taskId)))
      .then((r) => r[0]);
    if (!row) {
      res.status(404).json({ error: "Attachment not found" });
      return;
    }
    // Only the uploader or an HR admin may delete an attachment.
    if (user.role !== "hr_admin" && row.uploadedBy !== user.id) {
      res.status(403).json({ error: "You can only delete your own uploads" });
      return;
    }
    await db.delete(taskAttachmentsTable).where(eq(taskAttachmentsTable.id, attId));
    await recordDelete(user, "task", taskId, loaded.task.taskName, `Deleted attachment: ${row.fileName}`);
    res.status(204).send();
  } catch (err) {
    req.log.error({ err }, "Delete attachment error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
