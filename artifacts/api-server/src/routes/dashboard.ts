import { Router } from "express";
import { db, employeesTable, monthlyTasksTable, usersTable } from "@workspace/db";
import { eq, inArray, and } from "drizzle-orm";
import { requireAuth } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth);

function addRelativeMonths(date: Date, months: number): Date {
  const result = new Date(date);
  result.setMonth(result.getMonth() + months);
  return result;
}

function formatDisplayDate(d: Date): string {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

router.get("/stats", async (req, res) => {
  const user = req.user!;
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const thirtyDaysFromNow = new Date(today);
    thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30);

    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    endOfMonth.setHours(23, 59, 59, 999);

    // Fetch all employees with supervisor name (scoped by role)
    let scopeFilter: any = undefined;
    if (user.role === "supervisor") {
      scopeFilter = eq(employeesTable.supervisorId, user.id);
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
        res.json({
          totalProbationEmployees: 0, probationEmployeesList: [],
          overdueEmployeesCount: 0, overdueByMonth: {1:0,2:0,3:0,4:0,5:0,6:0}, overdueEmployeesList: [],
          confirmationDueCount: 0,
          confirmationDuePeriod: { from: formatDisplayDate(today), to: formatDisplayDate(thirtyDaysFromNow) },
          confirmationDueList: [],
          preConfirmationDueThisMonthCount: 0, preConfirmationDueList: [],
          confirmationDueThisMonthCount: 0, confirmationDueThisMonthList: [],
          overdueConfirmationCount: 0, overdueConfirmationList: [],
          extendedEmployeesCount: 0, extendedEmployeesList: [],
          confirmedEmployees: 0, confirmedEmployeesList: [],
          totalEmployees: 0, activeEmployees: 0,
        });
        return;
      }
      scopeFilter = inArray(employeesTable.id, ids);
    }

    const allEmps = await db
      .select({
        id: employeesTable.id,
        empNumber: employeesTable.empNumber,
        empName: employeesTable.empName,
        position: employeesTable.position,
        department: employeesTable.department,
        probationStartDate: employeesTable.probationStartDate,
        status: employeesTable.status,
        supervisorId: employeesTable.supervisorId,
        supervisorName: usersTable.name,
        preConfirmationMeetingHeld: employeesTable.preConfirmationMeetingHeld,
      })
      .from(employeesTable)
      .leftJoin(usersTable, eq(employeesTable.supervisorId, usersTable.id))
      .where(scopeFilter);

    const toDetail = (e: typeof allEmps[0]) => ({
      id: e.id,
      empNumber: e.empNumber,
      empName: e.empName,
      position: e.position,
      department: e.department,
      probationStartDate: e.probationStartDate,
      supervisorName: e.supervisorName ?? null,
    });

    // Card 1: total employees currently on probation, counted by status —
    // active or extended. Extended employees remain on probation until HR makes
    // a confirmation decision, so they are included in this headline metric.
    const probationEmployees = allEmps.filter(e => e.status === "active" || e.status === "extended");

    // Narrower subset still within the original 6-month probation window.
    // Task-overdue and pre-confirmation milestone tracking are tied to that
    // window, so they continue to use this set rather than the headline count.
    const activeWindowEmployees = probationEmployees.filter(e => {
      if (e.status !== "active") return false;
      const confirmDate = addRelativeMonths(new Date(e.probationStartDate), 6);
      return today < confirmDate;
    });

    const probEmpIds = activeWindowEmployees.map(e => e.id);

    // Card 3: Employees whose 6-month confirmation date falls within next 30 days
    const confirmationDueEmployees = allEmps.filter(e => {
      const startDate = new Date(e.probationStartDate);
      const confirmDate = addRelativeMonths(startDate, 6);
      return confirmDate >= today && confirmDate <= thirtyDaysFromNow;
    });

    // Card 4: Employees reaching the 3-month mark in the current calendar month
    const preConfirmationDueThisMonth = activeWindowEmployees.filter(e => {
      const startDate = new Date(e.probationStartDate);
      const preConfirmDate = addRelativeMonths(startDate, 3);
      return preConfirmDate >= startOfMonth && preConfirmDate <= endOfMonth;
    });

    // Employees reaching the 6-month mark in the current calendar month
    const confirmationDueThisMonth = allEmps.filter(e => {
      const startDate = new Date(e.probationStartDate);
      const confirmDate = addRelativeMonths(startDate, 6);
      return confirmDate >= startOfMonth && confirmDate <= endOfMonth;
    });

    // Card 5: confirmed count (full probation confirmed)
    const confirmedEmps = allEmps.filter(e => e.status === "confirmed");

    // Probation extended employees
    const extendedEmps = allEmps.filter(e => e.status === "extended");

    // Pre-confirmation completed: employees who have held their pre-confirmation meeting
    const preConfirmationCompletedEmps = allEmps.filter(e => e.preConfirmationMeetingHeld);

    // New card: active employees past the 3-month mark without a pre-confirmation meeting
    const overduePreConfirmation = activeWindowEmployees.filter(e => {
      const preConfirmDate = addRelativeMonths(new Date(e.probationStartDate), 3);
      return preConfirmDate < today && !e.preConfirmationMeetingHeld;
    });

    // Active employees past the 6-month mark without confirmation
    const overdueConfirmation = allEmps.filter(e => {
      if (e.status === "confirmed") return false;
      const confirmDate = addRelativeMonths(new Date(e.probationStartDate), 6);
      return confirmDate < today;
    });

    // Card 2: Real-time overdue calculation
    const allTasks = probEmpIds.length > 0
      ? await db
          .select({
            id: monthlyTasksTable.id,
            employeeId: monthlyTasksTable.employeeId,
            monthNumber: monthlyTasksTable.monthNumber,
            status: monthlyTasksTable.status,
            dueDate: monthlyTasksTable.dueDate,
          })
          .from(monthlyTasksTable)
          .where(inArray(monthlyTasksTable.employeeId, probEmpIds))
      : [];

    const overdueByMonth: Record<number, Set<string>> = {
      1: new Set(), 2: new Set(), 3: new Set(),
      4: new Set(), 5: new Set(), 6: new Set(),
    };

    // Overdue is driven by the task's stored due date (the same source the
    // reminder job and persisted status use), not by recomputing from the
    // probation start date — so the card stays consistent with the rest of
    // the system even when start dates or due dates are edited.
    for (const task of allTasks) {
      if (task.status === "submitted") continue;
      const dueDate = new Date(task.dueDate);
      dueDate.setHours(0, 0, 0, 0);
      if (dueDate < today) {
        overdueByMonth[task.monthNumber].add(task.employeeId);
      }
    }

    const overdueByMonthCount: Record<number, number> = {};
    const allOverdueEmpIds = new Set<string>();
    for (let m = 1; m <= 6; m++) {
      overdueByMonthCount[m] = overdueByMonth[m].size;
      for (const empId of overdueByMonth[m]) allOverdueEmpIds.add(empId);
    }

    const empById = new Map(allEmps.map(e => [e.id, e]));
    const overdueEmployeesList = [...allOverdueEmpIds].map(empId => {
      const emp = empById.get(empId)!;
      const overdueMonths = Object.entries(overdueByMonth)
        .filter(([, set]) => set.has(empId))
        .map(([m]) => Number(m));
      return { ...toDetail(emp), overdueMonths };
    });

    res.json({
      totalProbationEmployees: probationEmployees.length,
      probationEmployeesList: probationEmployees.map(toDetail),
      overdueEmployeesCount: allOverdueEmpIds.size,
      overdueByMonth: overdueByMonthCount,
      overdueEmployeesList,
      confirmationDueCount: confirmationDueEmployees.length,
      confirmationDuePeriod: {
        from: formatDisplayDate(today),
        to: formatDisplayDate(thirtyDaysFromNow),
      },
      confirmationDueList: confirmationDueEmployees.map(e => ({
        ...toDetail(e),
        confirmationDate: formatDisplayDate(addRelativeMonths(new Date(e.probationStartDate), 6)),
      })),
      preConfirmationDueThisMonthCount: preConfirmationDueThisMonth.length,
      preConfirmationDueList: preConfirmationDueThisMonth.map(e => ({
        ...toDetail(e),
        preConfirmationDate: formatDisplayDate(addRelativeMonths(new Date(e.probationStartDate), 3)),
      })),
      confirmationDueThisMonthCount: confirmationDueThisMonth.length,
      confirmationDueThisMonthList: confirmationDueThisMonth.map(e => ({
        ...toDetail(e),
        confirmationDate: formatDisplayDate(addRelativeMonths(new Date(e.probationStartDate), 6)),
      })),
      confirmedEmployees: confirmedEmps.length,
      confirmedEmployeesList: confirmedEmps.map(toDetail),
      preConfirmationCompletedCount: preConfirmationCompletedEmps.length,
      preConfirmationCompletedList: preConfirmationCompletedEmps.map(toDetail),
      overduePreConfirmationCount: overduePreConfirmation.length,
      overduePreConfirmationList: overduePreConfirmation.map(toDetail),
      overdueConfirmationCount: overdueConfirmation.length,
      overdueConfirmationList: overdueConfirmation.map(toDetail),
      extendedEmployeesCount: extendedEmps.length,
      extendedEmployeesList: extendedEmps.map(toDetail),
      totalEmployees: allEmps.length,
      activeEmployees: allEmps.filter(e => e.status === "active").length,
    });
  } catch (err) {
    req.log.error({ err }, "Dashboard stats error");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
