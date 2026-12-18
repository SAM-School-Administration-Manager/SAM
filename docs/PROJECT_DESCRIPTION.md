# SAM — Project Description & Build Specification

> **SAM (School Administration Manager)** is a multi-tenant SaaS platform that lets schools launch their own branded online portal — complete with a public website, student/fees management, results processing, announcements, admissions, and timetables — without writing code.

This document is the shared source of truth for what we're building and how. It is based on the product discussion and will be refined as decisions are made.

---

## 1. Vision

Every school, regardless of size, should be able to:

1. **Put a professional website online** (e.g. `fgce.sam.com` or their own domain) built with a simple drag-and-drop page builder.
2. **Run daily administration** from one dashboard: student & staff records, class assignments, timetable, admissions, fee collection and results.
3. **Broadcast announcements** that reliably reach students and staff on the channels they actually use (email, SMS, WhatsApp, in-app).
4. **Publish results** that students can check on the portal once released.

Schools sign up self-serve, configure their portal in a modular way (enable only the features they need), import existing student records from Excel, invite teachers, and go live.

---

## 2. Target Market & Payments

- **Primary market:** Nigeria (NGN).
- **Online fee payments:** Paystack (cards, bank transfer, USSD), verified via webhook.
- **Offline payments:** admins must be able to record cash / bank-transfer payments manually for reconciliation.
- Rooms should be left for additional providers later through a payment-provider abstraction, but Paystack is the first implementation.

---

## 3. Roles & Permissions

| Role | Scope | Key capabilities |
| --- | --- | --- |
| **Platform Super Admin** | SAM team (global) | Manage schools/tenants, activate/suspend, domain settings, platform-wide monitoring, audited support access |
| **School Admin / Proprietor** | One school | School setup, enable/disable modules, page builder, theme/branding, manage classes/subjects/sessions/terms, import students, invite staff, assign teachers to classes/subjects, oversee **all** class announcements, configure fees, publish results, manage admissions, view reports |
| **Teacher / Staff** | One school | Assigned to classes and subjects; post announcements **to their class only**; enter/edit scores for their assigned subjects; view class roster and timetable |
| **Student** | One school | Log in to view published results, school/class announcements, timetable, fees status; link **announcement channels** (email/WhatsApp/SMS) to receive school updates |

**Important product decisions:**

- **No parent accounts.** Parents/guardians do not log in. Instead, announcements are delivered through a **many-to-many channel model** (see §6):
  - one student account can link to **multiple channels** (e.g. their own email + a guardian's WhatsApp number),
  - one channel (e.g. a guardian's number/email) can be linked to **multiple student accounts** (e.g. a guardian tracking several wards' schools/classes).
- **Proprietor oversight:** Every class announcement / staff activity around announcements is visible to the school admin/proprietor (to prevent foul play). The school management (MGT) also receives a copy/notification of announcements via email.
- **Teachers are invited**, not self-registered: proprietor invites them by email → they accept the invite → proprietor assigns them to classes/subjects.

---

## 4. Tenancy, School Sites & Domains

- **Multi-tenant SaaS.** One platform deployment, many schools. Every record is scoped to a `School`.
- **Per-school public site** with its own theme (logo, colours) and pages built with the page builder.
- **Addressing:**
  - Default subdomain: `{school-slug}.sam.com` (implemented via a **wildcard DNS record** + wildcard TLS certificate on the platform side).
  - Optional custom domain: school adds their domain, platform issues/validates DNS instructions (CNAME/A), verifies ownership and provisions TLS.
- Public sites are rendered by the same frontend app (tenant resolved from the request hostname), or by a dedicated renderer — decision to finalize during implementation.
- Each school has its own isolated data; all API access is scoped by school membership.

---

## 5. Feature Modules

Modules are **toggleable per school** by the proprietor (a school can run only what it needs). Core records/portal setup are always on; everything else can be enabled in school settings.

### 5.1 Public Website / Page Builder ("WordPress-like, but simpler")

- School theme: logo, brand colours, optional hero images, footer/contact details.
- **Drag-and-drop page builder**:
  - Pages (Home, About, Admissions, Contact, custom pages) with draft/publish state.
  - Block-based editing: add, edit, reorder (drag), duplicate, delete blocks.
  - Block library (v1): Hero, Rich Text, Image, Image + Text, Announcements/News feed, Admissions CTA/form, Results Checker link, Contact/Map info, Login button, Staff/About directory, CTA banner, Gallery (stretch).
  - Per-block settings (text, images, links, alignment, visibility) edited in a side panel; live preview; mobile responsive.
- Public site also acts as the entry point for admissions and login.
- School management can connect a custom domain (see §4).

### 5.2 Student & Staff Records

- **School setup:** classes and arms (e.g. "SS 3A"), subjects, academic sessions & terms, school profile.
- **Student import via Excel:**
  - Downloadable template (admission number, name, class/arm, gender, DOB, **phone number (required)**, guardian/contact fields, etc.).
  - Upload → preview & validation (duplicate admission numbers, unknown classes, missing/invalid phone numbers) → commit import.
  - Import creates student records **and student login details**:
    - **Username:** admission number.
    - **Initial password:** the student's **phone number** (stored hashed like any password).
    - **Forced password change (non-negotiable):** on first login the student is immediately required to set a new password before accessing anything else. This is enforced server-side — no other portal endpoints are usable until the change is complete; it cannot be skipped or dismissed.
  - **Account recovery channel (required — non-negotiable):** every student must set up and verify at least one **announcement channel** (email or phone/WhatsApp) — the same channel entity used for announcements — where a **password reset link** is sent if they lose their password. This is enforced during first sign-in alongside the forced password change: the student cannot access the portal until they have both set a new password **and** verified at least one recovery channel.
  - **School-admin password reset (lockout fallback):** if a student is locked out and cannot use their recovery channel, the school admin can reset the student's password back to their phone number. This sets `mustChangePassword` again (the student must choose a new password on next login) and is recorded in the audit log.
  - Exportable credential slips (PDF/Excel), printed/saved by the admin and handed to students.
- **Staff:** proprietor invites teachers by email; invitee accepts and creates account; proprietor assigns staff to classes/subjects (teaching assignments). Staff profiles stored with role and contact details.
- **Admissions handoff:** accepted applicants become student records with credentials.

### 5.3 Announcements & Multi-Channel Delivery

- **Audience targeting:**
  - School-wide (admins), class/arm (teachers & admins), maybe subject/group later.
  - Staff announcements also supported (school updates for teachers).
- **Channels (recipient side):**
  - **In-app notifications** (bell/inbox) as an overview for every logged-in user.
  - **Email, SMS, WhatsApp** outbound to linked, verified announcement channels.
- **Many-to-many channel linking:**
  - A student/staff account can link multiple channels (email address, phone number / WhatsApp number).
  - A channel can be linked to multiple student accounts (guardian tracking multiple wards). Channel verification (OTP/magic link) prevents abuse.
  - Per-school announcement delivery goes to all channels linked to the targeted students/staff.
- **Channels double as recovery channels:** a password reset link is sent to the student's verified announcement channel(s) if they lose their password. Only verified channels can receive reset links. Having **at least one verified recovery channel is mandatory** for students before they can use the portal.
- **Proprietor oversight:**
  - Admin can view every class announcement and who posted it.
  - School MGT gets an email copy / notification (configurable recipients) for announcements.
- **Delivery tracking:** queued/sent/failed per channel, retry handling, provider adapter abstraction.
  - Email: SMTP/Resend/SendGrid adapter.
  - SMS: Nigerian provider adapter (e.g. Termii) or Twilio.
  - WhatsApp: WhatsApp Business Cloud API (template messages) — adapter; mock in dev until credentials are supplied.
- **MVP delivery rule:** build the DB outbox + adapters with mock/dev drivers so the flow works end-to-end; wiring real provider keys is configuration.

### 5.4 Fees & Payments

- **Fee configuration:** fee items/categories (tuition, PTA, exam, etc.) per class/term, amounts, optional installments/due dates.
- **Invoicing:** generate/assign invoices to students per class/term in bulk; view outstanding balances.
- **Payments:**
  - Online via **Paystack** (initialize transaction, callback + webhook verification, idempotent recording).
  - Manual/offline payment entry by admin (cash/bank transfer, reference/note) for reconciliation.
  - Receipts (downloadable/printable), payment history, per-student and school-level finance summaries.
- **Fee alerts** to students via announcements/channels.

### 5.5 Results Processing

- **Customizable per school:**
  - Academic sessions & terms (e.g. 2025/2026 — First/Second/Third Term).
  - Assessment components with weights (e.g. CA1, CA2, Assignment, Exam — configurable).
  - Grading scheme: configurable grade letters and score boundaries (supports WAEC-style A1–F9 or any custom scale).
- **Score entry:** teachers enter/edit scores only for their assigned classes + subjects; admins can review/override.
- **Processing & publication:** compute totals, grades, averages; optional class position; report card generation per student/term; draft → reviewed → **published** state. Students see results only after publication.
- **Fee gating (school-configurable):** the school authority decides whether results access is gated by fee payment. A school-level setting (**"Require fees cleared to view results"**, off by default) controls this:
  - When **off**: published results are viewable by the student regardless of fee status.
  - When **on**: a student with outstanding fees can see that results are published but cannot open the result until their fees are cleared; the portal shows the outstanding balance. Enforced on the server (API refuses result data), not just hidden in the UI.
- **Exports:** broadsheet (class results sheet) and report cards (PDF/print).
- **Result checker:** students log in to view term results on their portal.

### 5.6 Admissions

- Public **admissions application form** on the school site (configurable fields / minimal v1 set + custom questions later).
- Admin admissions pipeline: New → Under review → Accepted / Rejected / Waitlisted.
- Accepting an applicant creates a student record and login credentials, optionally assigning class.

### 5.7 Timetable

- Admin creates the **class timetable** (days × periods, subjects, assigned teacher) with configurable period structure.
- Teachers and students view their class timetable; teachers view their own teaching schedule.
- Exam timetable can be added later.

### 5.8 Platform Super Admin

- List/search schools, view status and basic usage, activate/suspend tenants, manage custom domains/subdomains, manage module availability defaults, audit log of support actions.
- Platform-level health/monitoring basics.

### 5.9 Billing & Plans

- Flat **per-school subscription**, billed **per term** (with annual discount), tiered by student-size band (Free / Starter / Growth / Pro-custom). All modules are included in paid tiers (modularity is for UX, not a paywall maze).
- Trial on signup; renewal reminders; Paystack payment for the platform subscription or manual bank-transfer recording by platform admin; founding-school discounts.
- Plan limits enforced server-side (student cap, custom domain, SMS/WhatsApp credit allowances). **Pass-through costs** (SMS/WhatsApp credits, domains) shown transparently as usage/credits, not hidden.
- Non-payment path: grace period → **read-only** mode (site stays up, data exportable) — never delete data or hold it hostage.
- Full mechanics are detailed in [`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md) Phase 7.

---

## 6. Domain Model (Initial Sketch)

Tenant-scoped unless noted; exact schema lives in `backend/prisma/schema.prisma` once implementation begins.

**Platform & identity**
- `School` — name, slug, logo, theme, status, module flags/settings, contact info
- `Domain` — schoolId, hostname, type (subdomain/custom), verification status, TLS status
- `User` — global account: email/phone, password hash, name, status, `mustChangePassword` flag, platformRole? (or separate `PlatformAdmin`)
- `Membership` — userId, schoolId, role (`SCHOOL_ADMIN` | `STAFF` | `STUDENT`), status
- `Invite` — schoolId, email, role, token, expiresAt, acceptedAt
- `PasswordResetToken` — userId, channelId, token hash, expiresAt, usedAt (delivered via the verified announcement channel)
- `AuditLog` — actor, schoolId, action, target, metadata
- `Plan` — code, name, price per term (NGN), student band, feature flags/allowances
- `Subscription` — schoolId, planId, status (TRIAL/ACTIVE/PAST_DUE/GRACE/CANCELED), billing cycle, current period, trial end
- `BillingInvoice` — schoolId, subscriptionId, amount, period, status, payment reference (platform billing, separate from school fee invoices)

**Academic structure**
- `Class` / `ClassArm` (level, arm/name), `Subject`, `ClassSubject`, `TeachingAssignment` (staffId, classId, subjectId)
- `Session` (name, start/end), `Term` (sessionId, name, start/end, current flag)
- `GradingScheme` + `GradeBand` (min/max, letter, remark), `AssessmentComponent` (name, weight, order)
- `StudentProfile` — userId, schoolId, admissionNo, classId, gender, DOB, phone (required; initial password), guardian info, status
- `StaffProfile` — userId, schoolId, name, phone, subjects/qualifications
- `Score` — studentId, subjectId, classId, termId, componentId, value, enteredBy, updatedAt
- `ResultSummary` / `ReportCard` — computed totals, grades, average, position, remarks, publication status

**Announcements & channels**
- `Announcement` — schoolId, authorId, scope (`SCHOOL` | `CLASS` | `STAFF`), classId?, title, body, attachments?, publishedAt, status
- `AnnouncementChannel` — schoolId, type (`EMAIL` | `SMS` | `WHATSAPP`), value (email/phone), verifiedAt, verification token/OTP — also serves as the recovery channel for password reset links
- `ChannelLink` — channelId ↔ student/staff userId (many-to-many), relationship note (self/guardian), schoolId
- `Notification` — userId, schoolId, type, title, body, readAt, link
- `OutboxMessage` — schoolId, announcementId, channelId/recipient, provider, status (queued/sent/failed), attempts, lastError, sentAt
- `SchoolNotificationSetting` — MGT copy recipients/emails

**Fees**
- `FeeItem` — schoolId, name, amount, currency (NGN), classId?, termId?, dueDate, installments?
- `Invoice` — studentId, schoolId, termId, total, status (unpaid/partial/paid), dueDate
- `InvoiceLine` — invoiceId, feeItemId, amount
- `Payment` — invoiceId/studentId, amount, method (`PAYSTACK` | `CASH` | `TRANSFER`), providerRef, status, paidAt, recordedBy, receiptNo

**Admissions & timetable**
- `AdmissionApplication` — schoolId, applicant details, answers (JSON), status, reviewedBy, notes, convertedStudentId?
- `TimetablePeriod` — schoolId, label, start/end time, order
- `TimetableSlot` — schoolId, classId, dayOfWeek, periodId, subjectId, staffId

**Public site**
- `SitePage` — schoolId, slug, title, status (`DRAFT`|`PUBLISHED`), seo fields, isHome
- `SiteBlock` — pageId, type, order, config (JSON: text, images, links, style/alignment), visible

**Settings**
- `SchoolModule` / module flags on `School` — e.g. `results`, `fees`, `announcements`, `admissions`, `timetable`, `website`
- School settings: grading, currency, term structure, MGT notification emails, **`resultsFeeGating` (require fees cleared to view results — default off, controlled by school authority)**, etc.

---

## 7. Technical Architecture

**Existing stack (keep):**
- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS v4 (`frontend/`)
- **Backend:** Express 5 + Node.js + TypeScript (`backend/`)

**Additions (agreed direction):**
- **Database:** PostgreSQL
- **ORM:** Prisma (`backend/prisma/`)
- **Auth:** JWT (short-lived access token + refresh token; hashed refresh tokens stored), password hashing (argon2/bcrypt), email verification, invite tokens, channel OTP verification
  - **Student first login / onboarding gate (both steps mandatory):**
    1. Change password — initial password is the student's phone number (hashed); login succeeds into a restricted state where only the change-password screen is accessible until the student sets a new password.
    2. Set up a recovery channel — verify at least one email or phone/WhatsApp announcement channel (OTP verification). Until a verified recovery channel exists, the student remains in the restricted onboarding state.
    Both requirements are enforced server-side via `mustChangePassword` / onboarding-complete state; no portal endpoints are usable until both are done.
  - **Password reset:** reset link is delivered to the student's verified announcement channel(s) (email/SMS/WhatsApp via adapters); token stored hashed with expiry, single-use.
  - **Admin fallback reset:** school admin can reset a student's password to their phone number (sets `mustChangePassword` again, audited) when the student cannot access their recovery channel.
- **Validation:** zod schemas per endpoint
- **File handling:** Excel import/export (`exceljs` or `xlsx`), PDF/report-card generation later; uploads stored locally in dev and S3-compatible storage in prod
- **Background work:** DB-backed outbox queue for notification fan-out (worker loop in backend; upgradeable to Redis/BullMQ if volume demands)
- **Integrations (behind adapters, mockable in dev):**
  - Payments: Paystack
  - Email: Resend/SMTP
  - SMS: Termii/Twilio
  - WhatsApp: Meta WhatsApp Business Cloud API
  - Storage: S3-compatible
- **Hosting:** anywhere; needs wildcard DNS + wildcard TLS for `*.sam.com` school subdomains and on-demand TLS for custom domains.

**Frontend surfaces**
1. **Marketing landing** (`/`), **Sign-up** (`/signup`, currently `#/signup` placeholder) — to be wired to real school signup.
2. **School public site** — tenant-resolved (by host/slug), renders page-builder pages, admissions form, login entry.
3. **Auth** — login, forgot password, accept invite, activate student account.
4. **School admin dashboard** — modules, records, imports, staff, fees, results, announcements, admissions, timetable, page builder, settings.
5. **Staff portal** — class announcements, score entry, roster, timetable.
6. **Student portal** — results, announcements/inbox, linked channels, timetable, fee status.
7. **Platform admin** — schools/tenants, domains.
8. **Page builder editor** — within admin dashboard: canvas + block library + properties panel + drag/reorder.

**Routing note:** the current app uses a minimal hash router (`#/`, `#/signup`). Real path-based routing (React Router) will be needed for tenant subdomains, school public pages, and clean dashboard URLs. Plan to migrate when wiring auth and tenant sites.

**Backend layout (suggested)**
```
backend/
  prisma/
    schema.prisma
    migrations/
    seed.ts
  src/
    config/            # env, constants
    lib/               # prisma client, jwt, password, validation, errors
    middleware/        # auth, requireRole, tenantScope, error handler, rate limit
    modules/
      auth/
      schools/
      users/           # memberships, invites, staff
      students/        # import/export, profiles
      academics/       # classes, subjects, sessions, terms, grading
      announcements/   # announcements, channels, delivery
      notifications/   # in-app + outbox worker
      fees/            # invoices, payments, paystack
      results/         # scores, processing, publication
      admissions/
      timetable/
      site/            # pages, blocks, domains, render data
      platform/        # super-admin
    routes/            # mount routers under /api
    app.ts, index.ts
```

**API conventions**
- REST JSON under `/api`.
- Auth endpoints: `/api/auth/*`; school-scoped endpoints `/api/schools/:schoolId/*` or resolved from the authenticated user's membership for the active school (avoid trusting client-provided tenant IDs without membership check).
- Consistent error envelope (`{ error: { code, message, details? } }`), request validation, pagination/filter conventions for lists.
- Webhooks: `/api/webhooks/paystack` with signature verification.

**Security & isolation**
- Every query scoped by schoolId derived from verified membership; platform admin actions audited.
- Role/permission guards for all endpoints; student can only read own published results/fees/timetable, teacher only assigned classes/subjects.
- **Forced onboarding gate cannot be bypassed via API:** while `mustChangePassword` is set **or** the student has no verified recovery channel, every authenticated endpoint except change-password / channel setup / logout is rejected.
- **Admin password reset** to phone number is restricted to school admins of the student's school, forces a password change on next login, and is audit-logged.
- **Fee gating enforced server-side:** when the school enables result fee gating, result APIs check fee clearance before returning result data.
- **Password reset links** only go to verified channels; tokens are single-use, short-lived, and stored hashed.
- Rate limiting on auth/OTP/admissions endpoints; input validation everywhere.
- Announcement channel OTP verification; student credential provisioning over secure flow (no plaintext password storage; initial passwords are phone numbers and must be changed at first login; allow admin-triggered reset).
- Paystack webhook signature verification and idempotency.
- CORS: marketing app + wildcard school subdomains + verified custom domains.
- Secrets in `.env` (never committed); `.env.example` documents required variables.
- Audit logging for sensitive actions (results publication, fee recording, announcement deletion, support impersonation).

---

## 8. Key User Flows

1. **School onboarding (self-serve):** visit landing → "Get started" / "Launch your school portal" → sign up (name, email, password, school name) → verify email → create school (slug, logo, colours) → onboarding checklist (classes/terms → themes/modules → import students → invite staff → publish site).
2. **Student import:** admin uploads Excel (phone number required) → preview errors → confirm → students created with admission number + phone number as initial password → download credential slips → first login walks through two mandatory steps: change password and verify a recovery/announcement channel; only then is the portal unlocked. If locked out, the student requests a reset via their recovery channel or asks the school admin to reset the password to their phone number (which forces a fresh password change).
3. **Staff onboarding:** admin invites teacher email → teacher accepts invite → sets password → admin assigns class(es)/subject(s).
4. **Announcement:** teacher posts class announcement → visible to class students & admin oversight; delivered via in-app + outbox to linked verified channels; admin/MGT gets email copy.
5. **Channel linking & recovery:** logged-in student adds email/phone/WhatsApp → OTP verified → channel linked (mandatory before portal access); guardian's channel can be linked to multiple student accounts (verified per account). If the student loses their password, a reset link is sent to their verified channel(s); if they cannot access any channel, the school admin resets the password to the student's phone number and the student must change it on next login.
6. **Student pays fees:** student/payer opens fee invoice → pays via Paystack → webhook confirms → receipt + status paid; admin can also record manual payment.
7. **Results:** teacher enters scores for assigned subject → admin reviews → computes grades/positions → publishes term results → student sees published result when logged in (blocked with outstanding-balance notice if the school enabled fee gating and fees are unpaid).
8. **Admission application:** visitor applies on school public site → admin reviews pipeline → accepts → student record + credentials created.
9. **Website building:** admin edits pages with drag-and-drop blocks, previews, publishes; connects custom domain or uses `slug.sam.com`.

---

## 9. Phased Build Plan (Demo-Ready MVP First)

Each phase should leave the app runnable and testable. Exact ordering may shift as we implement.

| Phase | Deliverables |
| --- | --- |
| **0 — Foundation** | Prisma + Postgres setup, schema core, auth (signup/login/refresh/password reset), JWT middleware, school creation + slug, membership/roles, tenant resolution, admin shell UI, migrate hash routes to real router |
| **1 — Records & onboarding** | School settings & module toggles, classes/subjects/sessions/terms, Excel student import (phone required) + credentials, forced first-login onboarding (change password + verify recovery channel), school-admin password reset fallback (audited), staff invites + assignments, student roster UI |
| **2 — Announcements & notifications** | Announcements (school/class/staff scopes), proprietor oversight view, in-app notifications, channel linking + OTP, password reset via verified channel, outbox + mock email/SMS/WhatsApp drivers, MGT email copies |
| **3 — Results** | Custom grading schemes, assessment components, score entry by teacher, processing/publication, report cards, student result view, broadsheet export, school-configurable fee gating (wired to fee status once fees module lands) |
| **4 — Fees** | Fee items, bulk invoices, Paystack integration + manual payments, receipts, student fee status, finance overview, enforce `resultsFeeGating` in result APIs |
| **5 — Public site & page builder** | School public site renderer, block-based drag-and-drop page builder, theme settings, subdomain resolution, custom domain flow; wire real `/signup` onboarding |
| **6 — Admissions & timetable** | Public admissions form, admin pipeline, accepted→student conversion, timetable builder + views |
| **7 — Billing & plans** | Plans/trials, per-term subscription, Paystack billing + manual recording, plan limits, grace → read-only, pricing page |
| **8 — Real integrations, hardening & launch** | Live Paystack/email/SMS/WhatsApp/storage, platform admin console, security & QA hardening, deployment, pilot schools |

Detailed task-level checklists, architecture decisions, testing strategy and acceptance criteria live in [`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md).

---

## 10. Open Questions / Assumptions to Confirm as We Build

1. **Platform root domain:** what domain will host school subdomains (doc uses `sam.com` as placeholder)? Wildcard DNS + TLS will be set up at deploy time.
2. **Student login identifier:** confirmed — admission number as username, **phone number as initial password**, forced password change on first login (non-negotiable, enforced server-side). Student phone numbers are required in the import template. Mandatory verified recovery channel (non-negotiable) before portal access; school admin can reset a student's password to their phone number when the student cannot use their recovery channel, forcing a new password on next login. Confirm whether phone numbers must be unique across students (assumed yes for recovery/login).
3. **Channel verification:** assume OTP/magic-code verification for email/SMS/WhatsApp channels; a guardian linking to multiple wards verifies per ward (e.g. student ID + OTP) to avoid unauthorized tracking. Password reset links are delivered to verified channels.
4. **Results details:** assume configurable components/weights and grade boundaries, per-term report cards, optional class positions; report card layout may need school-specific templates later.
5. **Fee gating:** confirmed — school authority chooses via a setting; when enabled, results are blocked for students with outstanding fees, enforced server-side. Assumption to confirm: gating checks the student's outstanding balance across invoices for the relevant term (or all terms — confirm when building fees).
6. **Admission form fields:** assume standard applicant/guardian/previous-school fields + custom questions later.
7. **Timetable:** assume admin builds class timetables; exam timetables later.
8. **Notifications:** assume in-app + email work out of the box once SMTP/provider is configured; SMS/WhatsApp require provider accounts/keys (mock drivers in dev).
9. **Page builder scope:** v1 block library as listed in §5.1; template library and richer styling later.
10. **Multiple roles per user:** e.g. a teacher also acting as admin — model via membership role + optional extra permissions; confirm preference.
11. **Deployment target:** not yet chosen; architecture stays portable (standard Node + Postgres).

---

## 11. Current Repo State

- `frontend/` — responsive marketing landing (hero, capabilities, school-site showcase tabs, how-it-works, why-SAM, footer), `#/signup` placeholder, brand logo lockup + favicon. React 19 + TS + Vite + Tailwind v4.
- `backend/` — Express 5 + TS scaffold with `/api/health` only. No DB/auth/business logic yet.
- Routes documented in `README.md`.

Once the open questions above are confirmed, the next implementation step is **Phase 0 (Foundation)**.
