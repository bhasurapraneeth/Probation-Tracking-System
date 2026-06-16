import { useState } from "react";
import { Link } from "wouter";
import { useAuth } from "@/lib/auth";
import {
  useGetDashboardStats,
  useListEmployees,
  useUpdateEmployee,
  useDeleteEmployee,
  useListUsers,
  useGetTasksByEmployees,
  exportAllExcel,
  getListEmployeesQueryKey,
  getGetDashboardStatsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { StatusBadge } from "@/components/status-badge";
import { format, differenceInMonths } from "date-fns";
import { Users, AlertCircle, CalendarCheck, CheckCircle2, CalendarClock, Search, Download, ChevronRight, ClipboardX, Clock, Pencil, Trash2, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

const PERSONAL_GRADES = [
  "JUNIOR MANAGEMENT",
  "EXECUTIVE",
  "FM AND STATION",
  "SENIOR EXECUTIVE",
] as const;

const TASK_TEMPLATE_COLUMNS: { monthNumber: number; taskName: string }[] = [
  { monthNumber: 1, taskName: "Excel" },
  { monthNumber: 1, taskName: "HRIS" },
  { monthNumber: 2, taskName: "Finance Visit" },
  { monthNumber: 2, taskName: "SOMT Visit" },
  { monthNumber: 2, taskName: "SCMT Visit" },
  { monthNumber: 2, taskName: "Stores Visit" },
  { monthNumber: 2, taskName: "Workshop Visit" },
  { monthNumber: 2, taskName: "SOMT Process" },
  { monthNumber: 2, taskName: "SCMT Process" },
  { monthNumber: 4, taskName: "Sales Field Visit" },
  { monthNumber: 5, taskName: "ASSD" },
  { monthNumber: 5, taskName: "ASSD Field Visit" },
];

const MONTH_HEADER_COLOR: Record<number, string> = {
  1: "bg-blue-50 text-blue-700",
  2: "bg-emerald-50 text-emerald-700",
  3: "bg-amber-50 text-amber-700",
  4: "bg-violet-50 text-violet-700",
  5: "bg-rose-50 text-rose-700",
  6: "bg-slate-100 text-slate-700",
};

export default function Dashboard() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [editEmp, setEditEmp] = useState<any | null>(null);
  const [deleteEmp, setDeleteEmp] = useState<any | null>(null);

  const isSupervisor = user?.role === "supervisor";
  const isTrainer = user?.role === "trainer";
  const isAdmin = user?.role === "hr_admin";

  const { data: stats } = useGetDashboardStats();
  const { data: employees, isLoading } = useListEmployees({
    supervisorId: isSupervisor ? user?.id : undefined
  });
  const { data: allUsers } = useListUsers({ query: { enabled: isAdmin } });
  const supervisors = (allUsers || []).filter((u: any) => u.role === "supervisor" || u.role === "hr_admin");
  const employeeUsers = (allUsers || []).filter((u: any) => u.role === "employee");

  const { data: allTasks } = useGetTasksByEmployees();
  // taskMap: employeeId -> "monthNumber|taskName" -> task
  const taskMap = new Map<string, Map<string, any>>();
  for (const t of allTasks ?? []) {
    if (!taskMap.has(t.employeeId)) taskMap.set(t.employeeId, new Map());
    taskMap.get(t.employeeId)!.set(`${t.monthNumber}|${t.taskName}`, t);
  }

  const invalidateEmployees = () => {
    queryClient.invalidateQueries({ queryKey: getListEmployeesQueryKey() });
    queryClient.invalidateQueries({ queryKey: getGetDashboardStatsQueryKey() });
  };

  const updateEmpMutation = useUpdateEmployee({
    mutation: {
      onSuccess: () => {
        invalidateEmployees();
        toast({ title: "Employee updated" });
        setEditEmp(null);
      },
      onError: () => toast({ title: "Failed to update employee", variant: "destructive" }),
    },
  });

  const deleteEmpMutation = useDeleteEmployee({
    mutation: {
      onSuccess: () => {
        invalidateEmployees();
        toast({ title: "Employee deleted" });
        setDeleteEmp(null);
      },
      onError: () => toast({ title: "Failed to delete employee", variant: "destructive" }),
    },
  });

  const s = stats as any;

  const filteredEmployees = employees
    ?.filter(e =>
      e.empName.toLowerCase().includes(search.toLowerCase()) ||
      e.empNumber.toLowerCase().includes(search.toLowerCase()) ||
      e.department.toLowerCase().includes(search.toLowerCase())
    )
    // Highest tenure first → earliest probation start date first
    .sort((a, b) =>
      new Date(a.probationStartDate).getTime() - new Date(b.probationStartDate).getTime()
    );

  const formatTenure = (startDateStr: string) => {
    const start = new Date(startDateStr);
    const now = new Date();
    if (start > now) return "Not started";
    const monthIndex = differenceInMonths(now, start) + 1;
    return `Month ${monthIndex}`;
  };

  const handleExport = async () => {
    try {
      const blob = await exportAllExcel();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `probation-report-${format(new Date(), 'yyyy-MM-dd')}.xlsx`;
      a.click();
    } catch {
      toast({ title: "Export Failed", description: "Could not download report.", variant: "destructive" });
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            {isSupervisor ? "My Team on Probation" : isTrainer ? "My Trainees" : "Dashboard Overview"}
          </h1>
          <p className="text-muted-foreground mt-1">
            {isTrainer ? "Employees with training tasks assigned to you" : "Track and manage employee evaluations"}
          </p>
        </div>
        {!isSupervisor && !isTrainer && (
          <Button onClick={handleExport} className="shadow-md">
            <Download className="w-4 h-4 mr-2" />
            Export Report
          </Button>
        )}
      </div>

      {!isSupervisor && !isTrainer && s && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6 gap-6 items-start">

          {/* Card 1 — Total Probation Employees */}
          <StatCard
            title="Total Probation Employees"
            value={s.totalProbationEmployees ?? 0}
            icon={Users}
            color="text-blue-600"
            bg="bg-blue-100"
            subtitle="On probation — active or extended"
          />

          {/* Card 2 — Evaluation Overdue Employees with month band breakdown */}
          <Card className="shadow-sm border-border hover:shadow-md transition-shadow">
            <CardContent className="p-6">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Evaluation Overdue Employees</p>
                  <h3 className="text-3xl font-display font-bold mt-1 text-foreground">
                    {s.overdueEmployeesCount ?? 0}
                  </h3>
                </div>
                <div className="w-12 h-12 bg-rose-100 text-rose-600 rounded-2xl flex items-center justify-center shrink-0">
                  <AlertCircle className="w-6 h-6" />
                </div>
              </div>
              <div className="border-t border-slate-100 pt-3">
                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide mb-2">By Month</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {[1, 2, 3, 4, 5, 6].map(m => {
                    const count = s.overdueByMonth?.[m] ?? 0;
                    return (
                      <div key={m} className={`flex items-center justify-center px-2 py-1 rounded-lg text-xs font-semibold ${
                        count > 0 ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-400"
                      }`}>
                        <span>M{m}-{count}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Card 3 — This Month Pre-Confirmation Due (start + 3 months in current month) */}
          <Card className="shadow-sm border-border hover:shadow-md transition-shadow">
            <CardContent className="p-6">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">This Month Pre-Confirmation Due</p>
                  <h3 className="text-3xl font-display font-bold mt-1 text-foreground">
                    {s.preConfirmationDueThisMonthCount ?? 0}
                  </h3>
                </div>
                <div className="w-12 h-12 bg-indigo-100 text-indigo-600 rounded-2xl flex items-center justify-center shrink-0">
                  <CalendarClock className="w-6 h-6" />
                </div>
              </div>
              <div className="border-t border-slate-100 pt-3">
                <p className="text-xs text-muted-foreground">
                  Employees reaching the 3-month mark in {format(new Date(), "MMMM yyyy")}
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Card 4 — Overdue Pre-Confirmation */}
          <StatCard
            title="Overdue Pre-Confirmation"
            value={s.overduePreConfirmationCount ?? 0}
            icon={ClipboardX}
            color="text-rose-600"
            bg="bg-rose-100"
            subtitle="Past month 3 without pre-confirmation meeting"
          />

          {/* Card 5 — Pre-confirmation Completed */}
          <StatCard
            title="Pre-Confirmation Completed"
            value={s.preConfirmationCompletedCount ?? 0}
            icon={CheckCircle2}
            color="text-emerald-600"
            bg="bg-emerald-100"
            subtitle="Employees who have held their pre-confirmation meeting"
          />

          {/* Card 6 — This Month Confirmation Due (start + 6 months in current month) */}
          <Card className="shadow-sm border-border hover:shadow-md transition-shadow">
            <CardContent className="p-6">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">This Month Confirmation Due</p>
                  <h3 className="text-3xl font-display font-bold mt-1 text-foreground">
                    {s.confirmationDueThisMonthCount ?? 0}
                  </h3>
                </div>
                <div className="w-12 h-12 bg-violet-100 text-violet-600 rounded-2xl flex items-center justify-center shrink-0">
                  <CalendarCheck className="w-6 h-6" />
                </div>
              </div>
              <div className="border-t border-slate-100 pt-3">
                <p className="text-xs text-muted-foreground">
                  Employees reaching the 6-month mark in {format(new Date(), "MMMM yyyy")}
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Card 7 — Overdue Confirmation */}
          <StatCard
            title="Overdue Confirmation"
            value={s.overdueConfirmationCount ?? 0}
            icon={ClipboardX}
            color="text-orange-600"
            bg="bg-orange-100"
            subtitle="Past month 6 without confirmation"
          />

          {/* Card 8 — Confirmation Due in Next 30 Days */}
          <Card className="shadow-sm border-border hover:shadow-md transition-shadow">
            <CardContent className="p-6">
              <div className="flex items-start justify-between mb-3">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Confirmation Due in Next 30 Days</p>
                  <h3 className="text-3xl font-display font-bold mt-1 text-foreground">
                    {s.confirmationDueCount ?? 0}
                  </h3>
                </div>
                <div className="w-12 h-12 bg-amber-100 text-amber-600 rounded-2xl flex items-center justify-center shrink-0">
                  <CalendarCheck className="w-6 h-6" />
                </div>
              </div>
              {s.confirmationDuePeriod && (
                <div className="border-t border-slate-100 pt-3">
                  <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide mb-1">Period</p>
                  <p className="text-sm font-semibold text-foreground">
                    {s.confirmationDuePeriod.from} – {s.confirmationDuePeriod.to}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Card 9 — Probation Extended */}
          <StatCard
            title="Probation Extended"
            value={s.extendedEmployeesCount ?? 0}
            icon={Clock}
            color="text-yellow-600"
            bg="bg-yellow-100"
            subtitle="Employees with probation set to extended"
          />

        </div>
      )}

      <Card className="shadow-sm border-border overflow-hidden">
        <div className="p-4 border-b border-border bg-slate-50/50 flex flex-col sm:flex-row gap-4 items-center justify-between">
          <h2 className="text-lg font-semibold text-foreground">Employee Directory</h2>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input 
              placeholder="Search name, ID, or dept..." 
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-10 rounded-xl bg-white"
            />
          </div>
        </div>
        <div className="overflow-x-auto relative">
          <table className="w-full text-sm border-separate border-spacing-0">
            <thead>
              <tr>
                <th style={{ left: 0, width: 80, minWidth: 80 }} className="sticky z-20 bg-slate-50 text-left px-3 py-3 text-xs font-bold text-slate-600 border-b border-slate-200">EMP NO</th>
                <th style={{ left: 80, width: 150, minWidth: 150 }} className="sticky z-20 bg-slate-50 text-left px-3 py-3 text-xs font-bold text-slate-600 border-b border-slate-200">NAME</th>
                <th style={{ left: 230, width: 170, minWidth: 170 }} className="sticky z-20 bg-slate-50 text-left px-3 py-3 text-xs font-bold text-slate-600 border-b border-slate-200 shadow-[6px_0_6px_-4px_rgba(0,0,0,0.08)]">POSITION & DEPT</th>
                <th style={{ width: 150, minWidth: 150 }} className="bg-slate-50 text-left px-3 py-3 text-xs font-bold text-slate-600 border-b border-slate-200">PERSONAL GRADE</th>
                <th style={{ width: 130, minWidth: 130 }} className="bg-slate-50 text-left px-3 py-3 text-xs font-bold text-slate-600 border-b border-slate-200">SUPERVISOR</th>
                <th style={{ width: 110, minWidth: 110 }} className="bg-slate-50 text-left px-3 py-3 text-xs font-bold text-slate-600 border-b border-slate-200">JOINING DATE</th>
                <th style={{ width: 85, minWidth: 85 }} className="bg-slate-50 text-left px-3 py-3 text-xs font-bold text-slate-600 border-b border-slate-200">TENURE</th>
                <th style={{ width: 100, minWidth: 100 }} className="bg-slate-50 text-left px-3 py-3 text-xs font-bold text-slate-600 border-b border-slate-200">STATUS</th>
                <th style={{ width: 135, minWidth: 135 }} className="bg-slate-50 text-left px-3 py-3 text-xs font-bold text-slate-600 border-b border-slate-200">PRE-CONFIRMATION</th>
                <th style={{ width: 135, minWidth: 135 }} className="bg-slate-50 text-left px-3 py-3 text-xs font-bold text-slate-600 border-b border-slate-200">CONFIRMATION</th>
                {TASK_TEMPLATE_COLUMNS.map((t) => (
                  <th
                    key={`${t.monthNumber}-${t.taskName}`}
                    style={{ width: 130, minWidth: 130 }}
                    className="bg-slate-50 text-left px-3 py-3 text-xs font-bold text-slate-600 border-b border-slate-200 whitespace-nowrap"
                  >
                    <span className={`inline-block text-[10px] font-bold px-1.5 py-0.5 rounded mr-1.5 ${MONTH_HEADER_COLOR[t.monthNumber]}`}>
                      M{t.monthNumber}
                    </span>
                    {t.taskName}
                  </th>
                ))}
                <th style={{ right: 0, width: 160, minWidth: 160 }} className="sticky z-20 bg-slate-50 text-right px-3 py-3 text-xs font-bold text-slate-600 border-b border-slate-200 shadow-[-6px_0_6px_-4px_rgba(0,0,0,0.08)]">ACTION</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={10 + TASK_TEMPLATE_COLUMNS.length + 1} className="text-center py-8 text-muted-foreground bg-white">
                    Loading employees...
                  </td>
                </tr>
              ) : filteredEmployees?.length === 0 ? (
                <tr>
                  <td colSpan={10 + TASK_TEMPLATE_COLUMNS.length + 1} className="text-center py-8 text-muted-foreground bg-white">
                    No employees found.
                  </td>
                </tr>
              ) : (
                filteredEmployees?.map((emp) => {
                  const empTasks = taskMap.get(emp.id);
                  return (
                    <tr key={emp.id} className="group">
                      <td style={{ left: 0, width: 80, minWidth: 80 }} className="sticky z-10 bg-white group-hover:bg-slate-50 px-3 py-3 border-b border-slate-100 font-medium text-slate-700">{emp.empNumber}</td>
                      <td style={{ left: 80, width: 150, minWidth: 150 }} className="sticky z-10 bg-white group-hover:bg-slate-50 px-3 py-3 border-b border-slate-100 font-semibold text-foreground">{emp.empName}</td>
                      <td style={{ left: 230, width: 170, minWidth: 170 }} className="sticky z-10 bg-white group-hover:bg-slate-50 px-3 py-3 border-b border-slate-100 shadow-[6px_0_6px_-4px_rgba(0,0,0,0.08)]">
                        <div className="text-sm text-foreground">{emp.position}</div>
                        <div className="text-xs text-muted-foreground">{emp.department}</div>
                      </td>
                      <td style={{ width: 150, minWidth: 150 }} className="bg-white group-hover:bg-slate-50 px-3 py-3 border-b border-slate-100">
                        {(emp as any).personalGrade ? (
                          <span className="inline-flex items-center text-[10px] font-semibold px-2 py-1 rounded-full bg-blue-100 text-blue-700 whitespace-nowrap">
                            {(emp as any).personalGrade}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td style={{ width: 130, minWidth: 130 }} className="bg-white group-hover:bg-slate-50 px-3 py-3 border-b border-slate-100 text-slate-600">{emp.supervisorName || "Unassigned"}</td>
                      <td style={{ width: 110, minWidth: 110 }} className="bg-white group-hover:bg-slate-50 px-3 py-3 border-b border-slate-100 text-slate-600 whitespace-nowrap">{format(new Date(emp.probationStartDate), 'MMM dd, yyyy')}</td>
                      <td style={{ width: 85, minWidth: 85 }} className="bg-white group-hover:bg-slate-50 px-3 py-3 border-b border-slate-100 text-slate-600 whitespace-nowrap">{formatTenure(emp.probationStartDate)}</td>
                      <td style={{ width: 100, minWidth: 100 }} className="bg-white group-hover:bg-slate-50 px-3 py-3 border-b border-slate-100"><StatusBadge status={emp.status} /></td>
                      <td style={{ width: 135, minWidth: 135 }} className="bg-white group-hover:bg-slate-50 px-3 py-3 border-b border-slate-100">
                        {emp.preConfirmationMeetingHeld ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700">
                            Held
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-700">
                            Not Held
                          </span>
                        )}
                      </td>
                      <td style={{ width: 135, minWidth: 135 }} className="bg-white group-hover:bg-slate-50 px-3 py-3 border-b border-slate-100">
                        {emp.confirmationMeetingHeld ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700">
                            Held
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-700">
                            Not Held
                          </span>
                        )}
                      </td>
                      {TASK_TEMPLATE_COLUMNS.map((t) => {
                        const task = empTasks?.get(`${t.monthNumber}|${t.taskName}`);
                        return (
                          <td
                            key={`${emp.id}-${t.monthNumber}-${t.taskName}`}
                            style={{ width: 130, minWidth: 130 }}
                            className="bg-white group-hover:bg-slate-50 px-3 py-3 border-b border-slate-100 text-center"
                          >
                            <TaskCell task={task} />
                          </td>
                        );
                      })}
                      <td style={{ right: 0, width: 160, minWidth: 160 }} className="sticky z-10 bg-white group-hover:bg-slate-50 px-3 py-3 border-b border-slate-100 shadow-[-6px_0_6px_-4px_rgba(0,0,0,0.08)] text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Link href={`/employees/${emp.id}`}>
                            <Button variant="ghost" size="sm" className="text-primary hover:text-primary hover:bg-primary/10">
                              View <ChevronRight className="w-4 h-4 ml-1" />
                            </Button>
                          </Link>
                          {isAdmin && (
                            <>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-slate-500 hover:text-blue-600 hover:bg-blue-50"
                                onClick={() => setEditEmp(emp)}
                                title="Edit employee"
                              >
                                <Pencil className="w-4 h-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                                onClick={() => setDeleteEmp(emp)}
                                title="Delete employee"
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Edit Employee Modal */}
      <Dialog open={!!editEmp} onOpenChange={(open) => !open && setEditEmp(null)}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Employee</DialogTitle>
          </DialogHeader>
          {editEmp && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                updateEmpMutation.mutate({
                  id: editEmp.id,
                  data: {
                    empNumber: String(fd.get("empNumber") || ""),
                    empName: String(fd.get("empName") || ""),
                    position: String(fd.get("position") || ""),
                    department: String(fd.get("department") || ""),
                    personalGrade: (fd.get("personalGrade") || null) as any,
                    supervisorId: (fd.get("supervisorId") || null) as any,
                    userId: (fd.get("userId") || null) as any,
                    probationStartDate: String(fd.get("probationStartDate") || ""),
                    status: String(fd.get("status") || "active") as any,
                  } as any,
                });
              }}
              className="space-y-4"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="edit-empNumber">Employee Number</Label>
                  <Input id="edit-empNumber" name="empNumber" defaultValue={editEmp.empNumber} required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-empName">Full Name</Label>
                  <Input id="edit-empName" name="empName" defaultValue={editEmp.empName} required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-position">Position</Label>
                  <Input id="edit-position" name="position" defaultValue={editEmp.position} required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-department">Department</Label>
                  <Input id="edit-department" name="department" defaultValue={editEmp.department} required />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-personalGrade">Personal Grade</Label>
                  <select
                    id="edit-personalGrade"
                    name="personalGrade"
                    defaultValue={(editEmp as any).personalGrade || ""}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <option value="">— Not Set —</option>
                    {PERSONAL_GRADES.map(g => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-supervisorId">Supervisor</Label>
                  <select
                    id="edit-supervisorId"
                    name="supervisorId"
                    defaultValue={editEmp.supervisorId || ""}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <option value="">— Unassigned —</option>
                    {supervisors.map((sup: any) => (
                      <option key={sup.id} value={sup.id}>{sup.name} ({sup.role})</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-userId">Linked User Account</Label>
                  <select
                    id="edit-userId"
                    name="userId"
                    defaultValue={(editEmp as any).userId || ""}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <option value="">— Not linked —</option>
                    {employeeUsers.map((u: any) => (
                      <option key={u.id} value={u.id}>{u.name} ({u.email})</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-probationStartDate">Probation Start Date</Label>
                  <Input
                    id="edit-probationStartDate"
                    name="probationStartDate"
                    type="date"
                    defaultValue={editEmp.probationStartDate}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-status">Status</Label>
                  <select
                    id="edit-status"
                    name="status"
                    defaultValue={editEmp.status}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <option value="active">Active</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="extended">Extended</option>
                    <option value="terminated">Terminated</option>
                  </select>
                </div>
              </div>
              <DialogFooter className="pt-2">
                <Button type="button" variant="outline" onClick={() => setEditEmp(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={updateEmpMutation.isPending}>
                  {updateEmpMutation.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    "Save Changes"
                  )}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={!!deleteEmp} onOpenChange={(open) => !open && setDeleteEmp(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete Employee</DialogTitle>
          </DialogHeader>
          {deleteEmp && (
            <p className="text-sm text-muted-foreground py-2">
              Are you sure you want to delete{" "}
              <span className="font-semibold text-foreground">{deleteEmp.empName}</span>{" "}
              ({deleteEmp.empNumber})? This will permanently remove the employee and all associated tasks. This action cannot be undone.
            </p>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDeleteEmp(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleteEmp && deleteEmpMutation.mutate({ id: deleteEmp.id })}
              disabled={deleteEmpMutation.isPending}
            >
              {deleteEmpMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                "Delete Employee"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TaskCell({ task }: { task: any }) {
  if (!task) return <span className="text-xs text-slate-300">—</span>;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(task.dueDate);
  const isOverdue = task.status !== "submitted" && due < today;

  if (task.isScored) {
    if (task.marks !== null && task.marks !== undefined) {
      const color = task.marks >= 70 ? "bg-emerald-100 text-emerald-700"
        : "bg-rose-100 text-rose-700";
      return (
        <span className={`inline-flex items-center justify-center min-w-[36px] text-xs font-bold px-2 py-1 rounded-md ${color}`}>
          {task.marks}
        </span>
      );
    }
    return (
      <span className={`inline-flex items-center justify-center text-[10px] font-semibold px-2 py-1 rounded-md ${
        isOverdue ? "bg-rose-50 text-rose-600" : "bg-slate-100 text-slate-500"
      }`}>
        {isOverdue ? "Overdue" : "Pending"}
      </span>
    );
  }

  // Non-scored task
  if (task.completed === true) {
    return (
      <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 font-bold text-xs">✓</span>
    );
  }
  if (task.completed === false) {
    return (
      <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-rose-100 text-rose-700 font-bold text-xs">✗</span>
    );
  }
  return (
    <span className={`inline-flex items-center justify-center text-[10px] font-semibold px-2 py-1 rounded-md ${
      isOverdue ? "bg-rose-50 text-rose-600" : "bg-slate-100 text-slate-500"
    }`}>
      {isOverdue ? "Overdue" : "Pending"}
    </span>
  );
}

function StatCard({
  title,
  value,
  icon: Icon,
  color,
  bg,
  subtitle,
}: {
  title: string;
  value: number | string;
  icon: any;
  color: string;
  bg: string;
  subtitle?: string;
}) {
  return (
    <Card className="shadow-sm border-border hover:shadow-md transition-shadow">
      <CardContent className="p-6">
        <div className="flex items-start justify-between mb-3">
          <div>
            <p className="text-sm font-medium text-muted-foreground">{title}</p>
            <h3 className="text-3xl font-display font-bold mt-1 text-foreground">{value}</h3>
          </div>
          <div className={`w-12 h-12 ${bg} ${color} rounded-2xl flex items-center justify-center shrink-0`}>
            <Icon className="w-6 h-6" />
          </div>
        </div>
        {subtitle && (
          <div className="border-t border-slate-100 pt-3">
            <p className="text-xs text-muted-foreground">{subtitle}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
