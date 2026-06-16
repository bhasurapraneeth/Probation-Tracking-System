import ExcelJS from "exceljs";
import { db, employeesTable, monthlyTasksTable, usersTable, settingsTable } from "@workspace/db";
import { eq, inArray } from "drizzle-orm";

// Shown in the report header if the company_name setting is missing.
const DEFAULT_COMPANY_NAME = "ABC (Pvt) Ltd";

const STATUS_COLORS: Record<string, string> = {
  pending: "FFB3B3B3",
  submitted: "FF22C55E",
  overdue: "FFEF4444",
  active: "FF3B82F6",
  confirmed: "FF16A34A",
  extended: "FFF59E0B",
  terminated: "FFDC2626",
};

export async function generateExcelReport(employeeId?: string): Promise<ExcelJS.Buffer> {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("Probation Report");

  // Company name for the document header (configurable via the settings table,
  // rendered uppercased). Falls back to the registered name if unset.
  const companyRow = await db
    .select({ value: settingsTable.value })
    .from(settingsTable)
    .where(eq(settingsTable.key, "company_name"));
  const companyName = (companyRow[0]?.value || DEFAULT_COMPANY_NAME).toUpperCase();

  const monthCols: string[] = [];
  for (let m = 1; m <= 6; m++) {
    monthCols.push(`M${m}-Training Goal`, `M${m}-Due Date`, `M${m}-Marks`, `M${m}-Status`);
  }

  const headers = [
    "Emp No", "Emp Name", "Position", "Department", "Supervisor",
    "Start Date", "Status", ...monthCols,
  ];
  const totalCols = headers.length;

  // Document header — report subtitle only, spanning all columns.
  const subtitleRow = worksheet.addRow([
    employeeId ? "Individual Evaluation Report" : "Probation Report — All Employees",
  ]);
  worksheet.mergeCells(subtitleRow.number, 1, subtitleRow.number, totalCols);
  const subtitleCell = subtitleRow.getCell(1);
  subtitleCell.font = { italic: true, size: 14, color: { argb: "FF1E40AF" } };
  subtitleCell.alignment = { vertical: "middle", horizontal: "center" };
  subtitleRow.height = 26;

  const headerRow = worksheet.addRow(headers);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E40AF" } };
  headerRow.height = 22;

  worksheet.columns = headers.map((h, i) => ({
    key: String(i),
    width: i < 7 ? 18 : 16,
  }));

  let query = db
    .select({
      employee: employeesTable,
      supervisor: usersTable,
    })
    .from(employeesTable)
    .leftJoin(usersTable, eq(employeesTable.supervisorId, usersTable.id));

  let employees;
  if (employeeId) {
    employees = await query.where(eq(employeesTable.id, employeeId));
  } else {
    employees = await query;
  }

  for (const { employee, supervisor } of employees) {
    const tasks = await db
      .select()
      .from(monthlyTasksTable)
      .where(eq(monthlyTasksTable.employeeId, employee.id));

    const byMonth: Record<number, typeof tasks> = {};
    for (let m = 1; m <= 6; m++) byMonth[m] = [];
    for (const t of tasks) byMonth[t.monthNumber].push(t);

    const maxTasks = Math.max(...Object.values(byMonth).map((t) => t.length), 1);

    for (let rowIdx = 0; rowIdx < maxTasks; rowIdx++) {
      const rowData: (string | number | null)[] = rowIdx === 0
        ? [
            employee.empNumber,
            employee.empName,
            employee.position,
            employee.department,
            supervisor?.name || "",
            employee.probationStartDate,
            employee.status,
          ]
        : ["", "", "", "", "", "", ""];

      for (let m = 1; m <= 6; m++) {
        const task = byMonth[m][rowIdx];
        if (task) {
          rowData.push(task.taskName, task.dueDate, task.marks ?? "", task.status);
        } else {
          rowData.push("", "", "", "");
        }
      }

      const dataRow = worksheet.addRow(rowData);

      const statusColIndex = 7;
      const statusCell = dataRow.getCell(statusColIndex);
      const statusColor = STATUS_COLORS[employee.status];
      if (statusColor) {
        statusCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: statusColor } };
        statusCell.font = { color: { argb: "FFFFFFFF" }, bold: true };
      }

      for (let m = 1; m <= 6; m++) {
        const task = byMonth[m][rowIdx];
        if (task) {
          const taskStatusCol = 7 + (m - 1) * 4 + 4;
          const taskStatusCell = dataRow.getCell(taskStatusCol);
          const tColor = STATUS_COLORS[task.status];
          if (tColor) {
            taskStatusCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: tColor } };
            taskStatusCell.font = { color: { argb: "FFFFFFFF" }, bold: true };
          }
        }
      }
    }
  }

  worksheet.getRow(headerRow.number).eachCell((cell) => {
    cell.alignment = { vertical: "middle", horizontal: "center" };
    cell.border = {
      top: { style: "thin" },
      left: { style: "thin" },
      bottom: { style: "thin" },
      right: { style: "thin" },
    };
  });

  return workbook.xlsx.writeBuffer();
}
