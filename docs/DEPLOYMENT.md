# SAM Deployment Guide

> **Status:** This document is a deployment guide and production checklist. No live
> deployment, provider account, DNS record, or credential has been created as part
> of Phase 8. All provider adapters default to mock/console drivers; wire real keys
> only in the deployment environment (never commit them).

## 1. Target Architecture

```
                    ┌──────────────────────────────┐
 Browser / school ─▶│ CDN / reverse proxy (HTTPS)   │
 host or custom     │  * frontend static build      │
 domain             │  * /api proxy → backend       │
                    │  * on-demand TLS (custom DNS) │
                    └───────────────┬──────────────┘
                                    │
                    ┌───────────────▼──────────────┐
                    │ Backend: Node 20 + Express 5 │
                    │  API, outbox worker, billing │
                    │  reminders worker            │
                    └───────┬───────────────┬──────┘
                            │               │
              ┌─────────────▼─────┐  ┌──────▼─────────────┐
              │ Managed Postgres  │  │ S3-compatible      │
              │ (backups on)      │  │ bucket (uploads)   │
              └───────────────────┘  └────────────────────┘
                            │
              ┌─────────────▼─────────────────────────────┐
              │ External providers (configured by env)     │
              │ Resend/SMTP · Termii SMS · Meta WhatsApp   │
              │ Paystack (platform billing + school fees)  │
              └────────────────────────────────────────────┘
```

- **Frontend:** static Vite build (`frontend/dist`) served by a CDN/edge or nginx.
  One build serves the marketing root domain, school subdomains and verified
  custom domains (tenant resolved from the hostname).
- **Backend:** Node 20 container/process (`npm run build && npm start`). It serves
  REST JSON under `/api` and `/uploads` (local driver only), starts the outbox
  worker and the billing reminder worker in process. The same code can run as a
  separate worker process (currently `startOutboxWorker` / `startBillingReminderWorker`
  run with the API; split later if volume requires).
- **Postgres:** managed PostgreSQL 16 with automated daily backups and
  point-in-time recovery where available.
- **Storage:** local disk in dev; S3-compatible bucket (AWS S3, Cloudflare R2,
  DigitalOcean Spaces, MinIO, etc.) in production.
- **Proxy:** same-origin `/api` proxy is recommended so browsers talk to the
  frontend host and `/api`; the backend also supports CORS for `CORS_ORIGINS`,
  `*.APP_BASE_DOMAIN`, `APP_URL` and **verified custom domains of active schools**.
  In production set `NODE_ENV=production` (the backend enables `trust proxy` = 1).

## 2. Environment Variables

Copy `backend/.env.example` to `backend/.env` locally; in production inject secrets
from your platform's secret manager. Required values (`DATABASE_URL`,
`JWT_ACCESS_SECRET` ≥ 32 chars, `JWT_REFRESH_SECRET` ≥ 32 chars) are validated at
boot; integration variables are optional with safe dev defaults.

| Variable | Default | Purpose |
| --- | --- | --- |
| `NODE_ENV` | `development` | `production` enables proxy trust and restricts dev-only responses. |
| `PORT` | `5000` | Backend listen port. |
| `DATABASE_URL` | — | Postgres connection string. |
| `TEST_DATABASE_URL` | `postgresql://sam:sam@localhost:5435/sam_test` | Test database only. |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | — | Long random signing secrets. |
| `ACCESS_TOKEN_TTL_SECONDS` | `900` | Access token lifetime. |
| `REFRESH_TOKEN_TTL_DAYS` | `30` | Rotating refresh token lifetime. |
| `APP_BASE_DOMAIN` | `localhost` | Root domain for `*.ROOT_DOMAIN` school subdomains and school CNAME target. |
| `APP_URL` | `http://localhost:5173` | Public frontend origin used in emails, links and CORS. |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated exact allowed origins (in addition to dynamic rules). |
| `STORAGE_DRIVER` | `local` | `local` or `s3`. |
| `UPLOAD_DIR` | `uploads` | Local storage directory; mounted volume if using local driver. |
| `S3_ENDPOINT` | empty | S3-compatible endpoint (leave blank for AWS). |
| `S3_REGION` | empty | Required for `s3`. |
| `S3_BUCKET` | empty | Required for `s3`. |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | empty | Required for `s3` (or use instance role by extending adapter). |
| `S3_FORCE_PATH_STYLE` | `false` | Enable for MinIO/some S3-compatible providers. |
| `S3_PUBLIC_BASE_URL` | empty | Optional CDN/public base URL; when blank presigned GET URLs are generated. |
| `S3_SIGNED_URL_TTL_SECONDS` | `3600` | Presigned GET URL expiry. |
| `CUSTOM_DOMAIN_A_TARGET` | empty | Optional A-record target for custom domain verification. |
| `EMAIL_PROVIDER` | `mock` | `mock` \| `console` \| `resend` \| `smtp`. |
| `RESEND_API_KEY`, `EMAIL_FROM` | empty | Resend HTTP API (`POST https://api.resend.com/emails`). |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | empty / `587` / `false` | SMTP adapter. |
| `SMS_PROVIDER` | `mock` | `mock` \| `console` \| `termii`. |
| `TERMII_API_KEY`, `TERMII_SENDER_ID` | empty | Termii SMS adapter. |
| `TERMII_BASE_URL` | `https://api.ng.termii.com` | Termii base URL. |
| `WHATSAPP_PROVIDER` | `mock` | `mock` \| `console` \| `meta`. |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | empty | Meta WhatsApp Cloud API credentials. |
| `WHATSAPP_API_VERSION` | `v20.0` | Graph API version. |
| `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANGUAGE` | empty / `en` | If a template name is set, template messages are sent; otherwise text. |
| `PROVIDER_TIMEOUT_MS` | `10000` | Outbound provider request timeout. |
| `OUTBOX_POLL_MS` | `5000` | Outbox poll interval. |
| `PAYSTACK_MODE` | `mock` | `mock` or `live` (live requires real secret key; payouts stay mock-free). |
| `PAYSTACK_SECRET_KEY` | test placeholder | Paystack secret key. |
| `PAYSTACK_BASE_URL` | `https://api.paystack.co` | Paystack base URL. |
| `RATE_LIMIT_ENABLED` | auto | `true`/`false`; enabled by default outside test. |
| `RATE_LIMIT_AUTH_MAX` / `RATE_LIMIT_AUTH_WINDOW_MS` | `20` / `900000` | Login, signup, refresh, forgot/reset limits. |
| `RATE_LIMIT_OTP_MAX` / `RATE_LIMIT_OTP_WINDOW_MS` | `10` / `600000` | Channel OTP add/resend/verify. |
| `RATE_LIMIT_PUBLIC_MAX` / `RATE_LIMIT_PUBLIC_WINDOW_MS` | `120` / `60000` | Public school/pages/announcements/plans. |
| `RATE_LIMIT_ADMISSIONS_MAX` / `RATE_LIMIT_ADMISSIONS_WINDOW_MS` | `20` / `600000` | Public admissions submissions. |
| `RATE_LIMIT_UPLOAD_MAX` / `RATE_LIMIT_UPLOAD_WINDOW_MS` | `30` / `60000` | Upload endpoint. |
| `RATE_LIMIT_BILLING_MAX` / `RATE_LIMIT_BILLING_WINDOW_MS` | `30` / `60000` | Payment/billing initialize endpoints. |
| `LOG_LEVEL` | `info` | Structured JSON logger level (`debug`/`info`/`warn`/`error`/`silent`). |
| `SENTRY_DSN` | empty | Optional error-tracking placeholder (not wired to an SDK). |
| `SEED_PLATFORM_EMAIL` / `SEED_PLATFORM_PASSWORD` | `platform@sam.local` / `ChangeMe123!` | Local seed only. |
| `SEED_DEMO_ADMIN_EMAIL` / `SEED_DEMO_ADMIN_PASSWORD` | `admin@demo.sam.local` / `ChangeMe123!` | Local seed only. |
| `SEED_GREENFIELD_ADMIN_EMAIL` / `SEED_GREENFIELD_ADMIN_PASSWORD` | `admin@greenfield.sam.local` / `ChangeMe123!` | Local seed only. |

Staging and production should use separate databases, buckets, Paystack keys
(test vs live), email domains and secrets. Never reuse production secrets in
staging.

## 3. Provisioning & First Deploy

1. **Postgres:** create managed database; enable automated backups (e.g. 7–30 day
   retention) and point-in-time recovery if available. Store `DATABASE_URL` in
   secret manager.
2. **Migrations:** run `npx prisma migrate deploy` against the target database
   **during the release step**, before starting the new app version, e.g.
   `cd backend && npm ci && npx prisma migrate deploy && npm run build`.
   Migrations are additive; keep Postgres upgrades and Prisma migrations in the
   release pipeline, not ad-hoc against production.
3. **Backend deploy:** build `backend` (`npm ci && npm run build`) and start with
   `npm start` (or container CMD `node dist/index.js`) with `NODE_ENV=production`.
   Confirm readiness with `GET /api/health/ready` on the private port.
4. **Frontend deploy:** build `frontend` (`npm ci && npm run build`), upload
   `frontend/dist` to CDN/static host, and configure the `/api` rewrite/proxy to
   the backend (same origin recommended).
5. **Storage:** create an S3-compatible bucket and a scoped key (PutObject,
   GetObject, DeleteObject on the prefix used by SAM). Enable CORS on the bucket
   for `https://ROOT_DOMAIN` and `https://*.ROOT_DOMAIN` plus school custom
   domains if files are fetched cross-origin:
   - Allowed methods: `GET`, `HEAD` (and `PUT` only if using direct browser
     uploads — SAM currently uploads through the backend, so GET/HEAD suffices).
   - Allowed origins: `https://ROOT_DOMAIN`, `https://*.ROOT_DOMAIN`, and
     verified custom domains (or use a public CDN base URL via
     `S3_PUBLIC_BASE_URL`).
   Set `STORAGE_DRIVER=s3` and the `S3_*` variables. `GET /uploads/*` remains
   only for the local dev driver.
6. **Seed (only if you want demo data in a non-production env):**
   `cd backend && npx tsx prisma/seed.ts` or `npm run db:seed`. Never seed demo
   passwords into production; create real schools via the platform console or
   signup and rotate platform admin credentials.
7. **Reverse proxy / HTTPS:** terminate TLS at the edge/load balancer (Caddy,
   nginx, Cloudflare, managed platform). Forward `Host`, `X-Forwarded-For`,
   `X-Forwarded-Proto`; set `trust proxy` already enabled when `NODE_ENV=production`.
   Enforce HTTPS redirect and HSTS. Keep `/api` and `/uploads` on the same origin
   as the frontend to avoid mixed-content issues.

### Wildcard DNS & TLS

- Create `A`/`AAAA` (or `CNAME` for managed hosts) for `ROOT_DOMAIN` and
  `*.ROOT_DOMAIN` pointing to the frontend/CDN.
- Edge must present a certificate valid for `ROOT_DOMAIN` and
  `*.ROOT_DOMAIN` (wildcard cert or provider-managed certificate).
- **Custom domains:** schools add a custom domain in Admin → Site & Domains.
  The UI shows the CNAME target `{schoolSlug}.ROOT_DOMAIN` (and optional A
  record target from `CUSTOM_DOMAIN_A_TARGET`). After DNS propagates, the school
  runs verify; the backend re-checks DNS and stores `Domain.status = VERIFIED`.
  Only verified domains on ACTIVE schools are accepted by public site resolution
  and the dynamic CORS allowlist.
- For automated TLS on custom domains use either:
  - **Cloudflare for SaaS** (custom hostnames API + fallback origin), or
  - **Caddy on-demand TLS** (ask endpoint authorizing hostnames only when the
    backend confirms the hostname is a verified Domain on an active school).

## 4. Paystack Live Setup

### Platform billing (SAM collects school subscriptions)

1. Complete Paystack business verification and switch to live keys.
2. Set `PAYSTACK_MODE=live`, `PAYSTACK_SECRET_KEY=sk_live_...` in the backend
   secret manager; set `APP_URL=https://ROOT_DOMAIN`.
3. Configure the Paystack webhook URL:
   `https://ROOT_DOMAIN/api/webhooks/paystack` (or the api subdomain if `/api`
   is proxied at the root). Subscribe to `charge.success`.
4. Webhook signatures are verified with `PAYSTACK_SECRET_KEY`; keep logs free
   of the secret and test with a test-mode charge first.
5. Portal subscriptions are collected into the platform Paystack account —
   do **not** pass a school subaccount for `metadata.kind = BILLING`.
6. Verify manual bank-transfer settlement in Platform Admin → Billing
   (invoice mark-paid), which extends the subscription and audits the action.

### School fee payments (schools collect their own fees)

Each school connects its own Paystack subaccount so fee money settles to the
school, not SAM:

1. School completes Paystack onboarding (or uses an existing Paystack account)
   and creates a **subaccount** in the school's Paystack dashboard with its
   settlement bank account. Note the subaccount code (`ACCT_...`).
2. Enter it in **Admin → School Settings → Payments** (`settings.paystackSubaccountCode`,
   `paystackSubaccountName`, `paystackBankName`, `paystackAccountNumber`).
   SAM uses it only when initializing school fee payments, never for platform
   billing invoices.
3. School fee webhook goes to the same `POST /api/webhooks/paystack`; the
   handler validates the signature, checks amount/status, and settles the fee
   invoice idempotently (replays are safe).
4. Test with Paystack test keys/test cards before enabling live keys. Keep
   manual cash/transfer recording available for offline reconciliation.

## 5. Email Setup (Resend or SMTP)

1. Choose `EMAIL_PROVIDER=resend` or `smtp`.
2. **Resend:** verify the sending domain in Resend, create an API key with send
   permission, set `RESEND_API_KEY` and `EMAIL_FROM` (e.g.
   `"SAM Notifications" <no-reply@sam.example>`).
3. **SMTP:** set `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`,
   `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`. Use a provider with a verified
   sending domain or dedicated IP.
4. DNS records for the **sending domain**:
   - **SPF:** `TXT @ "v=spf1 include:<provider-spf-include> ~all"` (exact include
     from provider).
   - **DKIM:** publish provider-supplied public key records (one or more CNAME/TXT
     selectors).
   - **DMARC:** start with `_dmarc TXT "v=DMARC1; p=none; rua=mailto:dmarc@ROOT_DOMAIN; ruf=mailto:dmarc@ROOT_DOMAIN"`
     then move to `p=quarantine` / `p=reject` after monitoring.
   - Wait for DNS propagation, then send a test invite/reset/receipt from a
     staging school and check headers (`SPF=pass`, `DKIM=pass`, `DMARC=pass`).
5. Templates cover invite, password reset, announcements, MGT copies, fee
   receipts and billing renewal reminders (`src/lib/notifications/templates.ts`).
   Announcements/receipts/reminders are queued via the outbox and retried with
   exponential backoff (max 5 attempts by default, then FAILED for inspection).

## 6. SMS Setup (Termii)

1. Set `SMS_PROVIDER=termii`, `TERMII_API_KEY`, `TERMII_SENDER_ID`, and
   `TERMII_BASE_URL=https://api.ng.termii.com` (or provider regional URL).
2. Register the **sender ID** with Termii/NCC; unregistered alpha sender IDs are
   rejected by Nigerian networks. Keep `TERMII_SENDER_ID` short and approved.
3. SAM normalizes phone numbers to international digits (`234...`) before
   sending `POST /api/sms/send` with `type: 'plain'`, `channel: 'generic'`.
4. SMS/WhatsApp usage is tracked locally by counting `SENT` outbox messages per
   school per UTC calendar month against the plan's `features.smsCreditsAllowance`
   (shown in billing usage). This is usage tracking, **not** Termii's billing
   API/balance.

## 7. WhatsApp Setup (Meta Cloud API)

1. Create a Meta app with WhatsApp Business Platform product, a verified
   business, a phone number and a permanent access token (system user token).
2. Set `WHATSAPP_PROVIDER=meta`, `WHATSAPP_TOKEN`,
   `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_API_VERSION=v20.0`.
3. Create and get approval for message templates. To send template messages set
   `WHATSAPP_TEMPLATE_NAME` (and optionally `WHATSAPP_TEMPLATE_LANGUAGE=en` /
   `en_US`); otherwise SAM sends plain text messages (`type: 'text'`), which
   only work inside the 24-hour customer service window. For announcements and
   receipts in production, use an approved template (and extend the adapter if
   you need template variable parameters).
4. **Fallback behavior:** WhatsApp deliveries go through the same outbox queue
   with exponential retries (`1s, 2s, 4s …` capped at 1 hour, max 5 attempts);
   after max attempts the message is marked `FAILED` with `lastError` visible in
   the announcement delivery view. SAM does **not** automatically re-route a
   failed WhatsApp message to SMS/email; schools should keep students linked to
   SMS/email as fallback channels, and operators can inspect/requeue failed
   outbox rows (see `docs/OPERATIONS.md`). Cost/time limits from Meta apply.

## 8. Backups, Monitoring & Logging

- **Postgres backups:** automated daily full backup + WAL/PITR if supported;
  retain at least 7–30 days. Test restore monthly (see `docs/OPERATIONS.md`).
- **Uploads:** enable bucket versioning/lifecycle and lifecycle retention; S3
  objects should be backed up or replicated if required by policy.
- **Health:** point uptime monitoring at:
  - `GET /api/health` → `200 { status: 'ok', uptime }` (liveness)
  - `GET /api/health/ready` → `200 { status: 'ready', database: 'ok' }` (readiness,
    checks Postgres `SELECT 1`; returns 503 `{ status: 'unavailable' }` on failure)
- **Logs:** backend emits structured JSON lines (`time`, `level`, `message`,
  plus request `requestId`, method, path, status, duration, userId). Incoming
  `x-request-id` is echoed and returned on every response; include it when
  investigating. Configure log retention and alert on `level=error` and readiness
  failures. Do not log request bodies, passwords, OTPs or tokens.
- **Metrics/uptime:** monitor container restarts, CPU/memory, Postgres
  connections/storage, outbox `FAILED` count, billing `PAST_DUE`/`GRACE` counts
  and payment webhook failures (queries in `docs/OPERATIONS.md`).
- **Error tracking:** `SENTRY_DSN` is reserved as an optional placeholder; no
  Sentry SDK is wired in Phase 8 — add the SDK in `src/index.ts`/errorHandler if
  desired.
- **Rate limits:** in-memory per-instance fixed-window limiters; for multi-instance
  production behind a load balancer either use sticky sessions or move to a
  shared store (Redis) before horizontal scaling. Limits are configurable via
  env and respect `trust proxy`.

## 9. Production Go-Live Checklist

- [ ] Production secrets generated and stored in secret manager; `.env` never committed.
- [ ] `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` are long random values; test secrets are not reused.
- [ ] `NODE_ENV=production`, `APP_URL=https://ROOT_DOMAIN`, `APP_BASE_DOMAIN=ROOT_DOMAIN`, `CORS_ORIGINS` set.
- [ ] Managed Postgres provisioned, backups enabled, restore drill passed.
- [ ] `npx prisma migrate deploy` run in release pipeline; app `/api/health/ready` green.
- [ ] Wildcard DNS `*.ROOT_DOMAIN` + TLS certificate active; custom domain TLS plan chosen.
- [ ] S3 bucket/keys configured, private ACL, lifecycle/versioning, CORS reviewed.
- [ ] Email domain SPF/DKIM/DMARC verified; transactional template test sent.
- [ ] SMS sender ID approved with Termii; live credits monitored.
- [ ] WhatsApp business number + approved template configured; fallback channel policy agreed.
- [ ] Paystack live keys set; platform webhook URL configured; fee subaccount flow tested in test mode.
- [ ] Rate limits tuned for expected traffic; monitoring/alerts on readiness, errors and failed outbox.
- [ ] Backups + restore drill scheduled; log retention configured; `x-request-id` visible in logs.
- [ ] Platform admin created with a non-default password; demo credentials removed/changed.
- [ ] Pilot schools onboarded (site, classes/terms/grading, student import, staff invites, fees, results, announcements).
- [ ] Billing go-live verified (founding discounts, manual transfer reconciliation, renewal reminders).
