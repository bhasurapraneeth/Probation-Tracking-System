# Project Handover — AIPL Probation Period Training & Evaluation Tracking Module

> **Single source of truth** for knowledge transfer, onboarding, maintenance, and future development.
>
> **Last updated:** 2026-06-05
> **Maintenance rule:** This file MUST be updated whenever a feature, schema, API, business rule, role/permission, UI workflow, integration, or deployment detail changes. See [§13 Maintenance Protocol](#13-maintenance-protocol). Every change also gets an entry in [§9 Recent Changes](#9-recent-changes).

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Architecture](#2-architecture)
3. [User Roles & Permissions](#3-user-roles--permissions)
4. [Functional Modules](#4-functional-modules)
5. [Database Documentation](#5-database-documentation)
6. [API Documentation](#6-api-documentation)
7. [Configuration & Environment Setup](#7-configuration--environment-setup)
8. [Business Rules](#8-business-rules)
9. [Recent Changes](#9-recent-changes)
10. [Known Issues & Technical Debt](#10-known-issues--technical-debt)
11. [Future Enhancements](#11-future-enhancements)
12. [Handover Notes](#12-handover-notes)
13. [Maintenance Protocol](#13-maintenance-protocol)

---

## 1. Project Overview

**Project name:** AIPL Probation Period Training & Evaluation Tracking Module (a.k.a. "Probation Tracker").

**Business purpose:** A full-stack web application for **Analytical Instruments (Pvt) Ltd (AIPL)** to manage and track new employees through a structured **6-month probation period**. It replaces a manual, error-prone Excel-based HR process.

**Key objectives:**
- Digitise the 6-month probation roadmap, with per-month training tasks and evaluations.
- Capture scored evaluations (0–100 marks) and non-scored completion checks per task.
- Enforce milestone governance: a **pre-confirmation meeting at month 3** and a **final confirmation decision at month 6**.
- Automatically remind supervisors, employees, and (on escalation) the director about upcoming and overdue tasks via email.
- Give HR a real-time dashboard of probation health (overdue tasks, upcoming confirmations, extensions) and exportable Excel reports.

**System scope:**
- **In scope:** Employee probation records, user/role management, the 6-month task roadmap, scored/non-scored evaluations, dashboard analytics, Excel reporting, email reminders/escalations, configurable SMTP and company settings.
- **Out of scope (current):** Payroll, full HRIS integration, performance management beyond probation, mobile native apps, multi-tenant/multi-company support.

---

## 2. Architecture

### 2.1 High-level architecture

A **pnpm-workspaces monorepo** with three layers:

```
┌──────────────────────────────┐      ┌──────────────────────────────┐
│  Frontend (React + Vite)     │ ───► │  API Server (Express 5)      │
│  artifacts/probation-tracker │ HTTP │  artifacts/api-server         │
│  :5173                       │ /api │  :3000                        │
└──────────────────────────────┘      └───────────────┬──────────────┘
        │ uses generated hooks                          │ Drizzle ORM
        │ @workspace/api-client-react                   ▼
        │ @workspace/api-zod                  ┌──────────────────────┐
        ▼                                     │  SQLite (better-      │
   OpenAPI spec (lib/api-spec) ──Orval──►     │  sqlite3) app.db      │
   generates the client + zod schemas         │  lib/db               │
                                              └──────────────────────┘
                                          + node-cron daily reminder job
                                          + Nodemailer (SMTP) + ExcelJS
```

**Contract-first flow:** `lib/api-spec/openapi.yaml` is the source of truth for the API contract. **Orval** generates the React Query hooks (`@workspace/api-client-react`) and Zod schemas (`@workspace/api-zod`) from it. The frontend never hand-writes API calls — it imports generated hooks.

### 2.2 Technology stack

| Layer | Technology |
|-------|-----------|
| Monorepo | pnpm workspaces (`artifacts/*`, `lib/*`, `scripts`) |
| Language | TypeScript 5.9 (Node.js 24) |
| Frontend | React 19, Vite 7, TailwindCSS 4, Radix UI / shadcn-style components |
| Routing (FE) | **Wouter** 3.x (lightweight) |
| Data fetching (FE) | TanStack React Query 5 (via generated hooks) |
| Forms (FE) | React Hook Form 7 + Zod resolvers |
| Backend | Express 5, Pino / pino-http logging |
| Auth | JWT (jsonwebtoken, **8h** expiry) + bcrypt (12 rounds) |
| Database | **SQLite via better-sqlite3**, Drizzle ORM 0.45 |
| Validation | Zod (`zod/v4`), drizzle-zod |
| Email | Nodemailer (SMTP, runtime-configured via the settings table) |
| Scheduler | node-cron (daily `1 0 * * *` reminder job) |
| Excel export | ExcelJS |
| API codegen | Orval (OpenAPI 3.1 → React Query hooks + Zod) |
| Build | esbuild (API server), Vite (frontend) |

> ⚠️ **Important — stack drift:** The older docs (`replit.md`, `PROJECT_HEALTH_AUDIT.md`, `LOCAL_SETUP_GUIDE.md`) describe **PostgreSQL**. That is **stale**. The live system uses **SQLite** (`lib/db/data/app.db`). A **Prisma + Azure SQL Server** schema also exists under `lib/db/prisma/` but is **NOT active** — it is a placeholder for a planned future migration. See [§10](#10-known-issues--technical-debt).

### 2.3 Frontend components

Located in `artifacts/probation-tracker/src/`:
- **`App.tsx`** — Wouter routing + role-based route guards; React Query client setup; injects the JWT into the generated client via `setAuthTokenGetter`.
- **`lib/auth.tsx`** — Auth context: login/logout, token persistence in `localStorage` (`"token"`), current-user fetch via `useGetMe`.
- **`components/layout.tsx`** — Responsive sidebar/nav (role-conditional items), user badge, sign-out.
- **`components/status-badge.tsx`** — Colour-coded status pills for employee and task statuses.
- **`pages/`** — `login`, `dashboard`, `employee-detail`, `employee-new`, `my-probation`, `users`, `settings`, `not-found`.
- Styling: TailwindCSS 4; UI primitives from Radix; toasts via Sonner; animations via Framer Motion; icons via lucide-react.

### 2.4 Backend components

Located in `artifacts/api-server/src/`:
- **`index.ts`** — loads env, starts Express on `PORT`, starts the reminder cron job.
- **`app.ts`** — middleware stack: pino-http logging → CORS (all origins) → JSON/urlencoded body parsing → routes mounted at `/api`.
- **`middleware/auth.ts`** — `requireAuth` (verifies Bearer JWT, attaches `req.user`) and `requireRole(...roles)`.
- **`routes/`** — `health`, `auth`, `users`, `employees`, `tasks`, `reports`, `settings`, `dashboard` (+ `index.ts` router mounting).
- **`services/emailService.ts`** — Nodemailer transport (config from settings table); pre-deadline + overdue escalation emails.
- **`services/excelService.ts`** — ExcelJS report generation (all employees or one employee).
- **`jobs/reminderJob.ts`** — daily cron; computes due/overdue windows, sends reminders, dedupes via `email_logs`, marks overdue tasks.
- **`seed.ts`** — creates the initial HR admin user.

### 2.5 Database structure

SQLite single-file DB at `lib/db/data/app.db`. Schema defined with Drizzle in `lib/db/src/schema/`. Six tables — see [§5](#5-database-documentation).

### 2.6 External integrations

- **SMTP email** (Nodemailer) — host/port/user/pass stored in the `settings` table, editable at runtime via the Settings page. Used for reminders and escalations.
- **(Planned, inactive)** Azure SQL Server via Prisma — schema exists, not wired in.

---

## 3. User Roles & Permissions

There are **four roles** (`users.role` enum): `hr_admin`, `supervisor`, `trainer`, `employee`. A user may additionally be flagged `isDirector` (receives overdue escalation emails).

> Permissions are enforced **twice**: at the API (auth middleware + per-route role/scope checks) and in the UI (route guards + conditional rendering). The API is the authoritative boundary.

### 3.1 HR Admin (`hr_admin`)
- **Responsibilities:** Owns all probation data; creates employees and users; configures the system; runs reports.
- **Permissions:** Full CRUD on users, employees, and tasks (including all task metadata, marks, assignees, due dates, scored flag); apply task templates; org-wide & per-employee Excel export; read/update settings; send test email; toggle pre-confirmation meeting; change employee status.
- **Accessible modules:** Dashboard, Employee Management (incl. Add Employee), Employee Detail, Task Management, Users, Settings, Reports.

### 3.2 Supervisor (`supervisor`)
- **Responsibilities:** Evaluates and tracks the probation of employees they supervise.
- **Permissions:** View only **their own** employees (`employees.supervisorId === user.id`); add tasks for their own employees; submit **marks / completion** only for tasks where the task's `assigneeRole = "supervisor"` and they supervise the employee; export Excel for their own employees; read the user list (to pick evaluators). **Cannot** edit task metadata, create/delete users, or manage other teams.
- **Accessible modules:** Dashboard (scoped to "My Team"), Employee Detail (own team), Reports (own team).

### 3.3 Trainer (`trainer`)
- **Responsibilities:** Delivers and evaluates specific training tasks assigned to them, across any employee.
- **Permissions:** View employees/tasks **only where they are the assignee** (`monthly_tasks.assigneeRole = "trainer"` AND `assigneeUserId = user.id`); submit **marks / completion** only for those assigned tasks. **Cannot** create tasks, edit task metadata, or manage employees/users.
- **Accessible modules:** Dashboard (scoped to "My Trainees"), Employee Detail (assigned only).

### 3.4 Employee (`employee`)
- **Responsibilities:** Follows their own probation roadmap; read-only visibility into their progress.
- **Permissions:** View **only their own** probation timeline, tasks, marks, and milestone status. The **only** write capability is **uploading / managing file attachments on their own tasks** (see §4.10) — they may upload files and delete files they uploaded. No other write access.
- **Accessible modules:** My Probation only.
- ⚠️ Employee-to-record matching currently relies on **name matching** between the user and the employee record — see [§10](#10-known-issues--technical-debt).

### 3.5 Director flag (`isDirector`)
Not a separate role — a boolean on any user. Directors are CC'd on **overdue escalation** emails. The director email used for escalations comes from the `director_email` setting (and/or director users).

### 3.6 Permission matrix

| Capability | hr_admin | supervisor | trainer | employee |
|---|:--:|:--:|:--:|:--:|
| List users | ✓ | ✓ | ✗ | ✗ |
| Create / update / delete users | ✓ | ✗ | ✗ | ✗ |
| List employees | ✓ (all) | ✓ (own team) | ✓ (assigned) | ✓ (self) |
| Create / update / delete employees | ✓ | ✗ | ✗ | ✗ |
| View employee detail | ✓ | ✓ (own) | ✓ (assigned) | ✓ (self) |
| Create task | ✓ | ✓ (own team) | ✗ | ✗ |
| Edit task metadata (name, due, assignee, scored…) | ✓ | ✗ | ✗ | ✗ |
| Submit marks / completion | ✓ | ✓ (own, supervisor-assigned) | ✓ (assigned) | ✗ |
| View / download task attachments | ✓ | ✓ (own team) | ✓ (assigned) | ✓ (own tasks) |
| Upload task attachments | ✓ | ✓ (own team) | ✓ (assigned) | ✓ (own tasks) |
| Delete task attachments | ✓ (any) | ✓ (own uploads) | ✓ (own uploads) | ✓ (own uploads) |
| Apply task template | ✓ | ✗ | ✗ | ✗ |
| Toggle pre-confirmation meeting | ✓ | ✗ | ✗ | ✗ |
| Change employee status | ✓ | ✗ | ✗ | ✗ |
| Dashboard stats | ✓ (all) | ✓ (own team) | ✓ (assigned) | ✗ |
| Excel export | ✓ (all) | ✓ (own team) | ✗ | ✗ |
| Settings (read/update, test email) | ✓ | ✗ | ✗ | ✗ |

---

## 4. Functional Modules

### 4.1 Authentication
- **Purpose:** Secure login, role-aware redirect.
- **Workflow:** Login page → `POST /api/auth/login` → JWT (8h) stored in `localStorage` → token auto-injected on all requests → `GET /api/auth/me` rehydrates the current user on reload. Employees redirect to `/my-probation`; everyone else to `/dashboard`. Login is rate-limited (10 attempts / 15 min / IP).

### 4.2 Employee Management
- **Purpose:** Maintain probation employee records.
- **Features:** Create (`/employees/new`, HR only), edit/delete (dashboard modals, HR only), list (role-scoped), detail view.
- **Key fields:** emp number, name, position, department, personal grade, supervisor, probation start date, status, pre-confirmation-meeting-held flag.
- **Screens:** Employee New form; Dashboard directory table; Employee Detail.
- **Business rules:** `empNumber` is unique; status ∈ {active, confirmed, extended, terminated}; deleting an employee cascades to their tasks.

### 4.3 Probation Tracking & 6-Month Roadmap
- **Purpose:** The core domain — track each employee across 6 months of training/evaluation.
- **Features:** An accordion of 6 months on the Employee Detail page; each month shows its tasks, average marks, completion/overdue badges, and a calculated due date (`probationStartDate + N months`). Month 3 surfaces the **pre-confirmation meeting** banner; month 6 drives the **confirmation decision**.
- **Workflows:** HR creates an employee → applies the default task template (auto-dated across the 6 months) → supervisors/trainers evaluate tasks month by month → month-3 meeting is recorded → month-6 status set to confirmed/extended/terminated.
- **Business rules:** see [§8](#8-business-rules).

### 4.4 Task Management & Evaluations
- **Purpose:** Define and evaluate individual training tasks.
- **Task types:** **Scored** (marks 0–100) vs **Non-scored** (completed yes/no), controlled by `isScored`.
- **Fields:** task name, description, month number (1–6), due date (auto from month), evaluator (`assigneeRole` + `assigneeUserId`, a supervisor or trainer), resource person (`resourcePersonId` — a user **or** the employee themselves), evaluation techniques (JSON array), training techniques (JSON array).
- **Evaluator model:** The selected evaluator drives who can submit marks. Picking the evaluator from the combined supervisor/trainer list sets `assigneeRole` automatically from that user's role.
- **Default template** (HR, "Apply Template"): 12 tasks across the 6 months — M1: Excel (scored), HRIS (non-scored); M2: Finance/SOMT/SCMT/Stores/Workshop visits + SOMT/SCMT process (non-scored); M4: Sales Field Visit; M5: ASSD + ASSD Field Visit. Applying a template does not remove existing tasks.
- **Submission side-effects:** Saving marks (scored) or marking completed (non-scored) sets `status = "submitted"` and stamps `submittedAt`.

### 4.5 Dashboard & Analytics
- **Purpose:** Probation health at a glance, computed server-side and scoped to the viewer's role.
- **Metrics:** total employees on probation, overdue employees (broken down by month 1–6), pre-confirmation due this month / completed / overdue, confirmation due this month / due within 30 days / overdue, extended count, confirmed count, active count.
- **Directory table:** sortable/searchable employee grid with the 12 template task columns and per-task status/marks cells; HR sees edit/delete/export, supervisors/trainers see a read-only scoped view ("My Team" / "My Trainees").
- **Marks colour threshold (system-wide):** scored marks and average scores render **green when ≥ 70** and **red when < 70**. Applied consistently to the dashboard directory task-mark cells, the Employee Detail per-month "Avg" badge and "Overall Average", and the My Probation per-month Avg, per-task Score, and overall average. (This is a display convention only — it does not affect any pass/fail or confirmation logic.)

### 4.6 Reports (Excel)
- **Purpose:** Exportable probation reports.
- **Features:** Org-wide export (`GET /api/reports/excel`, HR) and single-employee export (`GET /api/reports/excel/:employeeId`, HR or owning supervisor). Sheet has fixed employee columns + 4 columns per month (Training Goal, Due Date, Marks, Status), with colour-coded status cells.

### 4.7 Notifications (Email Reminders)
- **Purpose:** Proactively chase upcoming and overdue tasks.
- **Engine:** daily cron at **00:01** (`1 0 * * *`).
- **Pre-deadline reminder:** when a task is **within 5 working days** of its due date (and not overdue, and not already sent) → emails the **evaluator (supervisor/trainer)** and the **employee**.
- **Overdue escalation:** when a task is **≥ 1 day past due** (and not already sent) → emails evaluator + employee, **CC director**; also flips the task `status` to `overdue`.
- **Deduplication:** each task gets at most one reminder of each type, tracked in `email_logs`.

### 4.8 User Management
- **Purpose:** HR manages system accounts.
- **Features:** list, create (name, email, password, role, isDirector), delete. Passwords hashed with bcrypt (12 rounds); emails normalised to lowercase and unique.

### 4.9 Settings
- **Purpose:** Runtime configuration (no redeploy needed).
- **Fields:** company name, director email, SMTP host/port/user/pass.
- **Features:** read/update (HR only); **Test Email** button verifies the SMTP connection and sends a test message.

### 4.10 Task Attachments
- **Purpose:** Let users attach supporting files to a monthly task as evidence of completion (documents, images, certificates, reports).
- **Storage:** files are stored **as BLOBs inside the SQLite DB** (`task_attachments.content`), keeping the system a single-file DB — see §5.
- **Limits:** **10 MB** per file; allowed types = PDF, Office (doc/docx/xls/xlsx/ppt/pptx), images (png/jpg/jpeg/gif/webp), txt/csv. Enforced both client-side (instant feedback) and server-side (authoritative, via multer `fileFilter` + `limits`).
- **Access (authorization):** per-task via `canAccessTask` (`api-server/src/lib/taskAccess.ts`) — the task's **employee**, that employee's **supervisor**, the **trainer assigned to the task**, and **HR** may view/download/upload. **Delete** is restricted to the **uploader** or **HR**.
- **Employee identity:** employee ownership is resolved through the new `employees.user_id` link (preferred), falling back to name-matching for records not yet linked (see §10.4). HR sets the link via the "Linked User Account" field on the employee create/edit forms.
- **UI:** an "Attachments" section on each task card — on **My Probation** (employee's upload surface) and on **Employee Detail** task rows (HR/supervisor/trainer). Each file shows name/size/uploader/date with download and (permitted) delete actions.
- **Audit:** uploads and deletes are recorded in the audit log under the `task` entity (the filename is captured in the summary).

---

## 5. Database Documentation

**Engine:** SQLite (better-sqlite3). **File:** `lib/db/data/app.db` (override with `DATABASE_PATH`). **ORM:** Drizzle (`lib/db/src/schema/*.ts`). IDs are UUID text (except `settings.id`, autoincrement int). Timestamps stored as integer epoch.

### 5.1 Tables

**`users`**
| Column | Type | Notes |
|---|---|---|
| id | text PK | UUID |
| name | text | not null |
| email | text | **unique**, not null, lowercased |
| password_hash | text | bcrypt (12 rounds) |
| role | text enum | `hr_admin` \| `supervisor` \| `trainer` \| `employee` |
| is_director | int(bool) | default false |
| created_at | int(ts) | auto |

**`employees`**
| Column | Type | Notes |
|---|---|---|
| id | text PK | UUID |
| emp_number | text | **unique**, not null |
| emp_name | text | not null |
| position | text | not null |
| department | text | not null |
| personal_grade | text enum | `JUNIOR MANAGEMENT` \| `EXECUTIVE` \| `FM AND STATION` \| `SENIOR EXECUTIVE` (nullable) |
| supervisor_id | text FK→users.id | nullable |
| user_id | text FK→users.id | nullable, ON DELETE SET NULL; the login account this employee uses (authorizes their own-record/task access; see §10.4) |
| probation_start_date | text | `YYYY-MM-DD` |
| status | text enum | `active` (default) \| `confirmed` \| `extended` \| `terminated` |
| pre_confirmation_meeting_held | int(bool) | default false |
| created_at | int(ts) | auto |

**`monthly_tasks`**
| Column | Type | Notes |
|---|---|---|
| id | text PK | UUID |
| employee_id | text FK→employees.id | **ON DELETE CASCADE**, not null |
| month_number | int | **CHECK 1–6** |
| task_name | text | not null |
| description | text | nullable |
| evaluation_techniques | text(json) | string[] |
| training_techniques | text(json) | string[] |
| due_date | text | `YYYY-MM-DD`, not null |
| marks | int | nullable, **CHECK NULL or 0–100** |
| status | text enum | `pending` (default) \| `submitted` \| `overdue` |
| assignee_role | text enum | `supervisor` (default) \| `trainer` |
| assignee_user_id | text FK→users.id | ON DELETE SET NULL |
| resource_person_id | text | **intentionally NOT a FK** — may hold a user id OR the employee's own id |
| is_scored | int(bool) | default true |
| completed | int(bool) | nullable (non-scored tasks) |
| submitted_at | int(ts) | nullable |
| updated_by | text FK→users.id | nullable; set on **any** edit (not a reliable "who marked it") |
| marked_by | text FK→users.id | nullable; the user who **entered the marks / completion** (set only on marks/completion submit, cleared when a non-scored task is un-completed) |
| created_at | int(ts) | auto |

**`task_attachments`**
| Column | Type | Notes |
|---|---|---|
| id | text PK | UUID |
| task_id | text FK→monthly_tasks.id | **ON DELETE CASCADE**, not null |
| file_name | text | sanitized original name |
| mime_type | text | not null |
| size_bytes | int | not null |
| content | blob | the raw file bytes (≤ 10 MB) |
| uploaded_by | text FK→users.id | ON DELETE SET NULL |
| uploaded_by_name | text | denormalized uploader name |
| created_at | int(ts) | auto |

**`email_logs`**
| Column | Type | Notes |
|---|---|---|
| id | text PK | UUID |
| employee_id | text FK→employees.id | nullable |
| task_id | text FK→monthly_tasks.id | nullable |
| reminder_type | text enum | `pre_deadline_reminder` \| `overdue_escalation` |
| sent_at | int(ts) | auto |
| recipients | text(json) | string[] of emails |

**`settings`**
| Column | Type | Notes |
|---|---|---|
| id | int PK | autoincrement |
| key | text | **unique**, not null |
| value | text | not null |

Known keys: `company_name`, `director_email`, `smtp_host`, `smtp_port`, `smtp_user`, `smtp_pass`.

### 5.2 Relationships
- `employees.supervisor_id → users.id`
- `employees.user_id → users.id` (set null) — the employee's login account
- `monthly_tasks.employee_id → employees.id` (cascade delete)
- `task_attachments.task_id → monthly_tasks.id` (cascade delete — files vanish with the task/employee)
- `task_attachments.uploaded_by → users.id` (set null)
- `monthly_tasks.assignee_user_id → users.id` (set null)
- `monthly_tasks.updated_by → users.id`
- `monthly_tasks.marked_by → users.id` (who entered the marks/completion)
- `email_logs.employee_id → employees.id`, `email_logs.task_id → monthly_tasks.id`
- `monthly_tasks.resource_person_id` — **deliberately unconstrained** (polymorphic: user or employee).

### 5.3 Constraints & important business logic in the schema
- `monthly_tasks.month_number BETWEEN 1 AND 6` (CHECK).
- `monthly_tasks.marks IS NULL OR BETWEEN 0 AND 100` (CHECK).
- Unique: `users.email`, `employees.emp_number`, `settings.key`.

---

## 6. API Documentation

**Base URL:** `/api` (frontend dev proxies `/api/*` → `http://localhost:3000`). **Auth:** Bearer JWT in `Authorization` header for all endpoints except `/healthz` and `/auth/login`. **Contract:** `lib/api-spec/openapi.yaml` (OpenAPI 3.1).

### 6.1 Authentication & errors
- **Auth header:** `Authorization: Bearer <jwt>`. Token payload: `{ id, email, role, name }`, expiry 8h.
- **Common errors:** `400` validation, `401` missing/invalid token or bad credentials, `403` role/scope denied, `404` not found, `409` unique conflict, `429` login rate limit, `500` server error. Errors are JSON `{ "error": "message" }`.

### 6.2 Endpoints

| Method & Path | Auth / Role | Purpose |
|---|---|---|
| `GET /api/healthz` | public | Health check → `{ status: "ok" }` |
| `POST /api/auth/login` | public (rate-limited) | Login → `{ token, user }` |
| `GET /api/auth/me` | any auth | Current user |
| `GET /api/users` | hr_admin, supervisor | List users |
| `POST /api/users` | hr_admin | Create user |
| `PUT /api/users/:id` | hr_admin | Update user |
| `DELETE /api/users/:id` | hr_admin | Delete user |
| `GET /api/employees` | any auth (role-scoped) | List employees (filters: department, status, supervisorId) |
| `POST /api/employees` | hr_admin | Create employee |
| `GET /api/employees/:id` | any auth (role-scoped) | Employee + tasks grouped by month |
| `PUT /api/employees/:id` | hr_admin | Update employee |
| `DELETE /api/employees/:id` | hr_admin | Delete employee (cascades tasks) |
| `GET /api/tasks/by-employees` | hr_admin/supervisor/trainer | Flat task list, role-scoped |
| `GET /api/employees/:id/tasks` | any auth (role-scoped) | Tasks grouped by month (detailed) |
| `POST /api/employees/:id/tasks` | hr_admin, supervisor (own) | Create task |
| `POST /api/employees/:id/tasks/apply-template` | hr_admin | Bulk-create tasks from template |
| `PUT /api/tasks/:taskId` | role-scoped | Update task (HR: any field; supervisor/trainer: marks/completion only) |
| `DELETE /api/tasks/:taskId` | hr_admin | Delete task |
| `POST /api/tasks/:taskId/attachments` | task-accessor (employee/supervisor/trainer/HR) | Upload a file (multipart `file`, ≤10 MB, type-restricted) |
| `GET /api/tasks/:taskId/attachments` | task-accessor | List attachment metadata (no bytes) |
| `GET /api/tasks/:taskId/attachments/:attId/download` | task-accessor | Download the file bytes |
| `DELETE /api/tasks/:taskId/attachments/:attId` | uploader or hr_admin | Delete an attachment |
| `GET /api/reports/excel` | hr_admin | Org-wide Excel |
| `GET /api/reports/excel/:employeeId` | hr_admin, supervisor (own) | Single-employee Excel |
| `GET /api/settings` | hr_admin | Read settings (key/value map) |
| `PUT /api/settings` | hr_admin | Upsert settings |
| `POST /api/settings/test-email` | hr_admin | Verify SMTP + send test email |
| `GET /api/dashboard/stats` | hr_admin/supervisor/trainer (role-scoped) | Dashboard analytics |

### 6.3 Request/response examples

**Login**
```http
POST /api/auth/login
Content-Type: application/json

{ "email": "admin@aipl.com", "password": "Admin@1234" }
```
```json
200 OK
{ "token": "<jwt>", "user": { "id": "…", "name": "…", "email": "admin@aipl.com", "role": "hr_admin", "isDirector": true } }
```

**Create task**
```http
POST /api/employees/{employeeId}/tasks
Authorization: Bearer <jwt>
Content-Type: application/json

{
  "monthNumber": 1,
  "taskName": "Excel Proficiency",
  "description": "Pivot tables & formulas",
  "dueDate": "2026-07-01",
  "assigneeRole": "trainer",
  "assigneeUserId": "<userId>",
  "resourcePersonId": "<userId-or-employeeId>",
  "isScored": true,
  "evaluationTechniques": ["Presentations", "Practical Sessions"],
  "trainingTechniques": ["Workshops"]
}
```
```json
201 Created
{ "id": "…", "employeeId": "…", "monthNumber": 1, "status": "pending", "isScored": true, ... }
```
> `resourcePersonId` may be a user id **or** the probation employee's own id (e.g. self-study). `assigneeRole` is auto-synced to the chosen evaluator's role.

**Submit marks (supervisor/trainer)**
```http
PUT /api/tasks/{taskId}
Authorization: Bearer <jwt>

{ "marks": 85 }
```
Sets `status = "submitted"`, stamps `submittedAt`. (Non-scored tasks send `{ "completed": true }` instead.)

### 6.4 Regenerating the API client
After editing `lib/api-spec/openapi.yaml`:
```powershell
pnpm --filter @workspace/api-spec run codegen
```
This regenerates `@workspace/api-client-react` (React Query hooks) and `@workspace/api-zod` (Zod schemas). **Never** hand-edit files under `*/generated/`.

---

## 7. Configuration & Environment Setup

### 7.1 Prerequisites
- Node.js 24+, pnpm (`npm i -g pnpm`). No external database server needed (SQLite is file-based).

### 7.2 Installation
```powershell
pnpm install
pnpm --filter @workspace/db run push      # create/sync the SQLite schema
pnpm --filter @workspace/api-server run seed   # create the initial HR admin
```

### 7.3 Run (two terminals)
```powershell
# Terminal 1 — API (http://localhost:3000)
pnpm --filter @workspace/api-server run dev

# Terminal 2 — Frontend (http://localhost:5173)
pnpm --filter @workspace/probation-tracker run dev
```
Then open http://localhost:5173.

### 7.4 Default credentials
- **Seed (authoritative):** `admin@aipl.com` / `Admin@1234` (role `hr_admin`, `isDirector = true`) — created by `artifacts/api-server/src/seed.ts`.
- ⚠️ Older docs reference `admin@aipl.lk` / `admin123` — that is **stale**. **Change the seeded password before any non-local use.**

### 7.5 Environment variables

| File | Var | Purpose |
|---|---|---|
| root `.env` & `artifacts/api-server/.env` | `DATABASE_PATH` | SQLite file path (e.g. `../../lib/db/data/app.db`) |
| | `PORT` | API port (3000) |
| | `NODE_ENV` | `development` / `production` |
| | `JWT_SECRET` | JWT signing secret — **must change in production** |
| | `LOG_LEVEL` | pino level (info/debug/warn/error) |
| `artifacts/probation-tracker/.env` | `PORT` | Vite dev port (5173) |
| | `BASE_PATH` | URL base path (`/`) |
| `lib/db/.env` | `DATABASE_PATH` | SQLite path for Drizzle Kit |
| | `DATABASE_URL` | **legacy/inactive** Azure SQL placeholder for Prisma |

> SMTP credentials are **not** env vars in normal operation — they live in the `settings` table and are edited via the Settings UI. (A commented SMTP block exists in root `.env` for ad-hoc testing only.)

### 7.6 Database commands
```powershell
pnpm --filter @workspace/db run generate   # generate migration from schema
pnpm --filter @workspace/db run migrate     # apply migrations
pnpm --filter @workspace/db run push        # push schema (no migration files)
pnpm --filter @workspace/db run push-force  # force push (may drop/recreate)
```

### 7.7 Build / deployment
- **API:** `pnpm --filter @workspace/api-server run build` → `dist/index.mjs` (esbuild); run with `start`.
- **Frontend:** `pnpm --filter @workspace/probation-tracker run build` → `dist/public/` (static; served by any static host / reverse proxy that forwards `/api` to the API server).
- **Required services in prod:** the Node API process, the SQLite file on a persistent volume, and an SMTP account for email. The cron reminder job runs inside the API process — ensure the process stays alive (e.g. a process manager).

---

## 8. Business Rules

1. **Probation length is 6 months.** Tasks are bucketed into months 1–6 (DB CHECK enforces the range).
2. **Task due dates** are derived as `probationStartDate + monthNumber months` (template + UI compute this; due date is informational/auto, not freely edited in the create/edit task UI).
3. **Scored vs non-scored:** `isScored = true` → marks 0–100 (CHECK enforced); `isScored = false` → boolean `completed`. A task uses one or the other, never both.
4. **Submission semantics:** entering valid marks (scored) or marking completed (non-scored) sets `status = "submitted"` and stamps `submittedAt`. Un-completing a non-scored task reverts to `pending` and clears `submittedAt`.
5. **Evaluator drives marking rights:** the task's `assigneeRole`/`assigneeUserId` (a supervisor or trainer) determines who may submit marks. `assigneeRole` is auto-derived from the chosen evaluator's user role. If no evaluator is chosen for a supervisor task, it defaults to the employee's supervisor.
6. **Resource person is polymorphic:** `resourcePersonId` may reference a user (supervisor/trainer) **or** the probation employee themselves; it is intentionally not a foreign key.
7. **Pre-confirmation meeting (month 3):** must be recorded via `preConfirmationMeetingHeld` (HR toggles). If the employee passes the 3-month mark with the meeting not held, they appear as **overdue pre-confirmation** on the dashboard.
8. **Confirmation decision (month 6):** at/after the 6-month mark, HR sets status to `confirmed`, `extended`, or `terminated`. Past 6 months while still `active` → **overdue confirmation**. Confirmation due within 30 days is surfaced on the dashboard.
9. **Overdue tasks:** any non-submitted task past its due date is overdue; the reminder job flips `status = "overdue"` and the dashboard counts overdue employees by month.
10. **Email reminders:**
    - Pre-deadline reminder fires when within **5 working days** (Mon–Fri) of the due date, not yet overdue, once per task.
    - Overdue escalation fires at **≥ 1 day** overdue, once per task, CC the director.
    - `email_logs` prevents duplicate sends of each type per task.
11. **Role scoping (data visibility):** supervisors see only their team; trainers see only employees they're assigned tasks on; employees see only themselves; HR sees everything. Enforced server-side on every list/detail/stats/report endpoint.
12. **Auth:** JWT 8h expiry; passwords bcrypt-hashed (12 rounds); emails unique and lowercased; login rate-limited to 10/15min/IP.

---

## 9. Recent Changes

> Chronological. Add a new row at the top for every change (see [§13](#13-maintenance-protocol)).

| Date | Feature / Change | Reason | Impacted modules |
|---|---|---|---|
| 2026-06-05 | **Per-task file attachments.** Users can upload supporting files (documents, images, certificates, reports) against a monthly task. Bytes stored as BLOBs in a new `task_attachments` table (FK → `monthly_tasks` ON DELETE CASCADE); 10 MB cap + MIME allowlist enforced client- and server-side (multer `memoryStorage`). New endpoints `POST/GET/GET …/download/DELETE /api/tasks/:taskId/attachments`, authorized per-task via `canAccessTask` (`api-server/src/lib/taskAccess.ts`): the task's employee, their supervisor, the task's trainer, and HR may view/download/upload; delete is uploader-or-HR. **This grants the `employee` role its first write capability** (upload/manage own task files) — see §3.4/§3.6. Added an explicit **`employees.user_id`** FK (backfilled by unique name match; settable via a new "Linked User Account" field on employee create/edit) to authorize employee ownership robustly, with name-matching kept as fallback. Client uses hand-written hooks (`lib/api-client-react/src/manual/task-attachments.ts`, FormData upload + blob download) — no OpenAPI/orval change, mirroring the audit feature. UI: an "Attachments" section on each task card in My Probation and Employee Detail (new `components/task-attachments.tsx`). Schema applied to the live DB via direct DDL (drizzle migration `0006_*` for fresh installs); uploads/deletes audited under the `task` entity. | Requirement: employees must be able to upload and manage attachments for their assigned tasks, visible only to themselves, their supervisor, their trainer, and HR. | Schema (`task_attachments`, `employees.user_id`), Tasks API (+4 endpoints), Employees API (userId plumbing), generated-free client hooks, My Probation & Employee Detail & Dashboard & Employee New UI, roles/permissions |
| 2026-06-05 | **Marks colour threshold at 70%.** Scored marks and average scores now render **green when ≥ 70** and **red when < 70**, replacing the previous 3-tier dashboard scheme (≥75 green / ≥50 blue / <50 red) and the static blue average badges. Applied consistently across the dashboard directory task-mark cells (`dashboard.tsx`), the Employee Detail per-month "Avg" badge + "Overall Average" (`employee-detail.tsx`), and the My Probation per-month Avg, per-task Score, and overall average (`my-probation.tsx`). "No marks yet"/empty states keep their neutral styling. Frontend-only (no schema/API/business-rule change); it is a display convention and does not affect pass/fail or confirmation logic. | Requirement: marks below 70% should read as red (failing) and 70%+ as green; the old threshold was 50%. | Dashboard UI, Employee Detail UI, My Probation UI |
| 2026-06-03 | **Company header on exported reports.** `generateExcelReport()` now prepends two merged, centered header rows above the column headers: the **company name** (read from the `company_name` setting, rendered UPPERCASE → "ANALYTICAL INSTRUMENTS (PVT) LTD"; falls back to the registered name if unset) and a report subtitle ("Probation Report — All Employees" or "Employee Probation Report"). Covers both downloadable files (the only exports in the system): all-employees `GET /reports/excel` and single-employee `GET /reports/excel/:employeeId`. Header-row styling/border logic re-pointed from hardcoded row 1 to the (now shifted) header row. Verified by generating a real workbook and reading rows back: row 1 = company name (merged A1:AE1), row 2 = subtitle, row 3 = column headers, row 4+ = data. | Requirement: all exported/downloaded documents must display the company name in a header. | Excel report service, Reports API (both export endpoints) |
| 2026-06-03 | **Soft-delete (archive) for users.** Added nullable `users.deleted_at` (timestamp). `DELETE /users/:id` now sets `deleted_at` instead of hard-deleting — the row is retained so historical references (task `marked_by`/`updated_by`/`assignee_user_id`, employee `supervisor_id`, `employee_audit.changed_by`) keep resolving the user's name/email. `GET /users` filters `deleted_at IS NULL` (so archived users vanish from active lists and assignment dropdowns); `POST /auth/login` rejects archived users (same generic "Invalid credentials"). Added a guard so HR can't archive their own account. Frontend: the delete action is now labelled **Archive** with an explanatory confirm + "User archived" toast. No OpenAPI/client change (response shapes unchanged). Column applied to the live DB via additive `ALTER TABLE` (migration `0003_*` for fresh installs). Verified: api-server + frontend typecheck clean for new code; live-DB roundtrip confirmed archived users are excluded from the list + blocked from login while their name/email still resolves. **Caveats:** existing JWTs remain valid until 8h expiry (no per-request DB check — matches prior behaviour); `users.email` stays UNIQUE, so re-creating a user with an archived user's email returns 409 (email is intentionally not freed, to preserve historical identity). | Requirement: deleting a user must retain evaluation data attributed to them, resolvable to a name/email. | Schema (`users`), Users API (`DELETE`, list), Auth (login), User Management UI |
| 2026-06-03 | **Audit trail for employee record edits.** New append-only `employee_audit` table (`employee_id` FK → employees ON DELETE cascade, `changed_by` FK → users ON DELETE set null, denormalised `changed_by_name`, `field`, `old_value`, `new_value`, `changed_at`). `PUT /employees/:id` now diffs the before/after row and writes one entry per changed field (supervisor IDs resolved to names; booleans rendered Yes/No; audit failures are logged, never block the update). New `GET /employees/:id/audit` (hr_admin) returns history newest-first; OpenAPI `EmployeeAuditEntry` schema + path added and Orval client regenerated. **Employee Detail** shows a "Change History" card (HR only). Table added to the live DB via additive `CREATE TABLE` (drizzle migration `0002_*` generated for fresh installs; **don't** run `drizzle-kit migrate` against the live DB — it carries pre-existing column drift). Verified: libs + api-server + frontend typecheck clean for the new code; SQL insert/ordered-select roundtrip confirmed. | Requirement: every change to an employee record (incl. supervisor reassignment, probation-start correction) must be logged. | Schema (`employee_audit`), Employee API (`PUT` + new `GET …/audit`), OpenAPI/generated client, Employee Detail UI |
| 2026-06-02 | **Capture & display who entered task marks.** Added `monthly_tasks.marked_by` (FK → users.id), set in `PUT /tasks/:taskId` whenever marks (scored) or completion (non-scored) are submitted — by supervisor, trainer, or HR — and cleared when a non-scored task is un-completed (distinct from the ambiguous `updated_by`). `GET /employees/:id/tasks` now joins and returns `markedBy` + `markedByName`; OpenAPI `Task` schema extended and the Orval client regenerated. The **Employee Detail** page shows "Marked by {name}" under each task's marks input / completion toggle (per decision, not surfaced on the dashboard, My Probation, or Excel). Column added to the live DB via additive `ALTER TABLE` (drizzle-kit `push` is unusable here — it errors on pre-existing index drift). Also fixed a `TS2308` duplicate-export regression in `lib/api-zod/src/index.ts` surfaced when codegen ran under the bumped Orval (v8.8.1). Verified: libs + api-server + frontend all build clean; join resolves names; 37 task rows intact. | Requirement to record the evaluator who scored each task. | Schema (`monthly_tasks`), Task API (read + write), OpenAPI/generated client, Employee Detail UI |
| 2026-06-02 | **Repo cleanup (audit Tier 1+2 + stale docs).** Removed regenerable/junk artifacts (`create-task-debug.log`, the `app.db` backup, all `lib/*/dist` build outputs, Replit `.local/` state); removed unused deps `react-icons` (frontend) and `cookie-parser` + `@types/cookie-parser` (api-server) — `-58` packages from the lockfile; removed unused asset `public/opengraph.jpg`; deleted stale PostgreSQL-era docs (`replit.md`, `PROJECT_HEALTH_AUDIT.md`, `LOCAL_SETUP_GUIDE.md`, `QUICKSTART.md`, `AIPL_Probation_Tracker_Documentation.md`, `setup.ps1`, `attached_assets/`). Lib `dist` outputs regenerated via `tsc --build --force`; both apps free of new typecheck errors (pre-existing `TS7006` implicit-any errors remain, untouched). | Reduce clutter and dependency surface; `handover.md` is now the single doc source. | Build outputs, dependencies, documentation |
| 2026-06-02 | **Fixed `monthly_tasks.resource_person_id` foreign-key crash.** The live SQLite DB had a stray `REFERENCES users(id)` constraint on `resource_person_id` that contradicted the code schema (which intentionally treats it as polymorphic). Selecting the employee as resource person caused `FOREIGN KEY constraint failed` on task creation. Rebuilt the table to drop the constraint (32 rows preserved; backup at `lib/db/data/app.db.bak-*`). Removed temporary debug logging from `tasks.ts`. | Task creation was failing (500) whenever the probation employee was chosen as resource person. | Database (`monthly_tasks`), Task Management API (`POST /employees/:id/tasks`) |
| 2026-06-02 | **Created this `handover.md`** as the single source of truth; documented the SQLite (not PostgreSQL) reality and the new trainer role. | Consolidate knowledge transfer; existing docs were stale. | Documentation |
| (prev) | **Allow trainers to access the dashboard and employee details** (commit `0dd5be1`). | Trainers needed visibility into the employees/tasks they evaluate. | Roles/permissions, Dashboard, Employee Detail, backend scoping |
| (prev) | **Fix error when editing tasks by adding missing task properties** (commit `8e97f05`). | Editing tasks errored due to missing fields. | Task Management |
| (prev) | **Add trainer role and improve task assignment** (commit `06cd99a`). | Introduce the trainer evaluator alongside supervisors. | Roles, Task Management, schema (`assignee_role`/`assignee_user_id`) |

---

## 10. Known Issues & Technical Debt

1. **Stale documentation (PostgreSQL).** ✅ Resolved 2026-06-02 — the old PostgreSQL-era docs (`replit.md`, `PROJECT_HEALTH_AUDIT.md`, `LOCAL_SETUP_GUIDE.md`, `QUICKSTART.md`, `AIPL_Probation_Tracker_Documentation.md`, `setup.ps1`) were deleted. `handover.md` is now the single source of truth.
2. **Dual ORM / inactive Prisma.** `lib/db/prisma/` (Azure SQL Server) and Prisma scripts in `lib/db/package.json` are present but **not used** at runtime. `lib/db/.env` carries a placeholder `DATABASE_URL`. Either complete the migration deliberately or remove the dead Prisma assets to avoid confusion.
3. **Schema drift risk (the bug just fixed).** Columns `evaluation_techniques`, `training_techniques`, `resource_person_id` were added to the live DB ad-hoc (not via migration files), which is how the stray FK appeared. **Always change schema via Drizzle migrations**, and re-apply the resource-person FK drop in any other environment that still carries it.
4. **Employee↔user matching by name.** ⚠️ Partially mitigated 2026-06-05 — an explicit `employees.user_id` FK now exists and is used to authorize task-attachment access (`api-server/src/lib/taskAccess.ts`), with name-matching kept only as a fallback for unlinked records. **Still outstanding:** the older read-scoping paths (`employees.ts` list scoping, `my-probation` self-resolution) continue to use name-matching — migrate them to `user_id` to fully retire the fragile match. Ensure every employee has its `user_id` set (via the employee create/edit "Linked User Account" field).
5. **Default secrets.** `JWT_SECRET` defaults to a known string and the seeded admin password is well-known. Must be changed before any shared/production deployment.
6. **CORS is wide open** (`cors()` with no allowlist) — fine for local dev, tighten for production.
7. **No automated test suite** is present in the repo. Changes are validated manually.
8. **Multiple working-copy folders** (`… - Copy - Copy`) suggest ad-hoc branching on disk; prefer Git branches.
9. **Email reminder timezone.** Cron runs at server-local `00:01`; date math is calendar-based without explicit timezone normalisation — verify behaviour matches the intended (Sri Lanka) timezone in production.

---

## 11. Future Enhancements

- **Configurable task templates & techniques** (DB-driven instead of hardcoded in the frontend).
- **Explicit employee→user link** to replace name matching.
- **Complete the Azure SQL Server migration** (or remove Prisma) for a server-grade DB and concurrency.
- **Audit trail / history** — ✅ employee record edits are now logged (`employee_audit`, 2026-06-03). Still outstanding: extend the same pattern to **task marks/status changes** (currently only `markedBy`/`updatedBy`).
- **In-app notifications** mirroring the email reminders.
- **Automated tests** (API integration + frontend component/e2e).
- **Configurable probation length & milestones** (not all roles may be 6 months).
- **Bulk import** of employees from Excel/CSV (mirrors the legacy process being replaced).
- **Production hardening:** CORS allowlist, secret management, rate limiting beyond login, HTTPS/reverse-proxy guidance.

---

## 12. Handover Notes

- **Contract-first is intentional.** The OpenAPI spec drives the generated client and Zod schemas. Change `openapi.yaml`, run codegen, then implement the route — keeping the three in sync. Don't edit generated files.
- **The 6-month roadmap is the heart of the domain.** Most features (dashboard metrics, reports, reminders, milestones) derive from `monthly_tasks` + `probationStartDate`. Understand that model first.
- **`resourcePersonId` is deliberately not a FK.** Don't "fix" it by adding a foreign key — it is polymorphic (user *or* employee). The 2026-06-02 incident was caused by exactly such a constraint sneaking into the live DB.
- **Two permission layers.** UI guards are for UX; the API is the real security boundary. When adding endpoints, replicate the role + ownership scoping pattern used in `employees.ts` / `tasks.ts`.
- **SQLite is the live DB**, not PostgreSQL. The file lives at `lib/db/data/app.db`; back it up before schema surgery (a backup convention `app.db.bak-<timestamp>` is already in use).
- **Assumptions:** single company (AIPL), single timezone, low concurrency (SQLite is adequate at current scale), email optional (system works without SMTP configured — reminders simply won't send).
- **Director is a flag, not a role.** Escalation recipients come from the `director_email` setting and/or `isDirector` users.

---

## 13. Maintenance Protocol

**This file must always reflect the current state of the system.** Whenever any of the following happen, update `handover.md` in the same change:

- New feature added · existing feature modified
- Database schema changed · API changed · business rule changed
- User role or permission changed · UI/UX workflow changed
- Bug fix affecting functionality
- Third-party integration added/removed · deployment/infra change

**For every update:**
1. Edit the relevant section(s) above so they remain accurate.
2. Add a dated row to **[§9 Recent Changes](#9-recent-changes)** (Date · Feature/Change · Reason · Impacted modules).
3. Update the **Last updated** date at the top.
4. Never leave implemented functionality undocumented.

> Tip: to make this automatic, a `Stop`/post-edit hook can remind the agent to update `handover.md` — see the `update-config` skill for configuring `settings.json` hooks.
