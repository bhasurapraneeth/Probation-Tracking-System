# Probation Tracker

Probation Tracker is a full-stack TypeScript monorepo for managing employee probation, monthly training tasks, evaluations, dashboards, email reminders, and Excel reporting.

## Repository layout

- `package.json` — root workspace scripts and shared dev dependencies.
- `pnpm-workspace.yaml` — monorepo package config and native build policy.
- `artifacts/api-server` — backend API server using Express 5, Drizzle ORM, SQLite, cron jobs, and Excel report export.
- `artifacts/probation-tracker` — frontend React + Vite application.
- `lib/api-client-react` — generated React client hooks for the API.
- `lib/api-zod` — generated Zod schema helpers.
- `lib/db` — shared database layer using Drizzle + better-sqlite3.
- `api-spec` — OpenAPI contract definitions and generator config.
- `handover.md` — project documentation and architecture notes.

## Requirements

- Node.js 18+ (Node 20/24 recommended)
- `pnpm` package manager
- Git (optional, for repository setup)

## Quick setup

From the repository root:

```bash
pnpm install
```

If `pnpm` is not installed, install it via Corepack or NPM:

```bash
corepack enable
corepack prepare pnpm@latest --activate
```

## Environment

The backend uses dotenv configuration. The most important values are:

- `PORT` — backend server port (default `3000`)
- `DATABASE_PATH` — SQLite database path (default `./data/app.db`)
- `JWT_SECRET` — JSON Web Token secret (default `probation-tracker-secret-key`)

A default `.env` file is already present in `artifacts/api-server`. Update any values before deploying.

The frontend uses Vite and proxies `/api` requests to the backend at `http://localhost:3000` by default.

## Run the backend

From the repository root:

```bash
pnpm --filter @workspace/api-server run build
pnpm --filter @workspace/api-server run start
```

Or during development:

```bash
pnpm --filter @workspace/api-server run dev
```

If you want to use the root helper script instead:

```bash
pnpm run dev
```

## Run the frontend

From the repository root:

```bash
pnpm --filter @workspace/probation-tracker run dev
```

By default the frontend starts on `http://localhost:5173` and proxies API calls to `http://localhost:3000/api`.

## Seed initial admin user

To create the seeded administrator account:

```bash
pnpm --filter @workspace/api-server run seed
```

Default seeded credentials:

- Email: `admin@aipl.com`
- Password: `Admin@1234`
- Role: `hr_admin`

> Important: Change the seeded password and `JWT_SECRET` before sharing or deploying to a real environment.

## Build for production

Frontend build:

```bash
pnpm --filter @workspace/probation-tracker run build
```

Backend build:

```bash
pnpm --filter @workspace/api-server run build
```

## Useful commands

- `pnpm install` — install all workspace dependencies
- `pnpm run dev` — start the backend development server from the root
- `pnpm --filter @workspace/probation-tracker run dev` — run the frontend dev server
- `pnpm --filter @workspace/api-server run start` — start the compiled backend
- `pnpm --filter @workspace/api-server run seed` — seed the admin account
- `pnpm run typecheck` — run type checking across the workspace

## Notes

- The backend persists data to SQLite via `better-sqlite3`.
- Excel report export is generated with `exceljs`.
- Email reminders are sent through `nodemailer` using SMTP settings.
- `handover.md` contains deeper architectural, configuration, and domain details.

## Recommended cleanup

- Remove or rotate known default secrets before deployment.
- Confirm the backend port `3000` is available or change `PORT`.
- If you do not need legacy Prisma assets, `lib/db/prisma` can be treated as inactive.
