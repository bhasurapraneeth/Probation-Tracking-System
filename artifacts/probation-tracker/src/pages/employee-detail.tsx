import { useState } from "react";
import {
  useGetEmployee,
  useGetEmployeeTasks,
  useCreateTask,
  useUpdateTask,
  useDeleteTask,
  useUpdateEmployee,
  useListUsers,
  useGetEmployeeAudit,
  exportEmployeeExcel,
  applyTaskTemplate,
  useCreateTaskDeletionRequest,
  useListTaskDeletionRequests,
  getListTaskDeletionRequestsQueryKey,
  getGetEmployeeQueryKey,
  getGetEmployeeTasksQueryKey,
  getGetDashboardStatsQueryKey,
} from "@workspace/api-client-react";
import { useMutation } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { format, addMonths, parseISO, differenceInMonths } from "date-fns";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/status-badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from "@/components/ui/accordion";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import {
  Download,
  Plus,
  Save,
  Calendar,
  Building,
  User as UserIcon,
  Loader2,
  Pencil,
  Trash2,
  TrendingUp,
  ClipboardCheck,
  Sparkles,
  AlertTriangle,
  History,
  ArrowRight,
} from "lucide-react";
import { z } from "zod";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MultiSelect } from "@/components/ui/multi-select";
import { TaskAttachments } from "@/components/task-attachments";

const TRAINING_TECHNIQUE_OPTIONS = [
  "Presentations",
  "Practical Sessions",
  "Reports",
  "Physical Activities",
  "Self-Study",
].map((o) => ({ label: o, value: o }));

// Evaluation Technique mirrors the Training Technique options.
const EVALUATION_TECHNIQUE_OPTIONS = TRAINING_TECHNIQUE_OPTIONS;

const DEFAULT_TASK_TEMPLATE: { monthNumber: number; taskName: string; isScored: boolean }[] = [
  { monthNumber: 1, taskName: "Excel", isScored: true },
  { monthNumber: 1, taskName: "HRIS", isScored: false },
  { monthNumber: 2, taskName: "Finance Visit", isScored: false },
  { monthNumber: 2, taskName: "SOMT Visit", isScored: false },
  { monthNumber: 2, taskName: "SCMT Visit", isScored: false },
  { monthNumber: 2, taskName: "Stores Visit", isScored: false },
  { monthNumber: 2, taskName: "Workshop Visit", isScored: false },
  { monthNumber: 2, taskName: "SOMT Process", isScored: false },
  { monthNumber: 2, taskName: "SCMT Process", isScored: false },
  { monthNumber: 4, taskName: "Sales Field Visit", isScored: false },
  { monthNumber: 5, taskName: "ASSD", isScored: false },
  { monthNumber: 5, taskName: "ASSD Field Visit", isScored: false },
];

function calcMonthDueDate(startDate: string, month: number): Date {
  return addMonths(parseISO(startDate), month);
}

function calcMonthDueDateStr(startDate: string, month: number): string {
  return format(calcMonthDueDate(startDate, month), "yyyy-MM-dd");
}

function effectiveStatus(task: any, _startDate: string): "pending" | "submitted" | "overdue" {
  if (task.status === "submitted") return "submitted";
  // Use the task's stored due date (source of truth shared with the reminder
  // job and the dashboard), not a recompute from the probation start date.
  const dueDate = parseISO(task.dueDate);
  dueDate.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return dueDate < today ? "overdue" : "pending";
}

function calcAvgMarks(tasks: any[]): number | null {
  const withMarks = tasks.filter((t) => t.isScored !== false && t.marks !== null && t.marks !== undefined);
  if (withMarks.length === 0) return null;
  return Math.round(withMarks.reduce((sum, t) => sum + t.marks, 0) / withMarks.length);
}

function canUserEditTask(task: any, user: any): boolean {
  if (!user) return false;
  if (user.role === "hr_admin") return true;
  if (user.role === "supervisor") return task.assigneeRole === "supervisor";
  if (user.role === "trainer") return task.assigneeRole === "trainer" && task.assigneeUserId === user.id;
  return false;
}

const taskSchema = z.object({
  taskName: z.string().min(1, "Required"),
  description: z.string().optional(),
  monthNumber: z.coerce.number().min(1).max(6),
  assigneeUserId: z.string().optional(),
  resourcePersonId: z.string().optional(),
  evaluationTechniques: z.array(z.string()).default([]),
  trainingTechniques: z.array(z.string()).default([]),
  isScored: z.boolean().default(true),
});

const editTaskSchema = z.object({
  taskName: z.string().min(1, "Required"),
  description: z.string().optional(),
  assigneeUserId: z.string().optional(),
  resourcePersonId: z.string().optional(),
  evaluationTechniques: z.array(z.string()).default([]),
  trainingTechniques: z.array(z.string()).default([]),
  isScored: z.boolean().default(true),
});

export default function EmployeeDetail({ id }: { id: string }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const isAdmin = user?.role === "hr_admin";
  const isSupervisor = user?.role === "supervisor";
  const isTrainer = user?.role === "trainer";

  const { data: emp, isLoading: empLoading } = useGetEmployee(id);
  const { data: taskGroups, isLoading: tasksLoading } = useGetEmployeeTasks(id);
  const { data: allUsers } = useListUsers({ query: { enabled: isAdmin || isSupervisor } });
  // Requesters (supervisors/trainers) see their own pending deletion requests so
  // the UI can mark which tasks already have one outstanding and disable re-asking.
  const { data: myDeletionRequests } = useListTaskDeletionRequests(
    { status: "pending" },
    {
      query: {
        enabled: isSupervisor || isTrainer,
        queryKey: getListTaskDeletionRequestsQueryKey({ status: "pending" }),
      },
    },
  );
  const pendingDeletionTaskIds = new Set(
    (myDeletionRequests || []).map((r: any) => r.taskId).filter(Boolean),
  );
  const trainers = (allUsers || []).filter((u: any) => u.role === "trainer");
  const supervisors = (allUsers || []).filter((u: any) => u.role === "supervisor");
  // Resource Person can be any Supervisor or Trainer (informational only).
  const assignableUsers = [...supervisors, ...trainers];
  // Evaluator scoping: HR admins may pick any supervisor or trainer. A
  // supervisor may only set the evaluator to themselves (the employee's own
  // supervisor) or to a trainer — never another supervisor, since marking is
  // keyed to the employee's supervisor.
  const evaluatorOptions = isSupervisor
    ? [...supervisors.filter((u: any) => u.id === user?.id), ...trainers]
    : assignableUsers;

  const [isTaskModalOpen, setTaskModalOpen] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<number>(1);
  const [isTemplateModalOpen, setTemplateModalOpen] = useState(false);

  const applyTemplateMutation = useMutation({
    mutationFn: (tasks: { monthNumber: number; taskName: string; dueDate: string; isScored: boolean }[]) =>
      applyTaskTemplate(id, tasks),
    onSuccess: (result) => {
      queryClient.invalidateQueries({
        queryKey: getGetEmployeeTasksQueryKey(id),
      });
      toast({ title: `Template applied — ${result.created} tasks added` });
      setTemplateModalOpen(false);
    },
    onError: () =>
      toast({ title: "Failed to apply template", variant: "destructive" }),
  });

  const updateEmpMutation = useUpdateEmployee({
    mutation: {
      onSuccess: (data) => {
        queryClient.invalidateQueries({ queryKey: getGetEmployeeQueryKey(id) });
        queryClient.invalidateQueries({
          queryKey: getGetDashboardStatsQueryKey(),
        });
        toast({ title: "Updated" });
      },
    },
  });

  const createTaskMutation = useCreateTask({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: getGetEmployeeTasksQueryKey(id),
        });
        toast({ title: "Task added" });
        setTaskModalOpen(false);
      },
    },
  });

  const { register, handleSubmit, reset, control } = useForm<
    z.infer<typeof taskSchema>
  >({
    resolver: zodResolver(taskSchema),
  });

  const onTaskSubmit = (data: z.infer<typeof taskSchema>) => {
    const dueDate = emp
      ? calcMonthDueDateStr(emp.probationStartDate, data.monthNumber)
      : "";
    createTaskMutation.mutate({ id, data: { ...data, dueDate } });
  };

  const openTaskModal = (month: number) => {
    setSelectedMonth(month);
    reset({ monthNumber: month, evaluationTechniques: [], trainingTechniques: [] });
    setTaskModalOpen(true);
  };

  const handleExport = async () => {
    if (!emp) return;
    try {
      const blob = await exportEmployeeExcel(emp.id);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${emp.empNumber}-probation.xlsx`;
      a.click();
    } catch {
      toast({ title: "Export Failed", variant: "destructive" });
    }
  };

  if (empLoading)
    return (
      <div className="flex justify-center p-12">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  if (!emp) return <div>Employee not found</div>;

  const allTasks = (taskGroups ?? []).flatMap((g) => g.tasks ?? []);
  const overallAvg = calcAvgMarks(allTasks);

  return (
    <div className="space-y-8 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <h1 className="text-3xl font-bold text-foreground flex items-center gap-3">
          Employee Evaluation
          <StatusBadge status={emp.status} className="ml-2 text-sm" />
        </h1>
        <div className="flex gap-3">
          <Button variant="outline" onClick={handleExport}>
            <Download className="w-4 h-4 mr-2" /> Export
          </Button>
          {isAdmin && (
            <select
              className="h-10 rounded-md border border-input bg-background px-3 text-sm font-medium focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
              value={emp.status}
              onChange={(e) =>
                updateEmpMutation.mutate({
                  id,
                  data: { status: e.target.value as any },
                })
              }
              disabled={updateEmpMutation.isPending}
            >
              <option value="active">Set Active</option>
              <option value="confirmed">Set Confirmed</option>
              <option value="extended">Set Extended</option>
              <option value="terminated">Set Terminated</option>
            </select>
          )}
        </div>
      </div>

      <Card className="border-border shadow-md bg-gradient-to-br from-white to-slate-50">
        <CardContent className="p-8">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-8">
            <div>
              <p className="text-sm font-medium text-muted-foreground flex items-center gap-2 mb-1">
                <UserIcon className="w-4 h-4" /> Name & ID
              </p>
              <p className="font-semibold text-foreground text-lg">
                {emp.empName}
              </p>
              <p className="text-sm text-slate-500">{emp.empNumber}</p>
            </div>
            <div>
              <p className="text-sm font-medium text-muted-foreground flex items-center gap-2 mb-1">
                <Building className="w-4 h-4" /> Role
              </p>
              <p className="font-semibold text-foreground text-lg">
                {emp.position}
              </p>
              <p className="text-sm text-slate-500">{emp.department}</p>
            </div>
            <div>
              <p className="text-sm font-medium text-muted-foreground flex items-center gap-2 mb-1">
                <UserIcon className="w-4 h-4" /> Supervisor
              </p>
              <p className="font-semibold text-foreground text-lg">
                {emp.supervisorName || "N/A"}
              </p>
            </div>
            <div>
              <p className="text-sm font-medium text-muted-foreground flex items-center gap-2 mb-1">
                <Calendar className="w-4 h-4" /> Joining Date
              </p>
              <p className="font-semibold text-foreground text-lg">
                {format(parseISO(emp.probationStartDate), "MMM dd, yyyy")}
              </p>
            </div>
            <div>
              <p className="text-sm font-medium text-muted-foreground flex items-center gap-2 mb-1">
                <Calendar className="w-4 h-4" /> Tenure
              </p>
              <p className="font-semibold text-foreground text-lg">
                {(() => {
                  const start = parseISO(emp.probationStartDate);
                  const now = new Date();
                  if (start > now) return "Not started";
                  return `Month ${differenceInMonths(now, start) + 1}`;
                })()}
              </p>
            </div>
            <div>
              <p className="text-sm font-medium text-muted-foreground flex items-center gap-2 mb-1">
                <TrendingUp className="w-4 h-4" /> Overall Average
              </p>
              <p className="font-semibold text-foreground text-lg">
                {overallAvg !== null ? (
                  <span>{overallAvg}/100</span>
                ) : (
                  <span className="text-slate-400 italic">No marks yet</span>
                )}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Pre-Confirmation Meeting — managed separately from the monthly evaluations */}
      <Card className="overflow-hidden">
        <CardContent className="p-6">
          <h2 className="text-2xl font-bold text-foreground mb-4">Pre-Confirmation Meeting</h2>
          <div className={`flex items-center justify-between p-4 rounded-xl border-2 ${
            emp.preConfirmationMeetingHeld
              ? "bg-emerald-50 border-emerald-200"
              : "bg-amber-50 border-amber-200"
          }`}>
            <div className="flex items-center gap-3">
              <ClipboardCheck className={`w-5 h-5 ${emp.preConfirmationMeetingHeld ? "text-emerald-600" : "text-amber-500"}`} />
              <div>
                <p className="font-semibold text-foreground text-sm">Probation Pre-Confirmation Meeting</p>
                <p className="text-xs text-muted-foreground">Required within the 3rd month of probation</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className={`text-xs font-bold px-3 py-1 rounded-full ${
                emp.preConfirmationMeetingHeld
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-amber-100 text-amber-700"
              }`}>
                {emp.preConfirmationMeetingHeld ? "Held" : "Not Held"}
              </span>
              {isAdmin && (
                <Button
                  size="sm"
                  variant="outline"
                  className={`h-8 text-xs font-semibold ${
                    emp.preConfirmationMeetingHeld
                      ? "border-rose-300 text-rose-600 hover:bg-rose-50"
                      : "border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                  }`}
                  disabled={updateEmpMutation.isPending}
                  onClick={() =>
                    updateEmpMutation.mutate({
                      id,
                      data: { preConfirmationMeetingHeld: !emp.preConfirmationMeetingHeld },
                    })
                  }
                >
                  {updateEmpMutation.isPending ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : emp.preConfirmationMeetingHeld ? (
                    "Mark as Not Held"
                  ) : (
                    "Mark as Held"
                  )}
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Confirmation Meeting — held after the 6-month probation period, managed separately */}
      <Card className="overflow-hidden">
        <CardContent className="p-6">
          <h2 className="text-2xl font-bold text-foreground mb-4">Confirmation Meeting</h2>
          <div className={`flex items-center justify-between p-4 rounded-xl border-2 ${
            emp.confirmationMeetingHeld
              ? "bg-emerald-50 border-emerald-200"
              : "bg-amber-50 border-amber-200"
          }`}>
            <div className="flex items-center gap-3">
              <ClipboardCheck className={`w-5 h-5 ${emp.confirmationMeetingHeld ? "text-emerald-600" : "text-amber-500"}`} />
              <div>
                <p className="font-semibold text-foreground text-sm">Probation Confirmation Meeting</p>
                <p className="text-xs text-muted-foreground">Held after the 6-month probation period</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className={`text-xs font-bold px-3 py-1 rounded-full ${
                emp.confirmationMeetingHeld
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-amber-100 text-amber-700"
              }`}>
                {emp.confirmationMeetingHeld ? "Held" : "Not Held"}
              </span>
              {isAdmin && (
                <Button
                  size="sm"
                  variant="outline"
                  className={`h-8 text-xs font-semibold ${
                    emp.confirmationMeetingHeld
                      ? "border-rose-300 text-rose-600 hover:bg-rose-50"
                      : "border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                  }`}
                  disabled={updateEmpMutation.isPending}
                  onClick={() =>
                    updateEmpMutation.mutate({
                      id,
                      data: { confirmationMeetingHeld: !emp.confirmationMeetingHeld },
                    })
                  }
                >
                  {updateEmpMutation.isPending ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : emp.confirmationMeetingHeld ? (
                    "Mark as Not Held"
                  ) : (
                    "Mark as Held"
                  )}
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h2 className="text-2xl font-bold text-foreground">6-Month Roadmap</h2>
          {isAdmin && (
            <Button
              variant="outline"
              onClick={() => setTemplateModalOpen(true)}
              className="border-violet-300 text-violet-700 hover:bg-violet-50 hover:text-violet-800"
            >
              <Sparkles className="w-4 h-4 mr-2" />
              Apply Task Template
            </Button>
          )}
        </div>
        {tasksLoading ? (
          <Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" />
        ) : (
          <>
            <Accordion
              type="multiple"
              className="space-y-4"
              defaultValue={["month-1"]}
            >
              {[1, 2, 3, 4, 5, 6].map((m) => {
                const group = taskGroups?.find((g) => g.monthNumber === m);
                const tasks = group?.tasks || [];
                const isCompleted =
                  tasks.length > 0 &&
                  tasks.every((t) => effectiveStatus(t, emp.probationStartDate) === "submitted");
                const hasOverdue =
                  tasks.some((t) => effectiveStatus(t, emp.probationStartDate) === "overdue");
                const avgMarks = calcAvgMarks(tasks);
                const monthDueDate = calcMonthDueDate(emp.probationStartDate, m);

                return (
                  <AccordionItem
                    key={m}
                    value={`month-${m}`}
                    className="border rounded-xl bg-card overflow-hidden shadow-sm"
                  >
                    <AccordionTrigger className="px-6 py-4 hover:no-underline hover:bg-slate-50/50 data-[state=open]:bg-slate-50/80 transition-colors">
                      <div className="flex items-center justify-between w-full pr-4">
                        <div className="flex items-center gap-3 flex-wrap">
                          <span className="font-display font-bold text-lg">
                            Month {m}
                          </span>
                          {isCompleted && (
                            <span className="bg-emerald-100 text-emerald-700 text-xs px-2 py-0.5 rounded-full font-bold">
                              COMPLETED
                            </span>
                          )}
                          {!isCompleted && hasOverdue && (
                            <span className="bg-rose-100 text-rose-700 text-xs px-2 py-0.5 rounded-full font-bold">
                              OVERDUE
                            </span>
                          )}
                          <span className="flex items-center gap-1 text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                            <Calendar className="w-3 h-3" />
                            Due {format(monthDueDate, "MMM dd, yyyy")}
                          </span>
                          {avgMarks !== null && (
                            <span className={`flex items-center gap-1 text-xs font-semibold border px-2 py-0.5 rounded-full ${
                              avgMarks >= 70
                                ? "text-emerald-700 bg-emerald-50 border-emerald-100"
                                : "text-rose-700 bg-rose-50 border-rose-100"
                            }`}>
                              <TrendingUp className="w-3 h-3" />
                              Avg {avgMarks}/100
                            </span>
                          )}
                        </div>
                        <span className="text-sm font-medium text-muted-foreground">
                          {tasks.length} tasks
                        </span>
                      </div>
                    </AccordionTrigger>
                    <AccordionContent className="px-6 pb-6 pt-2">
                      <div className="space-y-4">
                        {tasks.length === 0 ? (
                          <p className="text-muted-foreground text-center py-6 bg-slate-50 rounded-lg border border-dashed">
                            No tasks assigned for Month {m}
                          </p>
                        ) : (
                          <div className="space-y-3">
                            {tasks.map((task) => (
                              <TaskRow
                                key={task.id}
                                task={task}
                                employeeId={id}
                                employeeName={emp.empName}
                                canEditMarks={canUserEditTask(task, user)}
                                canUpload={isAdmin || canUserEditTask(task, user) || emp.supervisorId === user?.id}
                                currentUserId={user?.id ?? ""}
                                isAdmin={isAdmin}
                                canRequestDeletion={
                                  (isSupervisor && emp.supervisorId === user?.id) ||
                                  (isTrainer && task.assigneeRole === "trainer" && task.assigneeUserId === user?.id)
                                }
                                hasPendingDeletion={pendingDeletionTaskIds.has(task.id)}
                                probationStartDate={emp.probationStartDate}
                                trainers={trainers}
                                supervisors={supervisors}
                              />
                            ))}
                          </div>
                        )}

                        {(isAdmin || isSupervisor) && (
                          <Button
                            variant="outline"
                            className="w-full border-dashed"
                            onClick={() => openTaskModal(m)}
                          >
                            <Plus className="w-4 h-4 mr-2" /> Add Task for Month{" "}
                            {m}
                          </Button>
                        )}
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                );
              })}
            </Accordion>
          </>
        )}
      </div>

      {isAdmin && <EmployeeAuditHistory id={id} />}

      {/* Apply Task Template Modal */}
      <Dialog open={isTemplateModalOpen} onOpenChange={setTemplateModalOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-violet-600" />
              Apply Default Task Template
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              This will add <span className="font-semibold text-foreground">{DEFAULT_TASK_TEMPLATE.length} tasks</span> to {emp.empName}'s 6-Month Roadmap. Due dates are pre-calculated from the probation start date{" "}
              <span className="font-semibold text-foreground">
                ({format(parseISO(emp.probationStartDate), "MMM dd, yyyy")})
              </span>.
            </p>

            {allTasks.length > 0 && (
              <div className="flex items-start gap-3 p-3 rounded-lg bg-amber-50 border border-amber-200">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-semibold text-amber-800">
                    This employee already has {allTasks.length} task{allTasks.length === 1 ? "" : "s"}.
                  </p>
                  <p className="text-amber-700 text-xs mt-1">
                    Applying the template will add these as additional tasks — existing tasks will not be removed or modified.
                  </p>
                </div>
              </div>
            )}

            <div className="space-y-3">
              {[1, 2, 3, 4, 5, 6].map((m) => {
                const monthTasks = DEFAULT_TASK_TEMPLATE.filter(t => t.monthNumber === m);
                const monthDue = calcMonthDueDate(emp.probationStartDate, m);
                return (
                  <div key={m} className="border rounded-xl overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-2 bg-slate-50 border-b">
                      <span className="font-display font-bold text-sm">Month {m}</span>
                      <span className="flex items-center gap-1 text-xs text-slate-500">
                        <Calendar className="w-3 h-3" />
                        Due {format(monthDue, "MMM dd, yyyy")}
                      </span>
                    </div>
                    {monthTasks.length === 0 ? (
                      <p className="px-4 py-2 text-xs text-slate-400 italic">No tasks in template</p>
                    ) : (
                      <ul className="divide-y">
                        {monthTasks.map((t, i) => (
                          <li key={i} className="px-4 py-2 text-sm flex items-center justify-between gap-3">
                            <span className="font-medium text-slate-700">{t.taskName}</span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                                t.isScored
                                  ? "bg-blue-50 text-blue-700 border-blue-200"
                                  : "bg-slate-100 text-slate-600 border-slate-200"
                              }`}>
                                {t.isScored ? "Scored" : "Non-scored"}
                              </span>
                              <span className="text-xs text-slate-400">Supervisor</span>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setTemplateModalOpen(false)}
              disabled={applyTemplateMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() =>
                applyTemplateMutation.mutate(
                  DEFAULT_TASK_TEMPLATE.map(t => ({
                    monthNumber: t.monthNumber,
                    taskName: t.taskName,
                    dueDate: calcMonthDueDateStr(emp.probationStartDate, t.monthNumber),
                    isScored: t.isScored,
                  })),
                )
              }
              disabled={applyTemplateMutation.isPending}
              className="bg-violet-600 hover:bg-violet-700"
            >
              {applyTemplateMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <Sparkles className="w-4 h-4 mr-2" />
                  Apply Template
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Task Modal */}
      <Dialog open={isTaskModalOpen} onOpenChange={setTaskModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Task — Month {selectedMonth}</DialogTitle>
          </DialogHeader>
          {emp && (
            <div className="flex items-center gap-2 text-sm text-slate-500 bg-slate-50 border rounded-lg px-3 py-2">
              <Calendar className="w-4 h-4 text-blue-500" />
              <span>
                Due date:{" "}
                <span className="font-semibold text-slate-700">
                  {format(calcMonthDueDate(emp.probationStartDate, selectedMonth), "MMM dd, yyyy")}
                </span>
                <span className="ml-1 text-xs text-slate-400">(auto-calculated)</span>
              </span>
            </div>
          )}
          <form
            onSubmit={handleSubmit(onTaskSubmit)}
            className="space-y-4 pt-2"
          >
            <input type="hidden" {...register("monthNumber")} />
            <div className="space-y-2">
              <Label>Training Goal</Label>
              <Input
                {...register("taskName")}
                placeholder="Scope of the Training Programme and Objective of the Trainer - Role of the Trainer"
              />
            </div>
            <div className="space-y-2">
              <Label>Training Outcome</Label>
              <Input
                {...register("description")}
                placeholder="Expected outcome of this training task"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Evaluator</Label>
                {evaluatorOptions.length === 0 ? (
                  <div className="flex h-10 w-full items-center rounded-md border border-input bg-muted/40 px-3 text-sm text-muted-foreground">
                    No evaluators available
                  </div>
                ) : (
                  <select
                    {...register("assigneeUserId")}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <option value="">— Select evaluator —</option>
                    {evaluatorOptions.map((u: any) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.role === "trainer" ? "Trainer" : "Supervisor"})
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="space-y-2">
                <Label>Resource Person</Label>
                {assignableUsers.length === 0 && !emp ? (
                  <div className="flex h-10 w-full items-center rounded-md border border-input bg-muted/40 px-3 text-sm text-muted-foreground">
                    No supervisors or trainers available
                  </div>
                ) : (
                  <select
                    {...register("resourcePersonId")}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <option value="">— Select resource person —</option>
                    {assignableUsers.map((u: any) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.role === "trainer" ? "Trainer" : "Supervisor"})
                      </option>
                    ))}
                    {emp && (
                      <option value={emp.id}>
                        {emp.empName} (Employee)
                      </option>
                    )}
                  </select>
                )}
              </div>
              <div className="space-y-2">
                <Label>Evaluation Technique</Label>
                <Controller
                  control={control}
                  name="evaluationTechniques"
                  render={({ field }) => (
                    <MultiSelect
                      options={EVALUATION_TECHNIQUE_OPTIONS}
                      value={field.value ?? []}
                      onChange={field.onChange}
                      placeholder="Select technique(s)"
                    />
                  )}
                />
              </div>
              <div className="space-y-2">
                <Label>Training Technique</Label>
                <Controller
                  control={control}
                  name="trainingTechniques"
                  render={({ field }) => (
                    <MultiSelect
                      options={TRAINING_TECHNIQUE_OPTIONS}
                      value={field.value ?? []}
                      onChange={field.onChange}
                      placeholder="Select technique(s)"
                    />
                  )}
                />
              </div>
            </div>
            <div className="flex items-center gap-3 p-3 bg-slate-50 border rounded-lg">
              <input
                type="checkbox"
                id="isScored-add"
                {...register("isScored")}
                defaultChecked={true}
                className="w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary"
              />
              <Label htmlFor="isScored-add" className="font-normal cursor-pointer flex-1">
                <span className="font-semibold text-slate-700">Scored task</span>
                <span className="block text-xs text-slate-500">When OFF, task is marked as Completed / Not Completed and excluded from averages</span>
              </Label>
            </div>
            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setTaskModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createTaskMutation.isPending}>
                {createTaskMutation.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  "Save Task"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function EmployeeAuditHistory({ id }: { id: string }) {
  const { data: entries, isLoading } = useGetEmployeeAudit(id);

  return (
    <Card className="border-border shadow-sm">
      <CardContent className="p-6">
        <div className="flex items-center gap-2 mb-4">
          <History className="w-5 h-5 text-slate-500" />
          <h3 className="text-lg font-semibold text-foreground">Change History</h3>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="w-5 h-5 animate-spin text-primary" />
          </div>
        ) : !entries || entries.length === 0 ? (
          <p className="text-sm text-muted-foreground italic py-2">
            No changes recorded yet.
          </p>
        ) : (
          <ul className="space-y-3">
            {entries.map((e) => (
              <li
                key={e.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-slate-50 border rounded-lg"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap text-sm">
                    <span className="font-semibold text-slate-700">{e.field}</span>
                    <span className="text-slate-400 line-through truncate max-w-[12rem]">
                      {e.oldValue ?? "—"}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="font-medium text-slate-800 truncate max-w-[12rem]">
                      {e.newValue ?? "—"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    by {e.changedByName ?? "Unknown"}
                  </p>
                </div>
                <span className="text-xs text-slate-400 whitespace-nowrap">
                  {format(parseISO(e.changedAt), "MMM dd, yyyy · HH:mm")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function TaskRow({
  task,
  employeeId,
  employeeName,
  canEditMarks,
  canUpload,
  currentUserId,
  isAdmin,
  canRequestDeletion,
  hasPendingDeletion,
  probationStartDate,
  trainers,
  supervisors,
}: {
  task: any;
  employeeId: string;
  employeeName: string;
  canEditMarks: boolean;
  canUpload: boolean;
  currentUserId: string;
  isAdmin: boolean;
  canRequestDeletion: boolean;
  hasPendingDeletion: boolean;
  probationStartDate: string;
  trainers: any[];
  supervisors: any[];
}) {
  const [marks, setMarks] = useState(task.marks?.toString() || "");
  const [isEditOpen, setEditOpen] = useState(false);
  const [isDeleteOpen, setDeleteOpen] = useState(false);
  const [isRequestDeleteOpen, setRequestDeleteOpen] = useState(false);
  const [deletionReason, setDeletionReason] = useState("");
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const calculatedDueDate = calcMonthDueDate(probationStartDate, task.monthNumber);
  const taskEffectiveStatus = effectiveStatus(task, probationStartDate);

  const invalidate = () =>
    queryClient.invalidateQueries({
      queryKey: getGetEmployeeTasksQueryKey(employeeId),
    });

  const updateMutation = useUpdateTask({
    mutation: {
      onSuccess: () => {
        invalidate();
        toast({ title: "Marks saved" });
      },
      onError: () => toast({ title: "Failed to save", variant: "destructive" }),
    },
  });

  const deleteMutation = useDeleteTask({
    mutation: {
      onSuccess: () => {
        invalidate();
        toast({ title: "Task deleted" });
        setDeleteOpen(false);
      },
      onError: () =>
        toast({ title: "Failed to delete", variant: "destructive" }),
    },
  });

  const requestDeletionMutation = useCreateTaskDeletionRequest({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: getListTaskDeletionRequestsQueryKey({ status: "pending" }),
        });
        toast({ title: "Deletion request sent to HR for approval" });
        setRequestDeleteOpen(false);
        setDeletionReason("");
      },
      onError: () =>
        toast({ title: "Failed to send request", variant: "destructive" }),
    },
  });

  const handleRequestDeletion = () => {
    const reason = deletionReason.trim();
    if (!reason) {
      toast({ title: "Please provide a reason", variant: "destructive" });
      return;
    }
    requestDeletionMutation.mutate({ taskId: task.id, data: { reason } });
  };

  const handleSaveMarks = () => {
    const val = parseInt(marks);
    if (isNaN(val) || val < 0 || val > 100)
      return toast({ title: "Marks must be 0–100", variant: "destructive" });
    updateMutation.mutate({ taskId: task.id, data: { marks: val } });
  };

  const handleSetCompleted = (completed: boolean) => {
    updateMutation.mutate({ taskId: task.id, data: { completed } });
  };

  const isScored = task.isScored !== false;
  const assigneeRoleLabel = task.assigneeRole === "trainer" ? "Trainer" : "Supervisor";
  const assigneeBadgeColor = task.assigneeRole === "trainer"
    ? "bg-violet-100 text-violet-700 border-violet-200"
    : "bg-blue-100 text-blue-700 border-blue-200";
  const evaluationTechniques: string[] = Array.isArray(task.evaluationTechniques) ? task.evaluationTechniques : [];
  const trainingTechniques: string[] = Array.isArray(task.trainingTechniques) ? task.trainingTechniques : [];

  return (
    <>
      <div className={`p-4 bg-white border rounded-xl transition-colors ${
        taskEffectiveStatus === "overdue"
          ? "border-rose-200 hover:border-rose-300 bg-rose-50/30"
          : "hover:border-primary/30"
      }`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 mb-1 flex-wrap">
            <h4 className="font-semibold text-foreground">{task.taskName}</h4>
            <StatusBadge status={taskEffectiveStatus} />
            <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${assigneeBadgeColor}`}>
              Evaluator · {task.assigneeName || assigneeRoleLabel}
            </span>
            {!isScored && (
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                Non-scored
              </span>
            )}
          </div>
          {task.description && (
            <p className="text-sm text-muted-foreground mb-2">
              {task.description}
            </p>
          )}
          <div className="flex items-center text-xs text-slate-500 font-medium">
            <Calendar className="w-3.5 h-3.5 mr-1" />
            Due: {format(parseISO(task.dueDate), "MMM dd, yyyy")}
          </div>
          {(task.resourcePersonName || evaluationTechniques.length > 0 || trainingTechniques.length > 0) && (
            <div className="flex flex-col gap-1 text-xs text-slate-500 mt-2">
              {task.resourcePersonName && (
                <span>
                  <span className="font-semibold text-slate-600">Resource Person:</span> {task.resourcePersonName}
                </span>
              )}
              {evaluationTechniques.length > 0 && (
                <span>
                  <span className="font-semibold text-slate-600">Evaluation Technique:</span> {evaluationTechniques.join(", ")}
                </span>
              )}
              {trainingTechniques.length > 0 && (
                <span>
                  <span className="font-semibold text-slate-600">Training Technique:</span> {trainingTechniques.join(", ")}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {isScored ? (
            <div className="flex flex-col items-end gap-1">
              <div className="flex items-center gap-2 bg-slate-50 p-2 rounded-lg border border-slate-100">
                <Label className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Marks:
                </Label>
                <Input
                  type="number"
                  value={marks}
                  onChange={(e) => setMarks(e.target.value)}
                  disabled={!canEditMarks || updateMutation.isPending}
                  className="w-20 h-9 text-center font-bold"
                  placeholder="0-100"
                  min="0"
                  max="100"
                />
                {canEditMarks && (
                  <Button
                    size="icon"
                    onClick={handleSaveMarks}
                    disabled={
                      updateMutation.isPending || marks === task.marks?.toString()
                    }
                    className="h-9 w-9 shrink-0"
                  >
                    {updateMutation.isPending ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                  </Button>
                )}
              </div>
              {task.markedByName && (
                <span className="text-[11px] text-slate-500 pr-1">
                  Marked by {task.markedByName}
                </span>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-end gap-1">
              <div className="flex items-center gap-2 bg-slate-50 p-2 rounded-lg border border-slate-100">
                <Label className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Status:
                </Label>
                {canEditMarks ? (
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant={task.completed === true ? "default" : "outline"}
                      onClick={() => handleSetCompleted(true)}
                      disabled={updateMutation.isPending}
                      className="h-9"
                    >
                      Completed
                    </Button>
                    <Button
                      size="sm"
                      variant={task.completed === false ? "destructive" : "outline"}
                      onClick={() => handleSetCompleted(false)}
                      disabled={updateMutation.isPending}
                      className="h-9"
                    >
                      Not Completed
                    </Button>
                  </div>
                ) : (
                  <span className={`text-sm font-bold px-3 py-1.5 rounded-md ${
                    task.completed === true ? "bg-emerald-100 text-emerald-700"
                    : task.completed === false ? "bg-rose-100 text-rose-700"
                    : "bg-slate-200 text-slate-500"
                  }`}>
                    {task.completed === true ? "Completed" : task.completed === false ? "Not Completed" : "—"}
                  </span>
                )}
              </div>
              {task.markedByName && (
                <span className="text-[11px] text-slate-500 pr-1">
                  Marked by {task.markedByName}
                </span>
              )}
            </div>
          )}

          {/* Request Deletion — supervisor/trainer (cannot delete directly) */}
          {!isAdmin && canRequestDeletion && (
            hasPendingDeletion ? (
              <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-700 border border-amber-200">
                Deletion pending HR
              </span>
            ) : (
              <Button
                size="icon"
                variant="outline"
                className="h-9 w-9 border-slate-200 hover:border-red-400 hover:text-red-600"
                onClick={() => setRequestDeleteOpen(true)}
                title="Request deletion"
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            )
          )}

          {/* Edit & Delete — HR Admin only */}
          {isAdmin && (
            <div className="flex items-center gap-1">
              <Button
                size="icon"
                variant="outline"
                className="h-9 w-9 border-slate-200 hover:border-blue-400 hover:text-blue-600"
                onClick={() => setEditOpen(true)}
                title="Edit task"
              >
                <Pencil className="w-4 h-4" />
              </Button>
              <Button
                size="icon"
                variant="outline"
                className="h-9 w-9 border-slate-200 hover:border-red-400 hover:text-red-600"
                onClick={() => setDeleteOpen(true)}
                title="Delete task"
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
          )}
        </div>
        </div>
        <TaskAttachments taskId={task.id} canUpload={canUpload} currentUserId={currentUserId} isAdmin={isAdmin} />
      </div>

      {/* Edit Task Modal */}
      <EditTaskModal
        open={isEditOpen}
        onClose={() => setEditOpen(false)}
        task={task}
        employeeId={employeeId}
        employeeName={employeeName}
        calculatedDueDate={format(calculatedDueDate, "MMM dd, yyyy")}
        calculatedDueDateStr={format(calculatedDueDate, "yyyy-MM-dd")}
        trainers={trainers}
        supervisors={supervisors}
      />

      {/* Delete Confirmation */}
      <Dialog open={isDeleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete Task</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground py-2">
            Are you sure you want to delete{" "}
            <span className="font-semibold text-foreground">
              "{task.taskName}"
            </span>
            ? This action cannot be undone.
          </p>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteMutation.mutate({ taskId: task.id })}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                "Delete Task"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Request Deletion (supervisor/trainer → HR approval) */}
      <Dialog open={isRequestDeleteOpen} onOpenChange={setRequestDeleteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Request Task Deletion</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <p className="text-sm text-muted-foreground">
              This sends a request to HR to delete{" "}
              <span className="font-semibold text-foreground">"{task.taskName}"</span>.
              The task is only removed once HR approves.
            </p>
            <div className="space-y-1.5">
              <Label htmlFor={`deletion-reason-${task.id}`}>Reason for deletion</Label>
              <Textarea
                id={`deletion-reason-${task.id}`}
                value={deletionReason}
                onChange={(e) => setDeletionReason(e.target.value)}
                placeholder="Explain why this task should be deleted…"
                rows={4}
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setRequestDeleteOpen(false);
                setDeletionReason("");
              }}
            >
              Cancel
            </Button>
            <Button
              onClick={handleRequestDeletion}
              disabled={requestDeletionMutation.isPending || !deletionReason.trim()}
            >
              {requestDeletionMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                "Send Request"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function EditTaskModal({
  open,
  onClose,
  task,
  employeeId,
  employeeName,
  calculatedDueDate,
  calculatedDueDateStr,
  trainers,
  supervisors,
}: {
  open: boolean;
  onClose: () => void;
  task: any;
  employeeId: string;
  employeeName: string;
  calculatedDueDate: string;
  calculatedDueDateStr: string;
  trainers: any[];
  supervisors: any[];
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Evaluator and Resource Person are both selected from the combined list of
  // all Supervisors and Trainers (Resource Person additionally allows the
  // probation employee).
  const assignableUsers = [...supervisors, ...trainers];

  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<z.infer<typeof editTaskSchema>>({
    resolver: zodResolver(editTaskSchema),
    defaultValues: {
      taskName: task.taskName,
      description: task.description || "",
      assigneeUserId: task.assigneeUserId || "",
      resourcePersonId: task.resourcePersonId || "",
      evaluationTechniques: task.evaluationTechniques || [],
      trainingTechniques: task.trainingTechniques || [],
      isScored: task.isScored !== false,
    },
  });

  const updateMutation = useUpdateTask({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({
          queryKey: getGetEmployeeTasksQueryKey(employeeId),
        });
        toast({ title: "Task updated" });
        onClose();
      },
      onError: () =>
        toast({ title: "Failed to update task", variant: "destructive" }),
    },
  });

  const onSubmit = (data: z.infer<typeof editTaskSchema>) => {
    updateMutation.mutate({
      taskId: task.id,
      data: { ...data, dueDate: calculatedDueDateStr },
    });
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit Task</DialogTitle>
        </DialogHeader>
        <div className="flex items-center gap-2 text-sm text-slate-500 bg-slate-50 border rounded-lg px-3 py-2">
          <Calendar className="w-4 h-4 text-blue-500" />
          <span>
            Due date:{" "}
            <span className="font-semibold text-slate-700">{calculatedDueDate}</span>
            <span className="ml-1 text-xs text-slate-400">(auto-calculated)</span>
          </span>
        </div>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 pt-2">
          <div className="space-y-2">
            <Label>Training Goal</Label>
            <Input
              {...register("taskName")}
              placeholder="Scope of the Training Programme and Objective of the Trainer - Role of the Trainer"
            />
            {errors.taskName && (
              <p className="text-xs text-destructive">
                {errors.taskName.message}
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label>Training Outcome</Label>
            <Input
              {...register("description")}
              placeholder="Expected outcome of this training task"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Evaluator</Label>
              {assignableUsers.length === 0 ? (
                <div className="flex h-10 w-full items-center rounded-md border border-input bg-muted/40 px-3 text-sm text-muted-foreground">
                  No supervisors or trainers available
                </div>
              ) : (
                <select
                  {...register("assigneeUserId")}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <option value="">— Select evaluator —</option>
                  {assignableUsers.map((u: any) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role === "trainer" ? "Trainer" : "Supervisor"})
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="space-y-2">
              <Label>Resource Person</Label>
              <select
                {...register("resourcePersonId")}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary"
              >
                <option value="">— Select resource person —</option>
                {assignableUsers.map((u: any) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.role === "trainer" ? "Trainer" : "Supervisor"})
                  </option>
                ))}
                {employeeId && (
                  <option value={employeeId}>{employeeName} (Employee)</option>
                )}
              </select>
            </div>
            <div className="space-y-2">
              <Label>Evaluation Technique</Label>
              <Controller
                control={control}
                name="evaluationTechniques"
                render={({ field }) => (
                  <MultiSelect
                    options={EVALUATION_TECHNIQUE_OPTIONS}
                    value={field.value ?? []}
                    onChange={field.onChange}
                    placeholder="Select technique(s)"
                  />
                )}
              />
            </div>
            <div className="space-y-2">
              <Label>Training Technique</Label>
              <Controller
                control={control}
                name="trainingTechniques"
                render={({ field }) => (
                  <MultiSelect
                    options={TRAINING_TECHNIQUE_OPTIONS}
                    value={field.value ?? []}
                    onChange={field.onChange}
                    placeholder="Select technique(s)"
                  />
                )}
              />
            </div>
          </div>
          <div className="flex items-center gap-3 p-3 bg-slate-50 border rounded-lg">
            <input
              type="checkbox"
              id={`isScored-edit-${task.id}`}
              {...register("isScored")}
              className="w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary"
            />
            <Label htmlFor={`isScored-edit-${task.id}`} className="font-normal cursor-pointer flex-1">
              <span className="font-semibold text-slate-700">Scored task</span>
              <span className="block text-xs text-slate-500">When OFF, task is marked Completed / Not Completed and excluded from averages</span>
            </Label>
          </div>
          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={updateMutation.isPending}>
              {updateMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                "Save Changes"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
