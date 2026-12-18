# SAM — School Administration Manager

A school administration platform with a **React + TypeScript + Tailwind CSS** frontend and an **Express + Node.js + TypeScript** backend.

> See [`docs/PROJECT_DESCRIPTION.md`](docs/PROJECT_DESCRIPTION.md) for the full product specification, domain model, architecture, and build roadmap, and [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md) for the step-by-step build plan.

## Project Structure

```
SAM/
├── frontend/   # React + Vite + TypeScript + Tailwind CSS v4
└── backend/   # Express + Node.js + TypeScript API
```

## Prerequisites

- [Node.js](https://nodejs.org/) >= 20
- npm (bundled with Node.js)

## Getting Started

Install dependencies for both apps:

```bash
cd frontend && npm install
cd ../backend && npm install
```

### Backend

Copy the example environment file, then start the dev server (auto-restarts on changes):

```bash
cd backend
cp .env.example .env
npm run dev
```

The API listens on `http://localhost:5000` (configurable via `PORT` in `.env`). Sanity check:

```bash
curl http://localhost:5000/api/health
```

### Frontend

In a separate terminal:

```bash
cd frontend
npm run dev
```

The app runs at `http://localhost:5173`.

### Routes

| Route           | Page                                          |
| --------------- | --------------------------------------------- |
| `/` (or `#/`)   | Public landing page                           |
| `#/signup`      | Sign-up page (placeholder — coming soon)      |

## Available Scripts

### `frontend/`

| Script           | Description                      |
| ---------------- | -------------------------------- |
| `npm run dev`    | Start the Vite dev server        |
| `npm run build`  | Type-check and build for production |
| `npm run preview`| Preview the production build    |
| `npm run lint`   | Lint the codebase                |

### `backend/`

| Script              | Description                        |
| ------------------- | ---------------------------------- |
| `npm run dev`       | Start dev server with auto-reload  |
| `npm run build`     | Compile TypeScript to `dist/`      |
| `npm start`         | Run the compiled production build  |
| `npm run typecheck` | Type-check without emitting output |
