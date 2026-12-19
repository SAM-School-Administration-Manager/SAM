# AGENTS.md — SAM working agreement

This file is for **everyone** who works in this repository: human contributors and AI agents alike. Follow it. When it conflicts with a direct instruction from the owner, the owner wins.

## 1. Source of truth

Read these before making changes:

- `README.md` — setup commands, scripts, current routes.
- `docs/PROJECT_DESCRIPTION.md` — product spec: vision, roles, modules, domain model, security decisions.
- `docs/IMPLEMENTATION_PLAN.md` — build order, locked architecture decisions, per-phase tasks, exit criteria.

If the code and the docs disagree, or if two docs disagree, **stop and ask**. Do not silently pick one or "fix" the docs to match the code.

## 2. Golden rules

1. **Build in phase order.** Each phase must leave the app runnable and testable. Do not jump ahead to a later phase.
2. **Phase gate — stop after every phase.** Build only the current phase. When it is complete and verified, stop and hand it over to the owner to test. Do not start the next phase until the owner has tested it and given corrections or approval. Apply the owner's corrections to the current phase before continuing.
3. **No dead-end UIs.** A feature is not done until it goes schema → API → guard → UI → test.
4. **Enforce rules server-side.** Forced student onboarding (password change + verified recovery channel), tenant isolation, role scoping, fee-gated results, and plan limits are never UI-only.
5. **Ask, don't assume.** When the docs leave a decision open, stop and ask the owner. Do not pick a "reasonable default", do not implement both options, and do not record a decision in the docs unless explicitly told to. Current open decisions include: student-phone uniqueness, fee-gating scope, student login routing, root domain, SMS/WhatsApp providers, plan prices/limits, report-card template, and deployment target.
6. **Do not commit, push, or open PRs unless explicitly asked.** When asked, use the task-ID convention below.
7. **Secrets stay in `.env`.** Never commit secrets, keys, or real credentials. `.env.example` documents what is required. Never log tokens, passwords, or OTPs in production code (dev mock drivers are the exception).

## 3. Task IDs (additive — do not restructure the plan)

Task IDs are derived from the existing phase structure; they do not replace it.

- Format: `P<phase>.<section>.<item>`
- `P0` = Phase 0 — Foundation; `P1` = Phase 1 — Records & onboarding; etc.
- `<section>` = the existing numbered task heading (e.g. `0.4` = "Auth & school-creation API").
- `<item>` = the position of the checkbox under that heading, in its current order.

Example: `P0.4.2` = Phase 0 → task `0.4` → its 2nd checkbox (`POST /api/auth/login`).

**Keep the phase headings, numbering and checklist order exactly as they are.** If IDs are added to the plan, prefix them onto the existing lines (`- [ ] **P0.4.2** POST ...`); never renumber phases, split tasks, merge tasks, or reorder checklists. Use the same IDs in status reports and, when asked to work on a task:

- branch: `feat/P0.4-signup-api`
- commit: `feat(P0.4): add signup API`

## 4. Definition of done (per task)

A task is done only when all of these hold:

- Implementation is end to end (schema, migration, API, validation, guard, UI, audit where sensitive).
- `zod` validation on every endpoint; school scope derived from verified membership, never from a client-supplied ID.
- Sensitive actions are audit logged: results publication, score overrides, admin password reset, fee adjustments, announcements deletion, plan/school changes, support access.
- All runnable checks pass, executed **from the package directory** (there is no root-level script):
  - `frontend/`: `npm run lint` and `npm run build`
  - `backend/`: `npm run typecheck` and `npm run build`
  - tests: not installed yet; once `vitest` is added (Phase 0.1), run the test suite in both packages before calling anything done.
- The app still starts and the phase's exit criteria still hold.

Never claim a task is done on intent alone. If a check cannot run, say so explicitly.

## 5. Progress marking

- When (and only when) a task meets the Definition of done, tick its checkbox in `docs/IMPLEMENTATION_PLAN.md`: `- [ ]` → `- [x]`.
- Tick nested items individually as they land. Tick a parent heading only when **all** its nested checkboxes are ticked.
- The only permitted edit to the plan while marking progress is the checkbox character. Preserve wording, phase headings, task IDs and order.
- If a task is blocked, stubbed, or depends on a later phase (e.g. the fee-gating hook in P3.4 against a stub `FeeStatusService`), leave it unticked and report the dependency and reason.
- Do not edit the spec text, architecture decisions, phase order, or open-decisions table without being asked.

## 6. Repo conventions

- **Monorepo:** `frontend/` (React 19 + TS + Vite + Tailwind v4) and `backend/` (Express 5 + TS) have separate `package.json` files. Run npm commands inside the relevant directory.
- **Node:** >= 20, npm. Install per package.
- **Environment:** copy each package's `.env.example` to `.env` locally before running the backend. Never commit `.env`.
- **Backend layout:** follow the target layout in `docs/IMPLEMENTATION_PLAN.md` (`config/`, `lib/`, `middleware/`, `modules/`, `routes/`, `workers/`). APIs are REST JSON under `/api`; keep `/api/health`.
- **Error shape:** `{ error: { code, message, details? } }` with consistent HTTP statuses.
- **Frontend layout:** follow the target layout (`app/`, `lib/`, `layouts/`, `pages/`, `components/`). Real `react-router-dom` paths replace the current hash router in Phase 0; do not add new routes to the hash router.
- **UI:** bespoke Tailwind components using the existing tokens in `frontend/src/index.css`; no component library. Use the existing `Brand` and icon components rather than duplicating them.
- **Integrations:** all external providers (Paystack, email, SMS, WhatsApp, storage) go behind adapter interfaces with mock/console drivers for dev. Wiring live keys is configuration, not a reason to change business logic.
- **Style:** match the surrounding code. Avoid unnecessary comments and dead code. Prefer small, reviewable changes scoped to the task ID you are working on.

## 7. Current repo state (verify before assuming anything exists)

- Backend: Express 5 + TS scaffold, only `/api/health`. No database, auth, or business logic yet.
- Frontend: responsive marketing landing, placeholder `#/signup`, brand assets, minimal hash router in `src/App.tsx`.
- No Postgres/Prisma, no tests, no CI workflow, no deployments yet. `docker compose` + Postgres 16 and `vitest` are planned in Phase 0, not present.
- Check the actual tree and package scripts before describing a command or file as available.

## 8. Stop and ask before

- implementing anything affected by an open decision, or any decision the docs leave unspecified;
- docs and code (or docs and docs) disagree;
- changing phase order, architecture decisions, spec text, or the open-decisions table;
- adding credentials, provider keys, or spending money;
- any destructive or outward-facing action: deploy, publish, send real messages/emails/SMS, delete data, or reset a real student's password;
- a task cannot be verified with the checks above.

Asking early is cheaper than rework. Do not guess.
