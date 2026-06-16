import { Router } from "express";
import { db, employeesTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { generateExcelReport } from "../services/excelService.js";

const router = Router();

router.use(requireAuth);

router.get("/excel", requireRole("hr_admin"), async (req, res) => {
  try {
    const buffer = await generateExcelReport();
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", "attachment; filename=probation-report.xlsx");
    res.send(Buffer.from(buffer));
  } catch (err) {
    req.log.error({ err }, "Excel export error");
    res.status(500).json({ error: "Failed to generate report" });
  }
});

router.get("/excel/:employeeId", requireRole("hr_admin", "supervisor", "employee"), async (req, res) => {
  const user = req.user!;
  const employeeId = req.params.employeeId as string;

  // Supervisors and employees may only export records they are entitled to:
  // a supervisor their own reports, an employee their own probation record.
  if (user.role === "supervisor" || user.role === "employee") {
    const emp = await db.select().from(employeesTable).where(eq(employeesTable.id, employeeId)).then(r => r[0]);
    if (!emp) {
      res.status(404).json({ error: "Employee not found" });
      return;
    }
    const allowed = user.role === "supervisor"
      ? emp.supervisorId === user.id
      : emp.empName === user.name || emp.empNumber === user.email;
    if (!allowed) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
  }

  try {
    const buffer = await generateExcelReport(employeeId);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename=employee-report-${req.params.employeeId}.xlsx`);
    res.send(Buffer.from(buffer));
  } catch (err) {
    req.log.error({ err }, "Excel export single error");
    res.status(500).json({ error: "Failed to generate report" });
  }
});

export default router;
