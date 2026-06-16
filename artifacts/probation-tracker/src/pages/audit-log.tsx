import { useState } from "react";
import {
  useGetAuditLog,
  type AuditAction,
  type AuditEntityType,
} from "@workspace/api-client-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { History, Loader2, ArrowRight } from "lucide-react";
import { format, parseISO } from "date-fns";

const ENTITY_LABELS: Record<AuditEntityType, string> = {
  employee: "Employee",
  user: "User",
  task: "Task",
  settings: "Settings",
};

const ACTION_VARIANTS: Record<AuditAction, "default" | "secondary" | "destructive"> = {
  create: "default",
  update: "secondary",
  delete: "destructive",
};

const selectClass =
  "h-9 rounded-md border border-input bg-background px-3 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-ring";

export default function AuditLogPage() {
  const [entityType, setEntityType] = useState<AuditEntityType | "">("");
  const [action, setAction] = useState<AuditAction | "">("");

  const { data: entries, isLoading } = useGetAuditLog({
    entityType: entityType || undefined,
    action: action || undefined,
    limit: 200,
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center">
          <History className="w-6 h-6 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-display font-bold text-foreground">Audit Log</h1>
          <p className="text-sm text-muted-foreground">
            Every create, edit, and delete across the system, newest first.
          </p>
        </div>
      </div>

      <Card className="p-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor="entityType" className="text-sm font-medium text-muted-foreground">
            Type
          </label>
          <select
            id="entityType"
            className={selectClass}
            value={entityType}
            onChange={(e) => setEntityType(e.target.value as AuditEntityType | "")}
          >
            <option value="">All types</option>
            <option value="employee">Employees</option>
            <option value="user">Users</option>
            <option value="task">Tasks</option>
            <option value="settings">Settings</option>
          </select>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="action" className="text-sm font-medium text-muted-foreground">
            Action
          </label>
          <select
            id="action"
            className={selectClass}
            value={action}
            onChange={(e) => setAction(e.target.value as AuditAction | "")}
          >
            <option value="">All actions</option>
            <option value="create">Created</option>
            <option value="update">Updated</option>
            <option value="delete">Deleted</option>
          </select>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : !entries || entries.length === 0 ? (
          <p className="text-sm text-muted-foreground italic p-8 text-center">
            No activity recorded yet.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[160px]">When</TableHead>
                <TableHead className="w-[100px]">Action</TableHead>
                <TableHead className="w-[100px]">Type</TableHead>
                <TableHead>Record</TableHead>
                <TableHead>Change</TableHead>
                <TableHead className="w-[160px]">By</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                    {format(parseISO(e.changedAt), "MMM dd, yyyy · HH:mm")}
                  </TableCell>
                  <TableCell>
                    <Badge variant={ACTION_VARIANTS[e.action]} className="capitalize">
                      {e.action}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {ENTITY_LABELS[e.entityType] ?? e.entityType}
                  </TableCell>
                  <TableCell className="text-sm font-medium text-foreground">
                    {e.entityLabel ?? "—"}
                  </TableCell>
                  <TableCell className="text-sm">
                    {e.action === "update" ? (
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-slate-700">{e.field}</span>
                        <span className="text-slate-400 line-through truncate max-w-[10rem]">
                          {e.oldValue ?? "—"}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="text-slate-800 truncate max-w-[10rem]">
                          {e.newValue ?? "—"}
                        </span>
                      </div>
                    ) : (
                      <span className="text-muted-foreground truncate block max-w-[20rem]">
                        {e.action === "create" ? e.newValue : e.oldValue}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {e.changedByName ?? "Unknown"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
