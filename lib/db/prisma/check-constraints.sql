-- Run AFTER `prisma migrate dev` creates the base tables.
-- Adds the CHECK constraints from the original Drizzle schemas
-- (lib/db/src/schema/monthly-tasks.ts) and recommended role/status guards.
-- Idempotent: drops then re-adds.

-- monthly_tasks: month_number must be 1..6
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_monthly_tasks_month_number')
    ALTER TABLE dbo.monthly_tasks DROP CONSTRAINT CK_monthly_tasks_month_number;
ALTER TABLE dbo.monthly_tasks
    ADD CONSTRAINT CK_monthly_tasks_month_number
    CHECK (month_number BETWEEN 1 AND 6);

-- monthly_tasks: marks 0..100 or NULL
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_monthly_tasks_marks_range')
    ALTER TABLE dbo.monthly_tasks DROP CONSTRAINT CK_monthly_tasks_marks_range;
ALTER TABLE dbo.monthly_tasks
    ADD CONSTRAINT CK_monthly_tasks_marks_range
    CHECK (marks IS NULL OR marks BETWEEN 0 AND 100);

-- monthly_tasks: status enum guard
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_monthly_tasks_status')
    ALTER TABLE dbo.monthly_tasks DROP CONSTRAINT CK_monthly_tasks_status;
ALTER TABLE dbo.monthly_tasks
    ADD CONSTRAINT CK_monthly_tasks_status
    CHECK (status IN ('pending','submitted','overdue'));

-- monthly_tasks: assignee_role enum guard
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_monthly_tasks_assignee_role')
    ALTER TABLE dbo.monthly_tasks DROP CONSTRAINT CK_monthly_tasks_assignee_role;
ALTER TABLE dbo.monthly_tasks
    ADD CONSTRAINT CK_monthly_tasks_assignee_role
    CHECK (assignee_role IN ('supervisor','trainer'));

-- users: role enum guard
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_users_role')
    ALTER TABLE dbo.users DROP CONSTRAINT CK_users_role;
ALTER TABLE dbo.users
    ADD CONSTRAINT CK_users_role
    CHECK (role IN ('hr_admin','supervisor','trainer','employee'));

-- employees: status enum guard
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_employees_status')
    ALTER TABLE dbo.employees DROP CONSTRAINT CK_employees_status;
ALTER TABLE dbo.employees
    ADD CONSTRAINT CK_employees_status
    CHECK (status IN ('active','confirmed','extended','terminated'));

-- employees: personal_grade enum guard (nullable allowed)
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_employees_personal_grade')
    ALTER TABLE dbo.employees DROP CONSTRAINT CK_employees_personal_grade;
ALTER TABLE dbo.employees
    ADD CONSTRAINT CK_employees_personal_grade
    CHECK (personal_grade IS NULL OR personal_grade IN ('JUNIOR MANAGEMENT','EXECUTIVE','FM AND STATION','SENIOR EXECUTIVE'));

-- email_logs: reminder_type enum guard
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_email_logs_reminder_type')
    ALTER TABLE dbo.email_logs DROP CONSTRAINT CK_email_logs_reminder_type;
ALTER TABLE dbo.email_logs
    ADD CONSTRAINT CK_email_logs_reminder_type
    CHECK (reminder_type IN ('pre_deadline_reminder','overdue_escalation'));
