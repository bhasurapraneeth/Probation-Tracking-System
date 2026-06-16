import { db, auditLogTable, type InsertAuditLog } from "@workspace/db";
import { logger } from "./logger.js";

// Shared audit-logging helpers. Every create / update / delete across the app
// funnels through here so the `audit_log` table is the single source of truth
// for "who changed what, when". Audit writes never throw into the request path:
// a logging failure is recorded but the original operation still succeeds.

export type AuditEntityType = "employee" | "user" | "task" | "settings";
export type AuditActor = { id: string; name: string };
export type AuditChange = { field: string; oldValue: string | null; newValue: string | null };

// Describes one auditable field for diffing: the object key, a human label, and
// an optional renderer (e.g. to turn a supervisorId into a supervisor name).
export type FieldSpec = {
  key: string;
  label: string;
  render?: (value: unknown) => string | null;
};

// Normalise any column value to a stable string for storage/comparison.
export function auditValueToString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.length ? value.join(", ") : null;
  return String(value);
}

// Compute the set of changed fields between `before` and `after`. Only fields
// whose key is present in `after` are considered, so a partial update never
// reports untouched columns as changed.
export function diffChanges(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown>,
  specs: FieldSpec[],
): AuditChange[] {
  const changes: AuditChange[] = [];
  for (const spec of specs) {
    if (!(spec.key in after)) continue;
    const render = spec.render ?? auditValueToString;
    const oldValue = render(before ? before[spec.key] : undefined);
    const newValue = render(after[spec.key]);
    if (oldValue !== newValue) {
      changes.push({ field: spec.label, oldValue, newValue });
    }
  }
  return changes;
}

async function writeEntries(entries: InsertAuditLog[]): Promise<void> {
  if (entries.length === 0) return;
  try {
    await db.insert(auditLogTable).values(entries);
  } catch (err) {
    // Never fail the underlying operation because audit logging failed.
    logger.error({ err }, "Audit logging error");
  }
}

export async function recordCreate(
  actor: AuditActor,
  entityType: AuditEntityType,
  entityId: string | null,
  entityLabel: string | null,
  summary?: string | null,
): Promise<void> {
  await writeEntries([
    {
      entityType,
      entityId,
      entityLabel,
      action: "create",
      field: null,
      oldValue: null,
      newValue: summary ?? entityLabel ?? null,
      changedBy: actor.id,
      changedByName: actor.name,
    },
  ]);
}

export async function recordDelete(
  actor: AuditActor,
  entityType: AuditEntityType,
  entityId: string | null,
  entityLabel: string | null,
  summary?: string | null,
): Promise<void> {
  await writeEntries([
    {
      entityType,
      entityId,
      entityLabel,
      action: "delete",
      field: null,
      oldValue: summary ?? entityLabel ?? null,
      newValue: null,
      changedBy: actor.id,
      changedByName: actor.name,
    },
  ]);
}

export async function recordUpdate(
  actor: AuditActor,
  entityType: AuditEntityType,
  entityId: string | null,
  entityLabel: string | null,
  changes: AuditChange[],
): Promise<void> {
  if (changes.length === 0) return;
  await writeEntries(
    changes.map((c) => ({
      entityType,
      entityId,
      entityLabel,
      action: "update" as const,
      field: c.field,
      oldValue: c.oldValue,
      newValue: c.newValue,
      changedBy: actor.id,
      changedByName: actor.name,
    })),
  );
}
