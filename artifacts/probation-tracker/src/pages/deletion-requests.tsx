import { useState } from "react";
import {
  useListTaskDeletionRequests,
  useApproveTaskDeletionRequest,
  useRejectTaskDeletionRequest,
  getListTaskDeletionRequestsQueryKey,
  getGetPendingDeletionRequestCountQueryKey,
  type TaskDeletionRequest,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { Trash2, Loader2 } from "lucide-react";
import { format, parseISO } from "date-fns";

type StatusFilter = "pending" | "approved" | "rejected" | "";

const STATUS_BADGE: Record<string, { variant: "default" | "secondary" | "destructive"; label: string }> = {
  pending: { variant: "secondary", label: "Pending" },
  approved: { variant: "default", label: "Approved" },
  rejected: { variant: "destructive", label: "Rejected" },
};

const selectClass =
  "h-9 rounded-md border border-input bg-background px-3 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-ring";

export default function DeletionRequestsPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<StatusFilter>("pending");

  // The action being confirmed in the dialog (approve deletes the task).
  const [review, setReview] = useState<{ request: TaskDeletionRequest; action: "approve" | "reject" } | null>(null);
  const [note, setNote] = useState("");

  const { data: requests, isLoading } = useListTaskDeletionRequests({ status: status || undefined });

  const refresh = () => {
    // A decision changes the list, the pending badge, and (on approve) the
    // task data the rest of the app shows — refetch broadly.
    queryClient.invalidateQueries({ queryKey: getListTaskDeletionRequestsQueryKey({ status: status || undefined }) });
    queryClient.invalidateQueries({ queryKey: getGetPendingDeletionRequestCountQueryKey() });
    queryClient.invalidateQueries();
  };

  const approveMutation = useApproveTaskDeletionRequest({
    mutation: {
      onSuccess: () => {
        refresh();
        toast({ title: "Request approved — task deleted" });
        setReview(null);
        setNote("");
      },
      onError: () => toast({ title: "Failed to approve request", variant: "destructive" }),
    },
  });

  const rejectMutation = useRejectTaskDeletionRequest({
    mutation: {
      onSuccess: () => {
        refresh();
        toast({ title: "Request rejected — task kept" });
        setReview(null);
        setNote("");
      },
      onError: () => toast({ title: "Failed to reject request", variant: "destructive" }),
    },
  });

  const submitReview = () => {
    if (!review) return;
    const data = { reviewNote: note.trim() || null };
    if (review.action === "approve") {
      approveMutation.mutate({ id: review.request.id, data });
    } else {
      rejectMutation.mutate({ id: review.request.id, data });
    }
  };

  const isSubmitting = approveMutation.isPending || rejectMutation.isPending;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center">
          <Trash2 className="w-6 h-6 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-display font-bold text-foreground">Task Deletion Requests</h1>
          <p className="text-sm text-muted-foreground">
            Supervisor and trainer requests to delete tasks. Approving removes the task; rejecting keeps it.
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
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="">All</option>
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
            No deletion requests{status ? ` with status "${status}"` : ""}.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Task</TableHead>
                <TableHead className="w-[160px]">Employee</TableHead>
                <TableHead className="w-[160px]">Requested by</TableHead>
                <TableHead className="w-[150px]">Requested</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead className="w-[110px]">Status</TableHead>
                <TableHead className="w-[170px] text-right">Action</TableHead>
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
                    <TableCell className="text-sm text-muted-foreground">{r.requestedByName ?? "—"}</TableCell>
                    <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                      {format(parseISO(r.requestedAt), "MMM dd, yyyy · HH:mm")}
                    </TableCell>
                    <TableCell className="text-sm text-slate-700 max-w-[20rem]">
                      <span className="block whitespace-pre-wrap break-words">{r.reason}</span>
                      {r.status !== "pending" && (r.reviewNote || r.reviewedByName) && (
                        <span className="block mt-1 text-xs text-muted-foreground">
                          {r.reviewedByName ? `Reviewed by ${r.reviewedByName}` : ""}
                          {r.reviewNote ? ` — "${r.reviewNote}"` : ""}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {r.status === "pending" ? (
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 border-slate-200 hover:border-emerald-400 hover:text-emerald-600"
                            onClick={() => { setReview({ request: r, action: "approve" }); setNote(""); }}
                          >
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 border-slate-200 hover:border-red-400 hover:text-red-600"
                            onClick={() => { setReview({ request: r, action: "reject" }); setNote(""); }}
                          >
                            Reject
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {r.reviewedAt ? format(parseISO(r.reviewedAt), "MMM dd, yyyy") : "—"}
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Card>

      {/* Approve / Reject confirmation */}
      <Dialog open={!!review} onOpenChange={(open) => { if (!open) { setReview(null); setNote(""); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {review?.action === "approve" ? "Approve Deletion Request" : "Reject Deletion Request"}
            </DialogTitle>
          </DialogHeader>
          {review && (
            <div className="space-y-3 py-2">
              <p className="text-sm text-muted-foreground">
                {review.action === "approve" ? (
                  <>
                    Approving will permanently delete{" "}
                    <span className="font-semibold text-foreground">"{review.request.taskName}"</span>{" "}
                    (Month {review.request.monthNumber}) for {review.request.employeeName ?? "this employee"}. This cannot be undone.
                  </>
                ) : (
                  <>
                    Rejecting keeps{" "}
                    <span className="font-semibold text-foreground">"{review.request.taskName}"</span>{" "}
                    unchanged. You can leave a note explaining the decision.
                  </>
                )}
              </p>
              <div className="rounded-md bg-slate-50 border border-slate-100 p-3 text-sm">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Requester's reason</span>
                <p className="mt-1 text-slate-700 whitespace-pre-wrap break-words">{review.request.reason}</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="review-note">Note {review.action === "reject" ? "(optional)" : "(optional)"}</Label>
                <Textarea
                  id="review-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Add an optional note for the record…"
                  rows={3}
                />
              </div>
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => { setReview(null); setNote(""); }}>
              Cancel
            </Button>
            <Button
              variant={review?.action === "approve" ? "destructive" : "default"}
              onClick={submitReview}
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : review?.action === "approve" ? (
                "Approve & Delete"
              ) : (
                "Reject Request"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
