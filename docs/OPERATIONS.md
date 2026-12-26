# SAM Operations Runbook

> Operational reference for running SAM. Commands use placeholders such as
> `$DATABASE_URL`, `$BACKUP_DIR`, `ROOT_DOMAIN`; replace with your environment.
> Nothing in this document requires committing secrets.

## 1. Health & Readiness

| Endpoint | Expected | Notes |
| --- | --- | --- |
| `GET /api/health` | `200 { "status": "ok", "uptime": <seconds> }` | Liveness; no DB dependency. |
| `GET /api/health/ready` | `200 { "status": "ready", "database": "ok" }` | Readiness; executes `SELECT 1` on Postgres. Returns `503 { "status": "unavailable" }` if DB is unreachable. |

Every response includes an `x-request-id` header (incoming IDs are echoed when
they match `[A-Za-z0-9._-]{1,128}`). Structured JSON logs include the request ID,
method, path (without query string), status, duration and user ID.

## 2. Database Backups & Restore

### Local / Docker Postgres (dev database on port 5435)

```bash
# Backup (custom format, compressible with pg_dump -Fc)
docker exec sam-postgres pg_dump -U sam -d sam -Fc -f /tmp/sam-backup-$(date +%F).dump
docker cp sam-postgres:/tmp/sam-backup-$(date +%F).dump ./backups/

# Or via host psql tools:
pg_dump "$DATABASE_URL" -Fc -f backups/sam-$(date +%F-%H%M).dump
```

### Production (managed Postgres or self-hosted)

- Enable automated daily backups and point-in-time recovery (WAL archiving) in
  the managed database console if available.
- Keep at least 7–30 days of backups in a separate region/account with
  encryption at rest.
- For self-hosted Postgres:
  ```bash
  pg_dump "$DATABASE_URL" -Fc -f "$BACKUP_DIR/sam-$(date +%F-%H%M).dump"
  # Schedule e.g. daily 01:00 UTC via cron/systemd timer; prune old dumps.
  ```

### Restore

```bash
# 1. Provision a fresh database (never restore over production without validation).
createdb "$RESTORE_DATABASE_URL"

# 2. Restore the custom-format dump.
pg_restore --no-owner --no-privileges --dbname="$RESTORE_DATABASE_URL" "$BACKUP_DIR/sam-YYYY-MM-DD.dump"

# 3. Point an isolated staging/restore-check backend DATABASE_URL at the restored DB and run:
cd backend
npx prisma migrate status
# 4. Verify counts and key records (see queries below), then record the drill result.
```

### Restore drill checklist (run at least monthly)

1. Restore latest backup into an isolated database.
2. Run `npx prisma migrate status` against it (`Database schema is up to date`).
3. Start a backend instance pointed at the restored DB (do not point it at
   `APP_URL` production or real provider keys; keep providers mock/console).
4. Check `/api/health/ready` returns 200.
5. Sanity queries:
   ```sql
   SELECT count(*) FROM "School";
   SELECT count(*) FROM "User";
   SELECT count(*) FROM "StudentProfile";
   SELECT count(*) FROM "Invoice";
   SELECT "status", count(*) FROM "OutboxMessage" GROUP BY "status";
   SELECT "status", count(*) FROM "Subscription" GROUP BY "status";
   ```
   Useful operational queries:
   ```sql
   -- Failed outbox messages needing attention
   SELECT id, "schoolId", kind, provider, recipient, attempts, "lastError", "createdAt"
   FROM "OutboxMessage"
   WHERE status = 'FAILED'
   ORDER BY "createdAt" DESC
   LIMIT 50;

   -- Queued backlog and next attempt times
   SELECT count(*) FROM "OutboxMessage" WHERE status = 'QUEUED';
   SELECT count(*) FROM "OutboxMessage" WHERE status = 'QUEUED' AND "nextAttemptAt" > now();

   -- Subscriptions needing renewal follow-up
   SELECT s.name, s.slug, sub.status, sub."currentPeriodEnd", sub."graceEndsAt", p.code
   FROM "Subscription" sub
   JOIN "School" s ON s.id = sub."schoolId"
   JOIN "Plan" p ON p.id = sub."planId"
   WHERE sub.status IN ('TRIAL','PAST_DUE','GRACE')
   ORDER BY sub."currentPeriodEnd" ASC;

   -- Recent platform/school audit trail
   SELECT "createdAt", action, "schoolId", "actorUserId", "targetType", "targetId"
   FROM "AuditLog"
   ORDER BY "createdAt" DESC
   LIMIT 50;
   ```
6. Drop the restored test database after validation.

## 3. Deployment, Migrations & Rollback

### Release procedure

1. Back up Postgres and note the current deployed version/tag.
2. Deploy migration first (or as a release step):
   ```bash
   cd backend
   npm ci
   npx prisma migrate deploy
   npm run build
   ```
3. Restart backend (`npm start` / rolling deploy). Verify `/api/health/ready`.
4. Deploy frontend static build (cache-bust assets; keep `index.html` short TTL).
5. Smoke test: public site, login, platform `/api/platform/schools`, a health check.

Migrations are additive; never edit an already-applied migration. If a release
needs a rollback:

- **Code rollback:** redeploy the previous backend/frontend artifact. Because
  migrations are additive, older code should continue to work with additive
  tables/columns; verify before relying on it.
- **Database rollback:** restore the pre-release backup only as a last resort
  (data loss window = changes since backup). Prefer writing a forward-fix
  migration over destructive rollback.
- **Provider rollback:** switch env vars back to mock/console drivers if a
  provider misbehaves (e.g. `EMAIL_PROVIDER=mock`, `WHATSAPP_PROVIDER=mock`),
  redeploy backend; queued outbox rows remain and can be retried later.
  Never point staging/tests at live provider keys.

## 4. Outbox Runbook (Email / SMS / WhatsApp)

Architecture: application services enqueue `OutboxMessage` rows
(`QUEUED`). `processOutboxBatch` claims due rows, sends through the configured
provider adapter, marks `SENT` with `sentAt`, retries failures with exponential
backoff `min(1h, 1s * 2^attempts)` up to `maxAttempts` (default 5), then marks
`FAILED` with `lastError`. In-process worker polls every `OUTBOX_POLL_MS`.

### When messages are failing

1. Inspect failed/retrying rows:
   ```sql
   SELECT id, kind, provider, recipient, attempts, "maxAttempts",
          "lastError", "nextAttemptAt", "createdAt"
   FROM "OutboxMessage"
   WHERE status IN ('FAILED','QUEUED')
   ORDER BY "updatedAt" DESC
   LIMIT 50;
   ```
2. Common causes:
   - **Config error** (e.g. `Resend email provider requires RESEND_API_KEY`,
     `Termii SMS provider requires TERMII_SENDER_ID`,
     `Meta WhatsApp provider requires WHATSAPP_TOKEN`): fix env vars in secret
     manager and restart backend.
   - **Auth/domain/provider rejection** (non-2xx with status): verify provider
     dashboard (API key revoked, sender ID unapproved, template not approved,
     domain not verified, WhatsApp outside 24h window without template).
   - **Timeout/network:** provider outage — messages retry automatically until
     max attempts. Monitor backlog.
   - **Invalid recipient phone number:** fix the student/staff channel data and
     re-enqueue or update the channel; number must normalize to `234...`.
3. After fixing config, requeue failed rows for a school/batch:
   ```sql
   -- Requeue FAILED messages (attempts reset) for retry by the worker
   UPDATE "OutboxMessage"
   SET status = 'QUEUED', attempts = 0, "lastError" = NULL,
       "nextAttemptAt" = now(), "updatedAt" = now()
   WHERE status = 'FAILED';
   ```
   Prefer scoping with `AND "schoolId" = '...'` and a `kind`/time filter.
   Announcement delivery views and audit logs show counts/failures.
4. Provider-specific notes:
   - WhatsApp fallback is manual channel choice (SMS/email); do not assume failed
     WhatsApp messages auto-fallback. If templates are not configured, only send
     within the 24-hour customer-service window or configure an approved template.
   - Email domain needs SPF/DKIM/DMARC configured (see `docs/DEPLOYMENT.md`).
   - SMS sender ID must be approved by Termii/NCC.

## 5. Billing & Paystack Runbook

### Failed platform billing payments

1. Check `BillingPayment` and `BillingInvoice` for the school:
   ```sql
   SELECT bi."invoiceNo", bi.status, bi.amount, bi."paymentMethod", bi."paymentReference",
          bp."providerRef", bp.status AS payment_status, bp.amount AS payment_amount,
          bp.note, bp."createdAt"
   FROM "BillingInvoice" bi
   LEFT JOIN "BillingPayment" bp ON bp."invoiceId" = bi.id
   WHERE bi."schoolId" = 'SCHOOL_ID'
   ORDER BY bi."createdAt" DESC;
   ```
2. Verify webhook delivery in Paystack dashboard (URL
   `https://ROOT_DOMAIN/api/webhooks/paystack`). Invalid signature → 401
   `INVALID_SIGNATURE`; missing/unknown reference or amount mismatch → payment
   marked `FAILED` with reason in `note` and audit `billing.payment_failed`.
3. If the customer was debited but webhook failed:
   - Verify the transaction in Paystack dashboard; use the platform/school
     billing "verify" flow (`POST /api/payments/billing/verify` as the school
     admin) or mark the invoice paid manually in the platform billing console
     (bank transfer reconciliation) — both are audited and idempotent.
   - Never mark paid twice with different references; existing references are
     checked for conflicts.
4. If a school is in `PAST_DUE`/`GRACE` read-only:
   - The site/public pages stay up and admins can still access billing/export.
   - Resolve by paying (Paystack verify/webhook or manual mark-paid), extending
     trial (`POST /api/platform/schools/:id/billing/extend-trial`), or comping
     (`POST /api/platform/schools/:id/billing/comp`).
   - Grace is 7 days after period end; after that mutations are blocked with
     `SUBSCRIPTION_READ_ONLY` until settled.

### School fee payments

- Paystack fee webhook uses the same endpoint; signature verified against
  `PAYSTACK_SECRET_KEY`; each payment is idempotent by `providerRef`.
- Manual cash/transfer payments are recorded by school admins and audited
  (`fee.payment_recorded`); receipts are queued to verified channels.
- Check failing fee webhook cases in logs by `x-request-id`, then verify the
  invoice/payment in DB; replaying a Paystack webhook is safe.

### Renewal reminders

- Scheduled at 14/7/1 days before period end via `scheduleRenewalReminders`
  (worker in process). Dedupe keys prevent duplicate reminders per school,
  period end, bucket and recipient. If reminders stop, check worker errors in
  logs and `OutboxMessage` rows with `kind = 'BILLING_REMINDER'`.

## 6. Platform Super-Admin Tasks

- Platform admins authenticate with `/api/auth/login` using a user whose
  `platformRole = PLATFORM_ADMIN`; they do not need a school membership.
- Suspending a school (`POST /api/platform/schools/:id/suspend` with reason)
  sets `School.status = SUSPENDED`, revokes refresh tokens for all school
  members, blocks school logins (`SCHOOL_SUSPENDED`), blocks member APIs (403)
  and hides public site pages (404). It is audited
  (`platform.school_suspended`).
- Activating (`POST /api/platform/schools/:id/activate`) restores access and is
  audited (`platform.school_activated`). Suspension never deletes data.
- Module defaults (`GET/PUT /api/platform/module-defaults`) apply to newly
  created schools (signup and platform-created); existing schools keep their
  stored modules.
- Platform endpoints (schools list/detail/create, modules, module-defaults,
  audit logs, billing overview/invoices, billing controls) all require
  `PLATFORM_ADMIN` and are audited where they mutate data.
- Support impersonation is **not implemented** (optional Phase 8 item); use
  audited admin exports or scoped support workflows instead.

## 7. Logs, Errors & Rate Limits

- Logs are single-line JSON on stdout/stderr (`LOG_LEVEL` controls verbosity;
  tests are quiet unless `LOG_LEVEL=debug`). Never log tokens/passwords/OTPs;
  `errorHandler` logs only error name/message/stack + request context.
- Correlate frontend errors and provider issues with `x-request-id`.
- Unexpected server errors return `500 { error: { code: 'INTERNAL_ERROR', ... } }`
  and are logged at `error` level; malformed JSON returns
  `400 INVALID_JSON`; validation failures return `400 VALIDATION_ERROR`.
- Rate limiter returns:
  ```json
  { "error": { "code": "RATE_LIMITED", "message": "Too many requests. Please try again shortly.", "details": { "retryAfterSeconds": 60 } } }
  ```
  with a `Retry-After` header. Limits are in-memory per backend instance and
  disabled under `NODE_ENV=test` unless explicitly enabled/forced. If you run
  multiple backend replicas, use sticky sessions or a shared rate-limit store.
- Readiness failures (`GET /api/health/ready` 503) usually mean Postgres is
  unreachable/out of connections; check DB health, connection pool, and
  credentials before restarting.

## 8. Demo Seed & Reset (Non-Production Only)

```bash
cd backend
npx prisma migrate deploy
npx tsx prisma/seed.ts      # or: npm run db:seed
```

The seed is idempotent (safe to re-run; it does not drop data) and creates:

- Platform admin: `platform@sam.local` / `ChangeMe123!`
- Basic demo school: `demo` with admin `admin@demo.sam.local` / `ChangeMe123!`
- Rich demo school `greenfield` (Greenfield Academy) with admin
  `admin@greenfield.sam.local` / `ChangeMe123!`, staff
  `staff1@greenfield.sam.local` / `staff2@greenfield.sam.local` (password
  `ChangeMe123!`), 6 students (`GRN-2025-001` … `GRN-2025-006`, password
  `ChangeMe123!`, verified channels), classes, subjects, 2025/2026 session with
  3 terms, grading scheme, components, Term 1 scores and published results,
  fee items/invoices with paid & partial payments, announcements, site pages
  plus gallery block, timetable, and 2 admission applications.

Never run the seed against production or reuse its demo passwords there.
Do not reset/drop a database that contains owner data; seed additively.
