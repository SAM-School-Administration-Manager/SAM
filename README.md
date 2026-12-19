# SAM — School Administration Manager

A school administration platform with a **React + TypeScript + Tailwind CSS** frontend and an **Express + Node.js + TypeScript** backend.

> See [`docs/PROJECT_DESCRIPTION.md`](docs/PROJECT_DESCRIPTION.md) for the full product specification, domain model, architecture, and build roadmap, and [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md) for the step-by-step build plan.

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

`db:seed` creates the platform super-admin and one demo school/admin using the `SEED_*` values in `.env`.

The API listens on `http://localhost:5000` (configurable via `PORT` in `.env`). Sanity check:

```bash
curl http://localhost:5000/api/health
```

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
| `npm run db:seed`   | Seed the platform admin and demo school                     |
| `npm test`          | Run Vitest + Supertest against the `sam_test` database      |

Backend tests use `TEST_DATABASE_URL` (default `postgresql://sam:sam@localhost:5435/sam_test`) and apply migrations to that test database at startup.
