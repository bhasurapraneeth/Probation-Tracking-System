import { Router } from "express";
import { db, usersTable } from "@workspace/db";
import { eq, and, isNull } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { recordCreate, recordUpdate, recordDelete, diffChanges, type AuditChange, type FieldSpec } from "../lib/audit.js";

// Human-readable labels for audited user fields.
const USER_AUDIT_FIELDS: FieldSpec[] = [
  { key: "name", label: "Name" },
  { key: "email", label: "Email" },
  { key: "role", label: "Role" },
  { key: "isDirector", label: "Director" },
];

const router = Router();

router.use(requireAuth);

// Read-only: hr_admin and supervisor (supervisor needs user list for Add Task modal)
router.get("/", async (req, res) => {
  const user = req.user!;
  if (user.role !== "hr_admin" && user.role !== "supervisor") {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  try {
    const users = await db.select({
      id: usersTable.id,
      name: usersTable.name,
      email: usersTable.email,
      role: usersTable.role,
      isDirector: usersTable.isDirector,
      createdAt: usersTable.createdAt,
    }).from(usersTable).where(isNull(usersTable.deletedAt));
    res.json(users);
  } catch (err) {
    req.log.error({ err }, "List users error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.post("/", requireRole("hr_admin"), async (req, res) => {
  const { name, email, password, role, isDirector } = req.body;
  if (!name || !email || !password || !role) {
    res.status(400).json({ error: "name, email, password, and role are required" });
    return;
  }

  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const [user] = await db.insert(usersTable).values({
      name,
      email: email.toLowerCase(),
      passwordHash,
      role,
      isDirector: isDirector || false,
    }).returning({
      id: usersTable.id,
      name: usersTable.name,
      email: usersTable.email,
      role: usersTable.role,
      isDirector: usersTable.isDirector,
      createdAt: usersTable.createdAt,
    });
    await recordCreate(req.user!, "user", user.id, user.name, `${user.name} <${user.email}> · ${user.role}`);
    res.status(201).json(user);
  } catch (err: any) {
    if (err?.code === "23505") {
      res.status(409).json({ error: "Email already exists" });
      return;
    }
    req.log.error({ err }, "Create user error");
    res.status(500).json({ error: "Internal server error" });
  }
});

router.put("/:id", requireRole("hr_admin"), async (req, res) => {
  const { name, email, password, role, isDirector } = req.body;
  const id = String(req.params.id);
  try {
    const [existing] = await db.select().from(usersTable).where(eq(usersTable.id, id));
    if (!existing) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    const updates: Record<string, any> = {};
    if (name) updates.name = name;
    if (email) updates.email = email.toLowerCase();
    if (role) updates.role = role;
    if (typeof isDirector === "boolean") updates.isDirector = isDirector;
    if (password) updates.passwordHash = await bcrypt.hash(password, 12);

    const [user] = await db.update(usersTable)
      .set(updates)
      .where(eq(usersTable.id, id))
      .returning({
        id: usersTable.id,
        name: usersTable.name,
        email: usersTable.email,
        role: usersTable.role,
        isDirector: usersTable.isDirector,
        createdAt: usersTable.createdAt,
      });
    if (!user) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    const changes: AuditChange[] = diffChanges(existing as any, updates, USER_AUDIT_FIELDS);
    // Never store password values; just note that the password was changed.
    if (password) changes.push({ field: "Password", oldValue: null, newValue: "(changed)" });
    await recordUpdate(req.user!, "user", user.id, user.name, changes);

    res.json(user);
  } catch (err) {
    req.log.error({ err }, "Update user error");
    res.status(500).json({ error: "Internal server error" });
  }
});

// Soft-delete (archive) a user. The row is retained so historical references
// (task marks, supervisor assignments, audit entries) can still resolve the
// user's name/email; it is just excluded from active lists and login.
router.delete("/:id", requireRole("hr_admin"), async (req, res) => {
  const id = String(req.params.id);
  if (id === req.user!.id) {
    res.status(400).json({ error: "You cannot delete your own account" });
    return;
  }
  try {
    const [archived] = await db.update(usersTable)
      .set({ deletedAt: new Date() })
      .where(and(eq(usersTable.id, id), isNull(usersTable.deletedAt)))
      .returning({ id: usersTable.id, name: usersTable.name, email: usersTable.email });
    if (!archived) {
      res.status(404).json({ error: "User not found" });
      return;
    }
    await recordDelete(req.user!, "user", archived.id, archived.name, `${archived.name} <${archived.email}> (archived)`);
    res.status(204).send();
  } catch (err) {
    req.log.error({ err }, "Delete user error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
