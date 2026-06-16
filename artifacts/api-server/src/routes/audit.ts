import { Router } from "express";
import { db, auditLogTable } from "@workspace/db";
import { and, desc, eq, lt } from "drizzle-orm";
import { requireAuth, requireRole } from "../middleware/auth.js";

const router = Router();

router.use(requireAuth);
router.use(requireRole("hr_admin"));

// Global audit trail across all entities, newest first. Supports optional
// filtering by entityType / action and keyset pagination via `before` (an ISO
// timestamp) so the UI can load older pages.
router.get("/", async (req, res) => {
  const { entityType, action, before } = req.query;
  const limit = Math.min(Math.max(parseInt(String(req.query.limit ?? "100"), 10) || 100, 1), 500);

  try {
    const conditions = [];
    if (entityType && ["employee", "user", "task", "settings"].includes(String(entityType))) {
      conditions.push(eq(auditLogTable.entityType, entityType as any));
    }
    if (action && ["create", "update", "delete"].includes(String(action))) {
      conditions.push(eq(auditLogTable.action, action as any));
    }
    if (before) {
      const beforeDate = new Date(String(before));
      if (!isNaN(beforeDate.getTime())) conditions.push(lt(auditLogTable.changedAt, beforeDate));
    }

    const base = db
      .select({
        id: auditLogTable.id,
        entityType: auditLogTable.entityType,
        entityId: auditLogTable.entityId,
        entityLabel: auditLogTable.entityLabel,
        action: auditLogTable.action,
        field: auditLogTable.field,
        oldValue: auditLogTable.oldValue,
        newValue: auditLogTable.newValue,
        changedByName: auditLogTable.changedByName,
        changedAt: auditLogTable.changedAt,
      })
      .from(auditLogTable);

    const entries = conditions.length > 0
      ? await base.where(and(...conditions)).orderBy(desc(auditLogTable.changedAt)).limit(limit)
      : await base.orderBy(desc(auditLogTable.changedAt)).limit(limit);

    res.json(entries);
  } catch (err) {
    req.log.error({ err }, "List audit log error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
