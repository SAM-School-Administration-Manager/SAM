# SAM — School Administration Manager

A school administration platform with a **React + TypeScript + Tailwind CSS** frontend and an **Express + Node.js + TypeScript** backend.

> See [`docs/PROJECT_DESCRIPTION.md`](docs/PROJECT_DESCRIPTION.md) for the full product specification, domain model, architecture, and build roadmap, [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md) for the step-by-step build plan, [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for the production deployment guide/checklist, and [`docs/OPERATIONS.md`](docs/OPERATIONS.md) for backups, health checks, and incident runbooks.

## Project Structure

```
SAM/
├── docker-compose.yml   # local PostgreSQL 16 database
├── frontend/            # React + Vite + TypeScript + Tailwind CSS v4
└── backend/             # Express + Node.js + TypeScript API + Prisma
```

## Prerequisites

- [Node.js](https://nodejs.org/) >= 20
- npm (bundled with Node.js)
- [Docker](https://www.docker.com/) with Compose (for local Postgres)

## Getting Started

### 1. Start the database

From the repo root:

```bash
docker compose up -d db
```

This starts PostgreSQL 16 in `sam-postgres` and maps it to **localhost:5435** (the local database is `sam`; the test database `sam_test` is created automatically on first boot).

### 2. Backend

Copy the example environment file and fill in local values (at least 32-character random JWT secrets), then prepare Prisma and start the API:

```bash
cd backend
npm install
cp .env.example .env
npm run prisma:generate
npm run prisma:migrate
npm run db:seed
npm run dev
```

This creates the quick demo school (`demo`) and a richer `greenfield` demo school
(classes, subjects, 2025/2026 session with 3 terms, students with verified
channels, Term 1 scores and published results, fee invoices/payments,
announcements, site pages and timetable), plus the platform super-admin. The
seed is idempotent and never drops data. Demo credentials (local only — change
or remove in any shared/production environment):

- Platform admin: `platform@sam.local` / `ChangeMe123!`
- Demo school admin: `admin@demo.sam.local` / `ChangeMe123!`
- Greenfield admin: `admin@greenfield.sam.local` / `ChangeMe123!`
- Greenfield staff: `staff1@greenfield.sam.local`, `staff2@greenfield.sam.local` / `ChangeMe123!`
- Greenfield students: admission nos `GRN-2025-001` … `GRN-2025-006` / `ChangeMe123!`

The API listens on `http://localhost:5000` (configurable via `PORT` in `.env`). Sanity check:

```bash
curl http://localhost:5000/api/health
curl http://localhost:5000/api/health/ready
```

### Phase 8 integrations & platform admin

- **Providers default to safe mock drivers.** Set `EMAIL_PROVIDER=resend|smtp`
  (with `RESEND_API_KEY` / `EMAIL_FROM` or `SMTP_*`), `SMS_PROVIDER=termii`
  (`TERMII_API_KEY`, `TERMII_SENDER_ID`), `WHATSAPP_PROVIDER=meta`
  (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, optional template vars) and
  `STORAGE_DRIVER=s3` (`S3_*`) only in the environment that should send real
  messages/store real files. See `backend/.env.example` for every variable and
  [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for provider setup. Tests and
  default dev never call external networks.
- **Platform admin API** is under `/api/platform` (login with the platform user
  via `/api/auth/login`): schools list/detail/create/suspend/activate/modules,
  module defaults, audit logs, billing overview/invoices and existing billing
  controls. Platform admins do not need a school membership.
- **Exports:** `GET /api/schools/:schoolId/students/export` (Excel),
  `GET /api/schools/:schoolId/results/report-cards/export?classArmId=&termId=`
  (Excel), `GET /api/schools/:schoolId/fees/payments/export` (Excel; invoices
  export already exists), `GET /api/schools/:schoolId/site/export` (JSON) and
  `GET /api/schools/:schoolId/export` (full school data JSON without password
  hashes/tokens).
- **Hardening:** rate limits (`RATE_LIMIT_*`, automatically inert in tests),
  dynamic CORS for `*.APP_BASE_DOMAIN` + verified custom domains, structured
  JSON logging with `x-request-id`, readiness health check, and notification
  preferences (`GET/PUT /api/notifications/preferences`).

### 3. Frontend

In a separate terminal:

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

The app runs at `http://localhost:5173`. `VITE_API_URL` defaults to `http://localhost:5000/api` and `VITE_ROOT_DOMAIN` to `localhost` (used for school subdomain previews like `your-school.localhost`).

## Routes

| Route          | Page                                                                   |
| -------------- | ---------------------------------------------------------------------- |
| `/`            | Public marketing landing page                                      |
| `/signup`      | School sign-up (creates admin user, school, slug and session)      |
| `/login`       | Email + password login                                             |
| `/onboarding`  | Admin onboarding checklist (requires login; hosts required password change) |
| `/admin`       | School admin dashboard shell (requires `SCHOOL_ADMIN` membership)  |
| `*`            | Not-found page                                                     |

Auth uses a short-lived JWT access token held in memory and a rotating refresh token (hash stored in Postgres) kept in `localStorage`; the API client refreshes expired access tokens automatically.

## Available Scripts

### `frontend/`

| Script           | Description                                                |
| ---------------- | ---------------------------------------------------------- |
| `npm run dev`    | Start the Vite dev server                                  |
| `npm run build`  | Type-check and build for production                        |
| `npm run preview`| Preview the production build                               |
| `npm run lint`   | Lint the codebase with oxlint                              |
| `npm test`       | Run Vitest + Testing Library tests                         |

### `backend/`

| Script              | Description                                                 |
| ------------------- | ----------------------------------------------------------- |
| `npm run dev`       | Start dev server with auto-reload                           |
| `npm run build`     | Compile TypeScript to `dist/`                               |
| `npm start`         | Run the compiled production build                           |
| `npm run typecheck` | Type-check without emitting output                          |
| `npm run prisma:generate` | Generate the Prisma client                             |
| `npm run prisma:migrate`  | Apply/create local dev migrations                      |
| `npm run db:seed`   | Seed platform admin, demo school and rich Greenfield demo school (idempotent; `npx tsx prisma/seed.ts` also works) |
| `npm test`          | Run Vitest + Supertest against the `sam_test` database      |

Backend tests use `TEST_DATABASE_URL` (default `postgresql://sam:sam@localhost:5435/sam_test`) and apply migrations to that test database at startup.

### CI

GitHub Actions (`.github/workflows/ci.yml`) runs frontend lint/build/test and
backend typecheck/build/test against a Postgres 16 service (with `prisma migrate
deploy` and mock provider drivers; no external network calls). Deployment is
documented but not automated/live: see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
and [`docs/OPERATIONS.md`](docs/OPERATIONS.md).
