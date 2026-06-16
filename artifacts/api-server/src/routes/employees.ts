import { Router } from "express";
import { db, employeesTable, usersTable, monthlyTasksTable, auditLogTable } from "@workspace/db";
import { eq, and, inArray, desc } from "drizzle-orm";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { recordCreate, recordUpdate, recordDelete, diffChanges, type FieldSpec } from "../lib/audit.js";

// Human-readable labels for audited employee fields (used in the change log).
const AUDIT_FIELD_LABELS: Record<string, string> = {
  empNumber: "Employee Number",
  empName: "Name",
  position: "Position",
  department: "Department",
  personalGrade: "Personal Grade",
  supervisorId: "Supervisor",
  userId: "Linked User Account",
  probationStartDate: "Probation Start Date",
  status: "Status",
  preConfirmationMeetingHeld: "Pre-confirmation Meeting Held",
  confirmationMeetingHeld: "Confirmation Meeting Held",
};

const router = Router();

router.use(requireAuth);

router.get("/", async (req, res) => {
  const { department, status, supervisorId } = req.query;
  const user = req.user!;

  try {
    let query = db
      .select({
        id: employeesTable.id,
        empNumber: employeesTable.empNumber,
        empName: employeesTable.empName,
        position: employeesTable.position,
        department: employeesTable.department,
        personalGrade: employeesTable.personalGrade,
        supervisorId: employeesTable.supervisorId,
        supervisorName: usersTable.name,
        userId: employeesTable.userId,
        probationStartDate: employeesTable.probationStartDate,
        status: employeesTable.status,
        preConfirmationMeetingHeld: employeesTable.preConfirmationMeetingHeld,
        confirmationMeetingHeld: employeesTable.confirmationMeetingHeld,
        createdAt: employeesTable.createdAt,
      })
      .from(employeesTable)
      .leftJoin(usersTable, eq(employeesTable.supervisorId, usersTable.id));

    const conditions = [];

    if (user.role === "supervisor") {
      conditions.push(eq(employeesTable.supervisorId, user.id));
    } else if (user.role === "trainer") {
      const trainerEmpIds = await db
        .selectDistinct({ employeeId: monthlyTasksTable.employeeId })
        .from(monthlyTasksTable)
        .where(and(
          eq(monthlyTasksTable.assigneeRole, "trainer"),
          eq(monthlyTasksTable.assigneeUserId, user.id),
        ));
      const ids = trainerEmpIds.map(r => r.employeeId);
      if (ids.length === 0) {
        res.json([]);
        return;
      }
      conditions.push(inArray(employeesTable.id, ids));
    } else if (user.role === "employee") {
      const empUser = await db.select().from(usersTable).where(eq(usersTable.id, user.id)).then(r => r[0]);
      if (empUser) {
        const matched = await db.select().from(employeesTable).where(eq(employeesTable.empName, empUser.name)).then(r => r[0]);
        if (matched) {
          conditions.push(eq(employeesTable.id, matched.id));
        }
      }
    }

    if (department) conditions.push(eq(employeesTable.department, department as string));
    if (status) conditions.push(eq(employeesTable.status, status as any));
    if (supervisorId && user.role === "hr_admin") conditions.push(eq(employeesTable.supervisorId, supervisorId as string));

    const results = conditions.length > 0
      ? await query.where(and(...conditions))
      : await query;

    res.json(results);
  } catch (err) {
    req.log.error({ err }, "List employees error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/", requireRole("hr_admin"), async (req, res) => {
  const { empNumber, empName, position, department, personalGrade, supervisorId, userId, probationStartDate, status } = req.body;
  if (!empNumber || !empName || !position || !department || !probationStartDate) {
    res.status(400).json({ error: "empNumber, empName, position, department, probationStartDate are required" });
    return;
  }

  try {
    const [employee] = await db.insert(employeesTable).values({
      empNumber,
      empName,
      position,
      department,
      personalGrade: personalGrade || null,
      supervisorId: supervisorId || null,
      userId: userId || null,
      probationStartDate,
      status: status || "active",
    }).returning();
    await recordCreate(req.user!, "employee", employee.id, employee.empName, `${employee.empName} (${employee.empNumber})`);
    res.status(201).json(employee);
  } catch (err: any) {
    if (err?.code === "23505") {
      res.status(409).json({ error: "Employee number already exists" });
      return;
    }
    req.log.error({ err }, "Create employee error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/:id", async (req, res) => {
  const user = req.user!;
  const { id } = req.params;

  try {
    const result = await db
      .select({
        id: employeesTable.id,
        empNumber: employeesTable.empNumber,
        empName: employeesTable.empName,
        position: employeesTable.position,
        department: employeesTable.department,
        personalGrade: employeesTable.personalGrade,
        supervisorId: employeesTable.supervisorId,
        supervisorName: usersTable.name,
        userId: employeesTable.userId,
        probationStartDate: employeesTable.probationStartDate,
        status: employeesTable.status,
        preConfirmationMeetingHeld: employeesTable.preConfirmationMeetingHeld,
        confirmationMeetingHeld: employeesTable.confirmationMeetingHeld,
        createdAt: employeesTable.createdAt,
      })
      .from(employeesTable)
      .leftJoin(usersTable, eq(employeesTable.supervisorId, usersTable.id))
      .where(eq(employeesTable.id, id))
      .then(r => r[0]);

    if (!result) {
      res.status(404).json({ error: "Employee not found" });
      return;
    }

    if (user.role === "supervisor" && result.supervisorId !== user.id) {
      res.status(403).json({ error: "Forbidden" });
      return;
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

    const tasks = await db.select().from(monthlyTasksTable).where(eq(monthlyTasksTable.employeeId, id));

    const monthlyTasks: Record<number, any[]> = {};
    for (let m = 1; m <= 6; m++) monthlyTasks[m] = [];
    for (const t of tasks) {
      monthlyTasks[t.monthNumber].push(t);
    }

    const monthlyTaskGroups = Object.entries(monthlyTasks).map(([month, tasks]) => ({
      monthNumber: parseInt(month),
      tasks,
    }));

    res.json({ ...result, monthlyTasks: monthlyTaskGroups });
  } catch (err) {
    req.log.error({ err }, "Get employee error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.put("/:id", requireRole("hr_admin"), async (req, res) => {
  const id = String(req.params.id);
  const updates: Record<string, any> = {};
  const fields = ["empNumber", "empName", "position", "department", "personalGrade", "supervisorId", "userId", "probationStartDate", "status", "preConfirmationMeetingHeld", "confirmationMeetingHeld"];
  for (const f of fields) {
    if (req.body[f] !== undefined) updates[f] = req.body[f];
  }

  if (Object.keys(updates).length === 0) {
    res.status(400).json({ error: "No valid fields to update" });
    return;
  }

  try {
    // Capture the before-state so we can record exactly what changed.
    const [existing] = await db.select().from(employeesTable).where(eq(employeesTable.id, id));
    if (!existing) {
      res.status(404).json({ error: "Employee not found" });
      return;
    }

    const [employee] = await db.update(employeesTable)
      .set(updates)
      .where(eq(employeesTable.id, id))
      .returning();

    // Resolve user IDs (supervisor + linked account) to names so the change log is readable.
    const nameById = new Map<string, string>();
    const userIdFields = ["supervisorId", "userId"] as const;
    const idsToResolve = userIdFields
      .filter((f) => f in updates)
      .flatMap((f) => [(existing as any)[f], (employee as any)[f]])
      .filter((v): v is string => !!v);
    if (idsToResolve.length > 0) {
      const us = await db
        .select({ id: usersTable.id, name: usersTable.name })
        .from(usersTable)
        .where(inArray(usersTable.id, idsToResolve));
      for (const u of us) nameById.set(u.id, u.name);
    }

    // Diff only the fields the request actually touched.
    const specs: FieldSpec[] = Object.keys(updates).map((f) => ({
      key: f,
      label: AUDIT_FIELD_LABELS[f] ?? f,
      render: (userIdFields as readonly string[]).includes(f)
        ? (raw) => (raw ? nameById.get(raw as string) ?? (raw as string) : null)
        : undefined,
    }));
    const changes = diffChanges(existing as any, employee as any, specs);
    await recordUpdate(req.user!, "employee", id, employee.empName, changes);

    res.json(employee);
  } catch (err) {
    req.log.error({ err }, "Update employee error");
    res.status(500).json({ error: "Internal server error" });
  }
});

// Change history (audit trail) for a single employee, newest first.
router.get("/:id/audit", requireRole("hr_admin"), async (req, res) => {
  const id = String(req.params.id);
  try {
    const [employee] = await db
      .select({ id: employeesTable.id })
      .from(employeesTable)
      .where(eq(employeesTable.id, id));
    if (!employee) {
      res.status(404).json({ error: "Employee not found" });
      return;
    }

    const entries = await db
      .select({
        id: auditLogTable.id,
        action: auditLogTable.action,
        field: auditLogTable.field,
        oldValue: auditLogTable.oldValue,
        newValue: auditLogTable.newValue,
        changedByName: auditLogTable.changedByName,
        changedAt: auditLogTable.changedAt,
      })
      .from(auditLogTable)
      .where(and(eq(auditLogTable.entityType, "employee"), eq(auditLogTable.entityId, id)))
      .orderBy(desc(auditLogTable.changedAt));

    // Present create/delete summary rows with a readable field label so the
    // existing Change History UI (field → old → new) renders them sensibly.
    res.json(entries.map((e) => ({
      ...e,
      field: e.field ?? (e.action === "create" ? "Created" : e.action === "delete" ? "Deleted" : "—"),
    })));
  } catch (err) {
    req.log.error({ err }, "List employee audit error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.delete("/:id", requireRole("hr_admin"), async (req, res) => {
  const id = String(req.params.id);
  try {
    // Capture the record before deletion so the audit entry stays meaningful.
    const [existing] = await db.select().from(employeesTable).where(eq(employeesTable.id, id));
    await db.delete(employeesTable).where(eq(employeesTable.id, id));
    if (existing) {
      await recordDelete(req.user!, "employee", id, existing.empName, `${existing.empName} (${existing.empNumber})`);
    }
    res.status(204).send();
  } catch (err) {
    req.log.error({ err }, "Delete employee error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
