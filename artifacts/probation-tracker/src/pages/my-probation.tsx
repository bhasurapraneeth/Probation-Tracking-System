import { useAuth } from "@/lib/auth";
import { useListEmployees, useGetEmployeeTasks, exportEmployeeExcel } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { format, addMonths, parseISO } from "date-fns";
import { Calendar, Loader2, Target, CheckCircle2, TrendingUp, ClipboardCheck, AlertCircle, Download } from "lucide-react";
import { TaskAttachments } from "@/components/task-attachments";

function calcMonthDueDate(startDate: string, month: number): Date {
  return addMonths(parseISO(startDate), month);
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

export default function MyProbation() {
  const { user } = useAuth();
  const { toast } = useToast();

  const { data: employees, isLoading: empLoading } = useListEmployees();
  const me = employees?.find(e => e.empName === user?.name || e.empNumber === user?.email);
  
  const { data: taskGroups, isLoading: tasksLoading } = useGetEmployeeTasks(me?.id ?? "", {
    query: { enabled: !!me?.id }
  });

  if (empLoading || (me?.id && tasksLoading)) {
    return <div className="flex justify-center p-12"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;
  }

  if (!me) {
    return (
      <div className="text-center p-12 bg-white rounded-xl border border-dashed border-slate-300">
        <Target className="w-12 h-12 text-slate-300 mx-auto mb-4" />
        <h2 className="text-xl font-bold text-slate-700">No Probation Record Found</h2>
        <p className="text-slate-500 mt-2">Contact HR if you believe this is an error.</p>
      </div>
    );
  }

  // Calculate Progress
  let totalTasks = 0;
  let submittedTasks = 0;
  const allTasks: any[] = [];
  taskGroups?.forEach(g => {
    totalTasks += g.tasks.length;
    submittedTasks += g.tasks.filter(t => t.status === "submitted").length;
    allTasks.push(...g.tasks);
  });
  const progress = totalTasks === 0 ? 0 : Math.round((submittedTasks / totalTasks) * 100);
  const overallAvg = calcAvgMarks(allTasks);

  // Pre-Confirmation Meeting is tracked separately from the monthly evaluations.
  const preConfDueDate = calcMonthDueDate(me.probationStartDate, 3);
  const preConfToday = new Date();
  preConfToday.setHours(0, 0, 0, 0);
  const preConfHeld = !!me.preConfirmationMeetingHeld;
  const preConfOverdue = !preConfHeld && preConfDueDate < preConfToday;

  // Confirmation Meeting is held after the 6-month probation period.
  const confDueDate = calcMonthDueDate(me.probationStartDate, 6);
  const confHeld = !!me.confirmationMeetingHeld;
  const confOverdue = !confHeld && confDueDate < preConfToday;

  const handleExport = async () => {
    try {
      const blob = await exportEmployeeExcel(me.id);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${me.empNumber}-evaluation.xlsx`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      toast({ title: "Export Failed", variant: "destructive" });
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">My Probation Journey</h1>
          <p className="text-muted-foreground mt-1">Track your evaluations and upcoming tasks</p>
        </div>
        <Button variant="outline" onClick={handleExport} className="shrink-0">
          <Download className="w-4 h-4 mr-2" /> Export Evaluation
        </Button>
      </div>

      <Card className="border-border shadow-md overflow-hidden">
        <div className="bg-gradient-to-r from-primary to-primary/80 p-8 text-white relative">
          <div className="relative z-10 flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div>
              <p className="text-primary-foreground/80 font-medium mb-1 uppercase tracking-wider text-sm">Status</p>
              <div className="flex items-center gap-4">
                <h2 className="text-4xl font-display font-bold">{me.status.toUpperCase()}</h2>
              </div>
              <p className="mt-4 text-primary-foreground/90 font-medium">Start Date: {format(new Date(me.probationStartDate), 'MMMM dd, yyyy')}</p>
            </div>
            <div className="w-full md:w-64 bg-white/10 p-4 rounded-xl backdrop-blur-sm border border-white/20">
              <div className="flex justify-between text-sm font-bold mb-2">
                <span>Progress</span>
                <span>{progress}%</span>
              </div>
              <div className="w-full bg-black/20 rounded-full h-3 overflow-hidden">
                <div className="bg-white h-full transition-all duration-1000 ease-out" style={{ width: `${progress}%` }} />
              </div>
              <p className="text-xs text-white/70 mt-2 font-medium">{submittedTasks} of {totalTasks} tasks completed</p>
            </div>
          </div>
        </div>
      </Card>

      {/* Pre-Confirmation Meeting — shown separately from the monthly roadmap */}
      <Card className="overflow-hidden">
        <CardContent className="p-6">
          <h3 className="text-xl font-bold text-foreground mb-4">Pre-Confirmation Meeting</h3>
          <div className={`flex items-start sm:items-center justify-between gap-4 p-4 rounded-xl border-2 ${
            preConfHeld
              ? "bg-emerald-50 border-emerald-200"
              : preConfOverdue
              ? "bg-rose-50 border-rose-200"
              : "bg-amber-50 border-amber-200"
          }`}>
            <div className="flex items-center gap-3">
              {preConfHeld ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              ) : preConfOverdue ? (
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
              ) : (
                <ClipboardCheck className="w-5 h-5 text-amber-500 shrink-0" />
              )}
              <div>
                <p className="font-semibold text-foreground text-sm">Probation Pre-Confirmation Meeting</p>
                <p className="text-xs text-muted-foreground">
                  Required within the 3rd month of probation · Due {format(preConfDueDate, "MMM dd, yyyy")}
                </p>
              </div>
            </div>
            <span className={`text-xs font-bold px-3 py-1 rounded-full shrink-0 ${
              preConfHeld
                ? "bg-emerald-100 text-emerald-700"
                : preConfOverdue
                ? "bg-rose-100 text-rose-700"
                : "bg-amber-100 text-amber-700"
            }`}>
              {preConfHeld ? "Held" : preConfOverdue ? "Overdue" : "Not Held"}
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Confirmation Meeting — held after the 6-month probation period, shown separately */}
      <Card className="overflow-hidden">
        <CardContent className="p-6">
          <h3 className="text-xl font-bold text-foreground mb-4">Confirmation Meeting</h3>
          <div className={`flex items-start sm:items-center justify-between gap-4 p-4 rounded-xl border-2 ${
            confHeld
              ? "bg-emerald-50 border-emerald-200"
              : confOverdue
              ? "bg-rose-50 border-rose-200"
              : "bg-amber-50 border-amber-200"
          }`}>
            <div className="flex items-center gap-3">
              {confHeld ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              ) : confOverdue ? (
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
              ) : (
                <ClipboardCheck className="w-5 h-5 text-amber-500 shrink-0" />
              )}
              <div>
                <p className="font-semibold text-foreground text-sm">Probation Confirmation Meeting</p>
                <p className="text-xs text-muted-foreground">
                  Held after the 6-month probation period · Due {format(confDueDate, "MMM dd, yyyy")}
                </p>
              </div>
            </div>
            <span className={`text-xs font-bold px-3 py-1 rounded-full shrink-0 ${
              confHeld
                ? "bg-emerald-100 text-emerald-700"
                : confOverdue
                ? "bg-rose-100 text-rose-700"
                : "bg-amber-100 text-amber-700"
            }`}>
              {confHeld ? "Held" : confOverdue ? "Overdue" : "Not Held"}
            </span>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <h3 className="text-xl font-bold text-foreground mb-4">Monthly Roadmap</h3>
        <Accordion type="single" collapsible className="space-y-4" defaultValue="month-1">
          {[1, 2, 3, 4, 5, 6].map(m => {
            const group = taskGroups?.find(g => g.monthNumber === m);
            const tasks = group?.tasks || [];
            const monthDueDate = calcMonthDueDate(me.probationStartDate, m);
            const monthAvg = calcAvgMarks(tasks);
            const allSubmitted = tasks.length > 0 && tasks.every(t => effectiveStatus(t, me.probationStartDate) === "submitted");
            const hasOverdue = tasks.some(t => effectiveStatus(t, me.probationStartDate) === "overdue");

            return (
              <AccordionItem key={m} value={`month-${m}`} className="border rounded-xl bg-card shadow-sm">
                <AccordionTrigger className="px-6 py-4 hover:no-underline hover:bg-slate-50 transition-colors">
                  <div className="flex items-center justify-between w-full pr-4 gap-4">
                    <span className="font-display font-bold text-lg flex items-center gap-3">
                      Month {m}
                      {allSubmitted && <CheckCircle2 className="w-5 h-5 text-emerald-500" />}
                      {hasOverdue && (
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-200">
                          Overdue
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-4 text-sm">
                      <div className="hidden sm:flex items-center text-slate-500 font-medium">
                        <Calendar className="w-3.5 h-3.5 mr-1" />
                        Due: {format(monthDueDate, 'MMM dd, yyyy')}
                      </div>
                      <div className="bg-slate-50 border px-3 py-1 rounded-lg text-center min-w-[80px]">
                        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Avg</p>
                        <p className={`text-sm font-display font-black ${
                          monthAvg === null ? "text-primary" : monthAvg >= 70 ? "text-emerald-600" : "text-rose-600"
                        }`}>
                          {monthAvg !== null ? `${monthAvg}/100` : '-'}
                        </p>
                      </div>
                    </div>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="px-6 pb-6">
                  {tasks.length === 0 ? (
                    <p className="text-muted-foreground text-center py-4">No tasks currently assigned.</p>
                  ) : (
                    <div className="space-y-3 pt-2">
                      {tasks.map(task => {
                        const taskStatus = effectiveStatus(task, me.probationStartDate);
                        return (
                          <div key={task.id} className="p-4 bg-slate-50 border rounded-xl">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div>
                              <div className="flex items-center gap-3 mb-1">
                                <h4 className="font-bold text-slate-800">{task.taskName}</h4>
                                <StatusBadge status={taskStatus} />
                              </div>
                              {task.description && <p className="text-sm text-slate-600 mb-2">{task.description}</p>}
                              <div className="flex items-center text-xs text-slate-500 font-medium">
                                <Calendar className="w-3.5 h-3.5 mr-1" />
                                Due: {format(parseISO(task.dueDate), 'MMM dd, yyyy')}
                              </div>
                              {(task.resourcePersonName ||
                                (Array.isArray(task.evaluationTechniques) && task.evaluationTechniques.length > 0) ||
                                (Array.isArray(task.trainingTechniques) && task.trainingTechniques.length > 0)) && (
                                <div className="flex flex-col gap-1 text-xs text-slate-500 mt-2">
                                  {task.resourcePersonName && (
                                    <span>
                                      <span className="font-semibold text-slate-600">Resource Person:</span> {task.resourcePersonName}
                                    </span>
                                  )}
                                  {Array.isArray(task.evaluationTechniques) && task.evaluationTechniques.length > 0 && (
                                    <span>
                                      <span className="font-semibold text-slate-600">Evaluation Technique:</span> {task.evaluationTechniques.join(", ")}
                                    </span>
                                  )}
                                  {Array.isArray(task.trainingTechniques) && task.trainingTechniques.length > 0 && (
                                    <span>
                                      <span className="font-semibold text-slate-600">Training Technique:</span> {task.trainingTechniques.join(", ")}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                            <div className="bg-white px-4 py-2 rounded-lg border shadow-sm text-center shrink-0 min-w-[100px]">
                              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Score</p>
                              <p className={`text-xl font-display font-black ${
                                task.marks === null || task.marks === undefined ? "text-primary" : task.marks >= 70 ? "text-emerald-600" : "text-rose-600"
                              }`}>{task.marks !== null ? `${task.marks}/100` : '-'}</p>
                            </div>
                            </div>
                            <TaskAttachments taskId={task.id} canUpload currentUserId={user?.id ?? ""} isAdmin={false} />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </AccordionContent>
              </AccordionItem>
            );
          })}
        </Accordion>
      </div>

      <Card className="border-border shadow-md">
        <CardContent className="p-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
              <TrendingUp className="w-6 h-6 text-primary" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Overall Average</p>
              <p className="text-sm text-slate-500">Across all evaluated tasks</p>
            </div>
          </div>
          <div className="text-right">
            {overallAvg !== null ? (
              <p className={`text-3xl font-display font-black ${
                overallAvg >= 70 ? "text-emerald-600" : "text-rose-600"
              }`}>{overallAvg}<span className="text-lg text-slate-400">/100</span></p>
            ) : (
              <p className="text-sm text-slate-400 font-medium">No marks yet</p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
