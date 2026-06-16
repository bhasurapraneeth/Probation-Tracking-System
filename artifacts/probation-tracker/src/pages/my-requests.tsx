import { useState } from "react";
import { useListTaskDeletionRequests } from "@workspace/api-client-react";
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
import { FileClock, Loader2 } from "lucide-react";
import { format, parseISO } from "date-fns";

type StatusFilter = "pending" | "approved" | "rejected" | "";

const STATUS_BADGE: Record<string, { variant: "default" | "secondary" | "destructive"; label: string }> = {
  pending: { variant: "secondary", label: "Pending" },
  approved: { variant: "default", label: "Approved" },
  rejected: { variant: "destructive", label: "Rejected" },
};

const selectClass =
  "h-9 rounded-md border border-input bg-background px-3 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-ring";

export default function MyRequestsPage() {
  const [status, setStatus] = useState<StatusFilter>("");

  // The backend scopes this to the logged-in requester's own records.
  const { data: requests, isLoading } = useListTaskDeletionRequests({ status: status || undefined });

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center">
          <FileClock className="w-6 h-6 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-display font-bold text-foreground">My Deletion Requests</h1>
          <p className="text-sm text-muted-foreground">
            Task deletion requests you've submitted and HR's decision on each.
          </p>
        </div>
      </div>

      <Card className="p-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor="status" className="text-sm font-medium text-muted-foreground">
            Status
          </label>
          <select
            id="status"
            className={selectClass}
            value={status}
            onChange={(e) => setStatus(e.target.value as StatusFilter)}
          >
            <option value="">All</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : !requests || requests.length === 0 ? (
          <p className="text-sm text-muted-foreground italic p-8 text-center">
            You haven't submitted any deletion requests{status ? ` with status "${status}"` : ""}.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Task</TableHead>
                <TableHead className="w-[160px]">Employee</TableHead>
                <TableHead className="w-[150px]">Requested</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead className="w-[110px]">Status</TableHead>
                <TableHead>HR decision</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {requests.map((r) => {
                const badge = STATUS_BADGE[r.status] ?? { variant: "secondary" as const, label: r.status };
                return (
                  <TableRow key={r.id}>
                    <TableCell className="text-sm font-medium text-foreground">
                      {r.taskName}
                      <span className="block text-xs text-muted-foreground">Month {r.monthNumber}</span>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">{r.employeeName ?? "—"}</TableCell>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                      {format(parseISO(r.requestedAt), "MMM dd, yyyy · HH:mm")}
                    </TableCell>
                    <TableCell className="text-sm text-slate-700 max-w-[18rem]">
                      <span className="block whitespace-pre-wrap break-words">{r.reason}</span>
                    </TableCell>
                    <TableCell>
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground max-w-[16rem]">
                      {r.status === "pending" ? (
                        <span className="italic">Awaiting HR review</span>
                      ) : (
                        <div className="space-y-0.5">
                          <span className="block text-xs">
                            {r.status === "approved" ? "Approved" : "Rejected"}
                            {r.reviewedByName ? ` by ${r.reviewedByName}` : ""}
                            {r.reviewedAt ? ` · ${format(parseISO(r.reviewedAt), "MMM dd, yyyy")}` : ""}
                          </span>
                          {r.reviewNote && (
                            <span className="block text-slate-700 whitespace-pre-wrap break-words">"{r.reviewNote}"</span>
                          )}
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
