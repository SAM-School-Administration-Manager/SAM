# SAM — Implementation Plan

> Companion to [`PROJECT_DESCRIPTION.md`](PROJECT_DESCRIPTION.md). This is the build order from the current repo state to a live, billable product. Tasks are written as checklists so we can tick them off as we go.

## Starting Point (as of this plan)

- **Frontend:** React 19 + TS + Vite + Tailwind v4. Marketing landing page (`/` hash route), placeholder `#/signup`, brand logo + favicon, local images. Minimal hash router in `src/App.tsx`.
- **Backend:** Express 5 + TS. Only `/api/health` exists. `cors`, `helmet`, `morgan`, `dotenv` installed. No database, auth, or business logic.
- **Monorepo:** `frontend/` and `backend/` with separate `package.json` files. No shared types package yet.
- **Deployment:** none yet.

## Guiding Principles

1. **Demo-ready MVP first, real integrations later behind adapters.** Every phase leaves the app runnable and testable.
2. **No dead-end UIs.** Every feature goes end-to-end (schema → API → guard → UI → test) before moving on.
3. **Enforce rules server-side.** Forced password change, mandatory recovery channel, fee-gated results, role scoping, tenant isolation, plan limits — never UI-only.
4. **Boring, portable stack.** Postgres + Prisma + Express + React; no exotic infra before pilots demand it.
5. **Data is the school's.** Everything exportable; nothing destructive on non-renewal (read-only grace mode).
6. **Definition of done per task:** code + validation + permission checks + audit where sensitive + tests where logic matters + `npm run build` & `npm run lint` pass in `frontend/` and `backend/` typechecks.

---

## Architecture Decisions (locked for the build)

| Area | Decision |
| --- | --- |
| Database | PostgreSQL 16 + Prisma ORM; local Postgres via `docker compose` |
| Auth | JWT — short-lived access token (15m, in memory) + refresh token (30d, hashed in DB, stored in `localStorage` for MVP; httpOnly cookie upgrade noted for later) |
| Passwords | `argon2` hashing |
| Validation | `zod` request schemas on every endpoint |
| Frontend routing | `react-router-dom` replaces hash router (real paths needed for tenant sites + dashboards) |
| Frontend data | `@tanstack/react-query` for server state + small `fetch` wrapper with auto-refresh |
| UI | Bespoke React components with Tailwind v4 tokens already in `src/index.css` (no component library) |
| Drag & drop (builder) | `@dnd-kit/core` + `@dnd-kit/sortable` |
| Excel | `exceljs` (import parse + template/export generation); `multer` memory upload |
| Files | Local `backend/uploads/` in dev; S3-compatible adapter in prod (Phase 8) |
| Background jobs | DB `OutboxMessage` table + polling worker inside backend process (upgrade to BullMQ/Redis only if needed) |
| External providers | Adapter interfaces with `console`/mock dev drivers: Email (SMTP/Resend), SMS (Termii), WhatsApp (Meta Cloud API), Payments (Paystack) |
| Testing | Backend: `vitest` + `supertest` against a test DB; Frontend: `vitest` + Testing Library for logic, headless Chromium screenshots for visual checks |
| Tenant resolution | Backend + frontend detect school from hostname (`slug.ROOT_DOMAIN` or verified custom domain); dev uses `*.localhost` |
| API base | `/api/...` (keep existing `/api/health`) |
| Error shape | `{ error: { code, message, details? } }` with consistent HTTP statuses |

---

## Target Repo Layout

```
SAM/
├── docker-compose.yml              # postgres for local dev
├── docs/
│   ├── PROJECT_DESCRIPTION.md
│   └── IMPLEMENTATION_PLAN.md      # this file
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── migrations/
│   │   └── seed.ts
│   ├── src/
│   │   ├── config/env.ts           # zod-validated env
│   │   ├── lib/                    # prisma, jwt, password, errors, audit, storage
│   │   ├── middleware/             # auth, requireRole, requireMembership, onboardingGate, errorHandler, validate
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── schools/            # profile, settings, modules, domains, theme
│   │   │   ├── academic/           # sessions, terms, classes, subjects, assignments
│   │   │   ├── students/           # roster, import, credentials, admin reset
│   │   │   ├── staff/              # invites, profiles
│   │   │   ├── channels/           # announcement/recovery channels, OTP, linking
│   │   │   ├── announcements/
│   │   │   ├── notifications/      # in-app + outbox + providers/adapters
│   │   │   ├── results/
│   │   │   ├── fees/               # fee items, invoices, payments, paystack
│   │   │   ├── admissions/
│   │   │   ├── timetable/
│   │   │   ├── site/               # pages, blocks, public render data
│   │   │   ├── billing/            # plans, subscriptions, invoices, limits
│   │   │   └── platform/           # super-admin
│   │   ├── routes/index.ts
│   │   ├── workers/outbox.ts
│   │   ├── app.ts
│   │   └── index.ts
│   └── tests/
└── frontend/
    └── src/
        ├── app/                    # router, providers, guards
        ├── lib/                    # api client, auth store, format, host detection
        ├── layouts/                # MarketingLayout, AdminLayout, PortalLayout, AuthLayout
        ├── pages/
        │   ├── marketing/          # landing, signup, login, pricing
        │   ├── onboarding/
        │   ├── admin/              # dashboard + module pages + page builder
        │   ├── staff/
        │   ├── student/            # onboarding, results, announcements, channels, fees
        │   ├── public/             # tenant public site renderer + admissions form
        │   └── platform/           # super-admin
        └── components/             # Brand, icons, ui primitives, landing blocks, builder blocks
```

---

## Phase 0 — Foundation (DB, Auth, Tenant Shell)

**Goal:** a real user can sign up a school, log in, and see an empty admin dashboard. Real routing replaces hash routing.

### Tasks
- [ ] **0.1 Tooling & local infra**
  - [ ] Add `docker-compose.yml` (Postgres 16) with documented `docker compose up -d db`.
  - [ ] Backend deps: `prisma`, `@prisma/client`, `zod`, `argon2`, `jsonwebtoken`, `multer`, `exceljs`, `vitest`, `supertest`, `@types/*`.
  - [ ] Backend scripts: `prisma:generate`, `prisma:migrate`, `db:seed`, `test`.
  - [ ] Frontend deps: `react-router-dom`, `@tanstack/react-query`.
  - [ ] Expand `backend/.env.example` (DATABASE_URL, JWT secrets/TTLs, APP_BASE_DOMAIN, APP_URL, CORS, provider keys placeholders) and `frontend/.env.example` (VITE_API_URL, VITE_ROOT_DOMAIN).
- [ ] **0.2 Prisma schema v0 + migration + seed**
  - [ ] Models: `School` (name, slug, status, settings JSON, module flags), `Domain`, `User` (email?, phone?, passwordHash, name, mustChangePassword, platformRole), `Membership` (userId, schoolId, role enum, status), `RefreshToken` (hashed), `Invite`, `PasswordResetToken`, `AuditLog`.
  - [ ] Seed: platform super-admin + one demo school/admin.
- [ ] **0.3 Backend core**
  - [ ] `config/env.ts` validated with zod.
  - [ ] `lib/prisma.ts`, `lib/jwt.ts`, `lib/password.ts`, error classes + central error handler, `validate(schema)` middleware, async wrapper.
  - [ ] `requireAuth` (verifies JWT, loads user), `requireMembership` (school from params/header, verifies membership), `requireRole(...)`, onboarding gate middleware.
  - [ ] Audit log helper.
- [ ] **0.4 Auth & school-creation API**
  - [ ] `POST /api/auth/signup` — creates user + school + SCHOOL_ADMIN membership + default school settings + default site pages atomically (slug auto-generated, uniqueness checked; optional desired slug).
  - [ ] `POST /api/auth/login` — email + password (admins/staff); returns access + refresh tokens, active school, membership role.
  - [ ] `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me`.
  - [ ] `POST /api/auth/forgot-password` (stub response until channels exist), `POST /api/auth/reset-password`, `POST /api/auth/change-password`.
  - [ ] `GET /api/schools/:schoolId` + `PATCH` basic profile/settings.
  - [ ] Slug availability endpoint for signup UI.
  - [ ] Tests: signup, duplicate slug, login, refresh rotation, logout, bad credentials.
- [ ] **0.5 Frontend foundation**
  - [ ] Replace hash router with `react-router-dom`; preserve landing `/` and make `/signup` a real route.
  - [ ] API client (`fetch` wrapper, bearer token, auto-refresh on 401, typed errors) + React Query provider.
  - [ ] Auth store/context (`useAuth`: user, active school, role, login/logout/refresh).
  - [ ] Route guards: `RequireAuth`, `RequireRole`, onboarding gate redirect.
  - [ ] Real **Sign-up page** (full name, email, password, school name → auto slug preview) wired to API; redirect to `/onboarding` or `/admin`.
  - [ ] **Login page** (global `/login`; school-host login later supports admission-number identifier).
  - [ ] **Admin dashboard shell** (sidebar, topbar with logo/user menu, placeholder dashboard) using existing Tailwind tokens + brand.
  - [ ] Onboarding wizard skeleton (checklist steps, placeholder pages).
  - [ ] Update `LandingNav`/hero/footer CTA links from `#/signup` to `/signup` (and `#/` anchors to real sections).
- [ ] **0.6 Verification**
  - [ ] Signup → login → refresh → dashboard → logout works in browser (desktop + mobile screenshots).
  - [ ] `npm run build` + `npm run lint` pass; backend typecheck + tests pass.

**Exit criteria:** school self-signup and admin login work end-to-end; protected API rejects unauthenticated/wrong-role requests; marketing landing still intact.

---

## Phase 1 — Records & Mandatory Student Onboarding

**Goal:** a school can configure classes/terms/subjects, import students from Excel with credentials, invite teachers and assign them, and a student's first login forces password change + verification of a recovery/announcement channel. Admin can reset a locked-out student's password to phone number.

### Tasks
- [ ] **1.1 Schema additions**
  - [ ] `AcademicSession`, `Term` (current flag), `ClassArm` (level, arm/name), `Subject`, `ClassSubject`, `TeachingAssignment` (staffUserId, classArmId, subjectId).
  - [ ] `StudentProfile` (userId, admissionNo, classArmId, phone, gender, DOB, guardian, status) with unique `(schoolId, admissionNo)`.
  - [ ] `StaffProfile`.
  - [ ] `AnnouncementChannel` (schoolId, type EMAIL/SMS/WHATSAPP, value, verifiedAt, verification token/OTP) + `ChannelLink` (channel ↔ user, relationship) — the recovery/announcement channel entity.
  - [ ] `ImportJob` (file meta, status, report JSON).
  - [ ] User onboarding fields (or derive): `mustChangePassword`, recovery channel requirement via ChannelLink existence.
- [ ] **1.2 Admin setup APIs + UI**
  - [ ] School settings: profile (name, logo upload or URL, colours/theme base, contact, MGT emails), module toggles (`results`, `fees`, `announcements`, `admissions`, `timetable`, `website`).
  - [ ] Sessions & terms CRUD (set current term); classes/arms CRUD; subjects CRUD.
  - [ ] Clean admin section navigation + tables/forms.
- [ ] **1.3 Student Excel import**
  - [ ] Template download endpoint (`GET /api/schools/:schoolId/students/import/template` → Excel with required phone column, sample rows, instructions sheet).
  - [ ] Parse upload (`POST .../import/validate` → returns rows, per-row errors: missing/invalid phone, duplicate admission no, unknown class, duplicate phone policy; nothing persisted).
  - [ ] Commit (`POST .../import/commit`) with `ImportJob`; creates `User` (username = admission no, initial password = phone number via argon2), `StudentProfile`, membership STUDENT, `mustChangePassword = true`.
  - [ ] Credential slips export (Excel + printable view/PDF-friendly) with admission no + phone/initial password note.
  - [ ] Phone-number handling: validate Nigerian/international format; decide/document uniqueness or shared-phone behavior (see Open Decisions).
- [ ] **1.4 Student roster UI**
  - [ ] List/filter by class, search; add/edit student manually; deactivate/re-enable; view credentials (audit log for viewing/resets).
  - [ ] **Admin fallback reset** (`POST /api/schools/:schoolId/students/:id/reset-password`): sets password to student's phone, `mustChangePassword = true`, revokes refresh tokens, writes audit log; UI button with confirmation.
- [ ] **1.5 Staff invites & assignments**
  - [ ] `POST .../staff/invites` (email, role STAFF) → invite token + dev email adapter (log to console / file in dev); list pending/revoked; resend/revoke.
  - [ ] Invite acceptance page `/accept-invite?token=...`: set name + password → creates/attaches user + membership; invalidates invite.
  - [ ] Staff list UI + teaching assignment UI (class arm + subject per staff).
- [ ] **1.6 Student first-login onboarding (mandatory)**
  - [ ] Student login with **admission number + password** (school context resolved from host, or explicit school slug on global login).
  - [ ] Restricted onboarding routes: `/student/onboarding/password` then `/student/onboarding/channel`.
  - [ ] Backend gate: while `mustChangePassword` **or** no verified recovery channel, all API endpoints except change-password, channel add/verify/resend, me, logout are rejected (`403 ONBOARDING_REQUIRED`).
  - [ ] Change password: validates new password policy, sets `mustChangePassword = false`, revokes other sessions (optional).
  - [ ] Recovery channel verification: add email or phone/WhatsApp → send OTP via dev adapter (expose dev OTP in server logs / dev response) → verify → channel verified + linked; allow adding more later.
  - [ ] Complete onboarding → redirect to student portal shell.
- [ ] **1.7 Tests & verification**
  - [ ] Integration tests: import validation errors, successful import, login as student, gate blocks results/me portal endpoints pre-onboarding, forced change-password, channel verify unblocks, admin fallback reset forces change again.
  - [ ] Browser walkthrough with screenshots (admin import, credential slip, student onboarding).

**Exit criteria:** end-to-end school setup + student import + student first login + teacher invite/accept + assignment works; onboarding gate enforced in API tests.

---

## Phase 2 — Announcements, Notifications & Recovery

**Goal:** school/class/staff announcements delivered to in-app inbox + linked channels, proprietor oversight + MGT email copies, password reset via verified channels.

### Tasks
- [ ] **2.1 Schema**
  - [ ] `Announcement` (schoolId, authorId, scope SCHOOL/CLASS/STAFF, classArmId?, subject?, title, body, attachments JSON?, status DRAFT/PUBLISHED, publishedAt, isPublic? for site feed later).
  - [ ] `Notification` (userId, schoolId, type, title, body, link, readAt).
  - [ ] `OutboxMessage` (schoolId, announcementId?, kind, recipientUserId?, channelId?, provider, payload, status QUEUED/SENT/FAILED, attempts, lastError, sentAt).
  - [ ] `SchoolNotificationSetting` (MGT copy emails).
- [ ] **2.2 Announcements API + UIs**
  - [ ] Admin: create/edit/publish/delete SCHOOL-wide or STAFF announcements; view **oversight feed** of all class announcements (author, class, time, content) with filters.
  - [ ] Teacher: create class announcement only for assigned classes; edit/delete own.
  - [ ] Student/staff: announcements feed (school + own class/staff) with read state; in-app notification bell/inbox (mark read / mark all).
  - [ ] Target resolution: recipients = active students of target class(es) (or all school students / all staff).
- [ ] **2.3 Channel linking (beyond onboarding)**
  - [ ] Student/staff manage channels in profile: add, verify (OTP), remove, resend OTP; at least one verified channel required for students (cannot remove last verified).
  - [ ] Guardian/ward linking flow: same channel value added & OTP-verified from each ward's account (documented; many-to-many via ChannelLink unique per channel+user).
  - [ ] Normalize values (lowercase email, E.164 phone) before uniqueness.
- [ ] **2.4 Outbox worker + provider adapters**
  - [ ] Provider interfaces: `EmailProvider`, `SmsProvider`, `WhatsAppProvider`; dev drivers log/dump messages (and try/capture for tests); env selects driver.
  - [ ] `workers/outbox.ts` interval poller: batch claim, send, mark SENT/FAILED, exponential backoff/retry cap; started from `index.ts` (disabled in tests).
  - [ ] On announcement publish: create `Notification` rows for targeted users + enqueue `OutboxMessage`s for each verified linked channel per user + MGT email copy rows.
  - [ ] Delivery status visible to admins per announcement (counts + per-recipient failures).
- [ ] **2.5 Password reset via verified channels**
  - [ ] `forgot-password` (identifier admission no/email + school context): always generic response; if user + verified channel exist, create hashed single-use token (short expiry) and queue reset link message (email/SMS/WhatsApp adapter).
  - [ ] Public `/reset-password?token=...` page: set new password, revoke refresh tokens; link format works from all channels.
  - [ ] Tests: announcement fan-out counts/outbox statuses, MGT copy, teacher can't post to unassigned class, reset flow with mock provider, last-channel removal blocked.
- [ ] **2.6 Verification**
  - [ ] Browser walkthrough: teacher posts class announcement → student sees in-app + outbox mock logged; admin sees oversight + MGT email row; password reset via verified channel.

**Exit criteria:** announcements deliver end-to-end through outbox + mock adapters; oversight ready; recovery works.

---

## Phase 3 — Results Processing & Result Checker (with fee-gating hook)

**Goal:** schools configure grading, teachers enter scores, admin publishes, students view results; fee gating setting exists and is enforced through a shared fee-status service (full invoice logic lands in Phase 4).

### Tasks
- [ ] **3.1 Schema**
  - [ ] `GradingScheme` (per school, active), `GradeBand` (min, max, letter, remark/order).
  - [ ] `AssessmentComponent` (name, maxScore?/weight %, order) — school-level per term/level (decide: per school default; allow per-term? MVP school-level).
  - [ ] `Score` (studentId, subjectId, classArmId, termId, componentId, value, enteredBy, updatedAt, unique composite).
  - [ ] `ResultSummary` or compute-on-read + publish snapshot (recommend: compute + persist on process for stable published results; include total, grade, average, class position).
  - [ ] `ResultPublication` (classArmId, termId, status DRAFT/REVIEW/PUBLISHED, publishedBy/At).
- [ ] **3.2 Admin configuration UI/API**
  - [ ] Grading scheme editor (bands validate full range, no overlaps/gaps) + assessment components (weights/components must total 100 or explicit maxes; define rule: component max score sums to 100).
  - [ ] Term/session testing data ready from Phase 1.
- [ ] **3.3 Score entry & processing**
  - [ ] Teacher score grid (assigned class + subject + term): enter/edit per student per component; validation 0..max; save draft; submit/lock optional.
  - [ ] Admin view/override scores (audited); review screen with class broadsheet.
  - [ ] Processing action: compute totals, grades, average, class positions (dense/standard ranking policy documented), report card data; recompute on republish.
  - [ ] Publish/unpublish per class+term (audit log); published state immutable unless unpublished → recompute.
  - [ ] Exports: broadsheet Excel; report card printable page/PDF.
- [ ] **3.4 Student results UI**
  - [ ] Published results list by term; result/report card view.
  - [ ] `GET /api/.../results/me/:termId`: checks publication; checks school setting `resultsFeeGating` via `FeeStatusService` — if on and outstanding balance > 0 → `403 { code: 'FEE_GATING', balance }`; UI shows blocked state with balance and link to fees page.
  - [ ] Settings toggle in admin ("Require fees cleared to view results", default off).
  - [ ] In Phase 3, `FeeStatusService` returns zero balance until invoices exist; tests mock it.
- [ ] **3.5 Tests & verification**
  - [ ] Tests: grading boundary math, teacher only sees/edits assigned class+subject, score validation, position calculation, publish visibility, fee-gating block/allow (mocked invoices), broadsheet export smoke.
  - [ ] Browser walkthrough of full results flow.

**Exit criteria:** results entered, processed, published, checked by student; fee gating toggle enforces server-side.

---

## Phase 4 — Fees & Paystack

**Goal:** schools set up fee items, generate invoices, collect online via Paystack (settling to the school's Paystack account) or record offline payments, issue receipts, and fee gating uses real balances.

### Tasks
- [ ] **4.1 Schema**
  - [ ] `FeeItem` (schoolId, name, amount NGN, classArmIds?, termId?, dueDate).
  - [ ] `Invoice` (schoolId, studentId, termId, total, status UNPAID/PARTIAL/PAID, dueDate) + `InvoiceLine` (feeItem, amount).
  - [ ] `Payment` (invoiceId, studentId, amount, method PAYSTACK/CASH/TRANSFER, providerRef unique, status PENDING/SUCCESS/FAILED, paidAt, recordedBy, receiptNo).
  - [ ] School Paystack settings (subaccount code / account details) in school settings.
- [ ] **4.2 Admin fees UI/API**
  - [ ] Fee items CRUD per term/class; bulk invoice generation for a class/term (skip/skip existing; idempotent).
  - [ ] Invoices list/filter (class, status, term), student fee view, totals/outstanding dashboard, export.
  - [ ] Manual payment recording (cash/transfer + reference/note) → partial/full status transitions, receipt number, audit.
  - [ ] Receipts: printable/PDF + receipt email/notification to student channels.
- [ ] **4.3 Paystack integration**
  - [ ] Service abstraction `PaymentProvider` + `PaystackProvider`.
  - [ ] `POST /api/payments/paystack/initialize` (invoiceId) — server computes amount (never trust client), generates unique reference, initializes transaction (with `subaccount` if school configured, else platform key), returns authorization URL.
  - [ ] Callback route/page verifies reference via Paystack verify API (don't trust query params alone).
  - [ ] `POST /api/webhooks/paystack`: verify signature (`x-paystack-signature` HMAC), idempotently mark payment SUCCESS + invoice status, receipt notification; ignore/replay-safe.
  - [ ] Env: `PAYSTACK_SECRET_KEY`; dev mode with mock driver or Paystack test keys.
- [ ] **4.4 Student fees UI + gating integration**
  - [ ] Student sees invoices/outstanding, pay button → redirect to Paystack, return page shows status, payment history + receipts.
  - [ ] `FeeStatusService` real implementation (outstanding = unpaid/partial invoice balances for current/all terms policy — see Open Decisions); fee-gating tests updated to real invoices; UI blocked state links to fees.
- [ ] **4.5 Tests & verification**
  - [ ] Tests: invoice generation idempotency, manual payment partial→paid, Paystack initialize amount from server, webhook signature check + idempotent success, gating with real balance, refunds/overpayments edge (manual record > balance rejected or credit noted).

**Exit criteria:** a student can pay an invoice via Paystack test mode; admin can record offline payment; fee-gated result access matches real balances.

---

## Phase 5 — Public School Site, Page Builder & Domains

**Goal:** every school has a branded public site rendered from page-builder content, editable with drag-and-drop blocks, reachable at `slug.<root-domain>` or a verified custom domain.

### Tasks
- [ ] **5.1 Schema + defaults**
  - [ ] `SitePage` (schoolId, slug, title, status DRAFT/PUBLISHED, isHome, seo fields) + `SiteBlock` (pageId, type, order, config JSON, visible).
  - [ ] Theme fields on School (logo, primary/secondary colours, maybe font choice limited).
  - [ ] Default pages seeded on school creation (Home with hero/CTA, About, Contact, Admissions).
- [ ] **5.2 Public API + renderer**
  - [ ] `GET /api/public/school?host=` (or resolve via Host header) → school public profile + theme + published navigation.
  - [ ] `GET /api/public/sites/:schoolSlug/pages/:pageSlug` → published blocks only.
  - [ ] Public block renderer components (responsive): Hero, Rich Text, Image, Image+Text, Announcements/News feed (public announcements), Admissions CTA/form, Results Checker link, Contact, CTA banner, Gallery (optional stretch).
  - [ ] Tenant resolution in frontend: marketing app on root domain (landing, signup, login), tenant app on school host (`src/lib/host.ts`), dev support for `slug.localhost`.
  - [ ] Public site layout, logo/nav/footer per theme, login entry → `/login` on tenant host.
- [ ] **5.3 Page builder editor**
  - [ ] Admin `/admin/website`: pages list (create/rename/delete/publish toggle), editor canvas with ordered blocks, add block from library, select/edit in properties panel, drag reorder (`dnd-kit`), duplicate/delete, visibility toggle, desktop/mobile preview toggle.
  - [ ] Theme settings panel (logo upload using storage adapter, colours).
  - [ ] Unsaved changes indicator, save draft, publish.
- [ ] **5.4 Domains**
  - [ ] Admin domains UI: default `slug.<ROOT_DOMAIN>` shown; add custom domain → verification instructions (CNAME/A target), `POST .../domains/:id/verify` using DNS lookup, statuses PENDING/VERIFIED/FAILED.
  - [ ] Backend host→school resolution checks `Domain` table (subdomain derived from slug or verified custom domain); middleware for tenant hosts.
  - [ ] Deployment docs: wildcard DNS + wildcard TLS cert (Cloudflare or reverse proxy on-demand TLS), CORS dynamic allowlist for verified domains.
- [ ] **5.5 Tests & verification**
  - [ ] Tests: draft hidden from public, publish visible, reorder persists, domain verify logic (mock dns), tenant resolution by host/subdomain/custom domain.
  - [ ] Browser walkthrough: edit blocks, publish, view public site on `demo.localhost`; mobile + desktop screenshots.

**Exit criteria:** a school can build and publish its public site using drag-and-drop blocks and view it on its subdomain.

---

## Phase 6 — Admissions & Timetable

**Goal:** public admissions applications flow into an admin pipeline that can convert accepted applicants into students; admins manage class timetables visible to staff/students.

### Tasks
- [ ] **6.1 Admissions**
  - [ ] Schema: `AdmissionApplication` (schoolId, applicant/guardian details, answers JSON, class applied, status NEW/UNDER_REVIEW/ACCEPTED/REJECTED/WAITLISTED, notes, reviewedBy, convertedStudentId).
  - [ ] Public form block / page on school site → `POST /api/public/admissions` (rate-limited, validated, school from host/slug).
  - [ ] Admin admissions UI: list/filter by status, detail view, status transitions + notes, accept → create student profile/user + credentials (initial password = phone, forced onboarding) and optionally assign class; audit.
  - [ ] Admissions notification to MGT email (outbox).
- [ ] **6.2 Timetable**
  - [ ] Schema: `TimetablePeriod` (label, startTime, endTime, order), `TimetableSlot` (classArmId, dayOfWeek, periodId, subjectId, staffId?).
  - [ ] Admin period structure settings + class timetable grid editor (select cell → subject/teacher; detect teacher double-booking warnings).
  - [ ] Teacher "my schedule" view + student class timetable view; optional public widget later.
- [ ] **6.3 Tests & verification**
  - [ ] Tests: admissions submit public → admin accept converts with onboarding flags; timetable slot uniqueness, teacher conflict detection, role-scoped views.
  - [ ] Browser walkthrough public admissions → admin accept → student login; timetable edit + student view.

**Exit criteria:** admissions pipeline and class timetables work end-to-end for all roles.

---

## Phase 7 — Billing & Plan Enforcement

**Goal:** SAM can charge schools per term/year with tiered plans, enforce limits, and handle renewals gracefully without holding data hostage. (Model per monetization discussion: flat per-school, billed per term, annual discount, all modules included in paid tiers.)

### Tasks
- [ ] **7.1 Schema**
  - [ ] `Plan` (code, name, price NGN per term, student band max, features JSON e.g. customDomain, feePayments, smsCreditsAllowance, branding).
  - [ ] `Subscription` (schoolId, planId, status TRIAL/ACTIVE/PAST_DUE/GRACE/CANCELED, currentPeriodStart/End, billingCycle TERM/ANNUAL, cancelAtPeriodEnd, trialEndsAt).
  - [ ] `BillingInvoice` (schoolId, subscriptionId, amount, period, status, payment method/reference) + `BillingPayment` or reuse Payment with scope.
  - [ ] Plan limits config (student count check at term start with grace buffer; feature gates: custom domain, fees module, branding removal, SMS credits).
- [ ] **7.2 Subscription lifecycle**
  - [ ] On school signup: auto-create TRIAL subscription (e.g., 14 days or current term pilot) with plan limits.
  - [ ] Admin billing page: current plan, usage (student count), renewal date, invoices/receipts, plan upgrade/downgrade UI, pay renewal via Paystack (platform account — not school subaccount) + manual bank-transfer marking by platform admin.
  - [ ] Renewal reminders via email (outbox) at e.g. 14/7/1 days before period end.
  - [ ] Grace behavior: past due → 7-day grace → read-only mode (site stays up, admin can view/export/pay; write actions disabled). Never delete data. Downgrade at period end, not mid-term.
  - [ ] Plan limit enforcement middleware/helpers (e.g., free plan max students, custom domain requires paid plan, paid-only modules) with friendly upgrade messaging.
  - [ ] Platform admin billing controls: mark bank transfer paid, extend trial, set custom pricing/percentage discount for founding schools, comp subscription.
- [ ] **7.3 Pricing page & signup flow**
  - [ ] Public `/pricing` page with tiers + FAQ; signup picks plan (default free trial).
  - [ ] Feature comparison; links from landing.
- [ ] **7.4 Tests**
  - [ ] Tests: trial creation, limit checks (student cap, custom domain gate), webhook/manual billing payment renewal extends period, grace → read-only enforcement, no destructive downgrade, reminder scheduling.

**Exit criteria:** a new school starts on a trial, can pay for a plan, limits are enforced, and non-payment gracefully degrades to read-only.

---

## Phase 8 — Real Integrations, Platform Admin, Hardening & Pilot Launch

**Goal:** production-ready system deployed with real providers and 1–3 pilot schools onboarded.

### Tasks
- [ ] **8.1 Real provider wiring**
  - [ ] Email: Resend or SMTP adapter with verified sending domain; templates for invite, reset, announcement, receipt, MGT copy, billing reminders.
  - [ ] SMS: Termii (or chosen) adapter with sender ID + credits/usage tracking.
  - [ ] WhatsApp: Meta Cloud API adapter with approved templates; fallback behavior documented.
  - [ ] Paystack live keys + subaccount setup guide for schools; webhook URL config; test in test mode.
  - [ ] Storage: S3-compatible adapter for logos/uploads/attachments; file type/size validation; signed URLs.
  - [ ] Teacher/student optional notifications enum mapping.
- [ ] **8.2 Platform super-admin**
  - [ ] `/platform` console: schools list/search (status, plan, student count), suspend/activate (with reason, audited), view domains/subscriptions, module defaults, audit log viewer, create school manually, support impersonation (optional, audited + banner).
  - [ ] Separate auth/role guard for platform admins.
- [ ] **8.3 Security & reliability hardening**
  - [ ] Rate limiting on auth, OTP, forgot-password, admissions, public endpoints (in-memory or DB-backed).
  - [ ] CORS allowlist: root domain + wildcard subdomains + verified custom domains; helmet/CSP review.
  - [ ] Authorization audit: every school-scoped endpoint checks membership + role + resource ownership; student isolation tests.
  - [ ] Validation audit (all bodies/queries/params); SQL injection safe via Prisma; XSS safe (no dangerouslySetInnerHTML on user content; sanitize rich text).
  - [ ] Upload validation, signed storage access, secrets in `.env` only, password policy, session revocation on password change/reset.
  - [ ] Audit log coverage: results publish, score overrides, admin password reset, fee adjustments, plan/school changes, impersonation.
  - [ ] DB backups + restore check; health endpoints; structured logging; error tracking (Sentry optional); uptime monitoring.
  - [ ] Performance: pagination everywhere, DB indexes on FKs/composites, image compression, avoid N+1 in result/announcement fan-out; load-check class import & score processing.
- [ ] **8.4 Quality & demo readiness**
  - [ ] Integration test suite green in CI (GitHub Actions: lint, typecheck, build, tests).
  - [ ] Seed demo script with realistic school (classes, students, scores, invoices, announcements, site pages).
  - [ ] Accessibility pass (labels, focus states, keyboard builder reorder alternative buttons).
  - [ ] Frontend error boundaries, loading/empty/error states, toast notifications.
  - [ ] Export endpoints: students Excel, results broadsheet/report cards, invoices/payments, site content JSON, full school data export.
- [ ] **8.5 Deployment & pilot**
  - [ ] Deployment setup: backend (Node) + frontend static build + managed Postgres; envs staging/prod; migration run in deploy; HTTPS.
  - [ ] Wildcard DNS (`*.ROOT_DOMAIN`) + wildcard/on-demand TLS for custom domains; document setup for custom domains.
  - [ ] Production checklist: Paystack live, email domain SPF/DKIM/DMARC, SMS sender ID, WhatsApp templates, backups, monitoring, logging.
  - [ ] Onboard 2–3 pilot schools: import student Excel, configure terms/grading/fees, build/publish site, invite staff, train one admin, run a term's results + announcements; collect feedback and iterate.
  - [ ] Billing go-live: founding-school discounts, manual bank transfer reconciliation, then automated renewal via Paystack.

**Exit criteria:** live deployment with at least one pilot school using the platform for real announcements/results/fees; monitoring, backups, and plan billing active.

---

## Cross-Cutting Testing Strategy

- **Backend integration tests** (vitest + supertest, dedicated test DB, migrations before run):
  - Auth/token lifecycle, tenant isolation (school A cannot read school B), role matrix per module.
  - Mandatory student onboarding gates, admin reset, recovery channel minimum.
  - Import validation/commit, score math, fee gating, Paystack webhook signatures/idempotency, plan limits/grace mode.
- **Frontend:** unit tests for utilities (host detection, score/grade display, formatting) + Testing Library for critical forms; visual verification via headless Chromium screenshots at desktop (1440px) and mobile (390px) after each phase.
- **Manual demo script** per phase added to `docs/` or README; seed script makes demo state reproducible.

## Deployment Architecture (target)

- **Frontend:** static Vite build served from CDN/edge or nginx; one build serves marketing root domain and all school hosts (tenant detected from hostname).
- **Backend:** Node/Express container or managed service behind HTTPS reverse proxy; `/api` reachable from all hosts (same-origin proxy recommended in prod to simplify CORS/cookies).
- **Postgres:** managed instance; automated backups.
- **DNS/TLS:** wildcard `*.ROOT_DOMAIN` record to frontend/CDN; custom domains verification + on-demand TLS (Cloudflare for SaaS or Caddy on-demand TLS).
- **Workers:** outbox poller inside backend initially (or separate process running same code with worker flag).
- **Env vars:** documented in `.env.example`; staging vs production separation.

## Risks & Mitigations

| Risk | Mitigation |
| --- | --- |
| Scope too broad before first user | Deliver phases in order; get pilot schools using early modules as soon as Phase 2–4 are usable; keep each phase shippable |
| WhatsApp API policy/cost friction | Adapter + mock dev driver; fall back to SMS/email; bill credits transparently |
| Student phone numbers shared/not unique | Define uniqueness/fallback rule in Phase 1; admin reset fallback always available; consider guardian phone + temporary password option if data shows it's needed |
| Paystack settlement/trust | School subaccounts; never hold school funds; manual recording for cash/transfer |
| Results errors erode trust | Validation on entry, review step, immutable published snapshot, clear recompute-on-unpublish, broadsheet checks |
| Misconfigured custom domains/TLS | Verification flow with DNS checks, documented ops runbook, staging rehearsal |
| Non-payment churn/hostility | Grace period → read-only, data export, reminders, annual discount; no mid-term throttling |
| Security/tenant leaks | Central tenant-scope middleware, tests for cross-school access, audit logs |

## Open Decisions to Confirm Before/During Specific Phases

| # | Decision | Needed by |
| --- | --- | --- |
| 1 | Student phone uniqueness: forbid duplicate student phone numbers, or allow (risk: shared initial password knowledge)? Fallback for students without phones? | Phase 1 |
| 2 | Fee gating scope: outstanding balance for the term whose result is being viewed, or any outstanding balance across terms? | Phase 3/4 |
| 3 | Login routing: students always log in on their school host (`slug.sam.com/login`), or allow global login with school picker? | Phase 1 |
| 4 | Root domain for subdomains (currently `sam.com` placeholder) | Phase 5 / before deploy |
| 5 | SMS provider choice (Termii vs Twilio) and WhatsApp Business account availability | Phase 2 (mock) / Phase 8 (real) |
| 6 | Exact plan prices/limits per term + annual discount | Phase 7 |
| 7 | Report card template details (principal remark, attendance, next term dates) | Phase 3 polish |
| 8 | Domain/hosting choice for deploy (managed provider vs VPS with reverse proxy) | Phase 8 |
