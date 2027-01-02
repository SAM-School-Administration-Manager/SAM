import { createHash } from 'node:crypto'
import type { Request, RequestHandler } from 'express'
import { env } from '../config/env.js'

export type RateLimitOptions = {
  windowMs: number
  max: number
  keyPrefix: string
  keyFn?: (req: Request) => string | undefined
  /** Forces the limiter on even in NODE_ENV=test (used by unit tests). */
  force?: boolean
}

type Bucket = {
  count: number
  resetAt: number
}

const buckets = new Map<string, Bucket>()
let lastPrunedAt = 0

export function resetRateLimits(): void {
  buckets.clear()
  lastPrunedAt = 0
}

export function rateLimitBucketCount(): number {
  return buckets.size
}

function isRateLimitingEnabled(force?: boolean): boolean {
  if (force) return true
  if (env.RATE_LIMIT_ENABLED === 'true') return true
  if (env.RATE_LIMIT_ENABLED === 'false') return false
  return env.NODE_ENV !== 'test'
}

function pruneExpired(now: number): void {
  if (now - lastPrunedAt < 1000 && buckets.size < 5000) return
  lastPrunedAt = now
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) {
      buckets.delete(key)
    }
  }
}

function clientKey(req: Request, keyPrefix: string, keyFn?: (req: Request) => string | undefined): string {
  const custom = keyFn?.(req)
  if (custom) return `${keyPrefix}:${custom}`
  const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown'
  return `${keyPrefix}:${ip}`
}

export function createRateLimiter(options: RateLimitOptions): RequestHandler {
  const { windowMs, max, keyPrefix } = options

  return (req, res, next) => {
    if (!isRateLimitingEnabled(options.force)) {
      next()
      return
    }

    const now = Date.now()
    pruneExpired(now)

    const key = clientKey(req, keyPrefix, options.keyFn)
    let bucket = buckets.get(key)
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs }
      buckets.set(key, bucket)
    }
    bucket.count += 1

    const remaining = Math.max(0, max - bucket.count)
    res.setHeader('X-RateLimit-Limit', String(max))
    res.setHeader('X-RateLimit-Remaining', String(remaining))
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)))

    if (bucket.count > max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))
      res.setHeader('Retry-After', String(retryAfterSeconds))
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please try again shortly.',
          details: { retryAfterSeconds },
        },
      })
      return
    }
    next()
  }
}

/**
 * Per-IP ceiling across auth endpoints (including token refresh). Generous enough for a school lab
 * or campus NAT where many users share one public IP.
 */
export const authIpRateLimiter = createRateLimiter({
  windowMs: env.RATE_LIMIT_AUTH_WINDOW_MS,
  max: env.RATE_LIMIT_AUTH_IP_MAX,
  keyPrefix: 'auth-ip',
})

/**
 * Brute-force limit per IP + account identifier (hashed so identifiers are not kept in clear in memory).
 * Different accounts behind the same school IP do not consume each other's login attempts.
 */
export const authRateLimiter = createRateLimiter({
  windowMs: env.RATE_LIMIT_AUTH_WINDOW_MS,
  max: env.RATE_LIMIT_AUTH_MAX,
  keyPrefix: 'auth',
  keyFn: (req) => {
    const body = (req.body ?? {}) as Record<string, unknown>
    const identifier =
      body.identifier ?? body.email ??
      (body.admissionNumber ? `${String(body.schoolSlug ?? '')}:${body.admissionNumber}` : '')
    const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown'
    const digest = identifier
      ? createHash('sha256').update(String(identifier).trim().toLowerCase()).digest('hex').slice(0, 24)
      : 'no-identifier'
    return `${ip}:${digest}`
  },
})

export const otpRateLimiter = createRateLimiter({
  windowMs: env.RATE_LIMIT_OTP_WINDOW_MS,
  max: env.RATE_LIMIT_OTP_MAX,
  keyPrefix: 'otp',
  keyFn: (req) => req.authUser?.id,
})

export const publicRateLimiter = createRateLimiter({
  windowMs: env.RATE_LIMIT_PUBLIC_WINDOW_MS,
  max: env.RATE_LIMIT_PUBLIC_MAX,
  keyPrefix: 'public',
})

export const admissionsRateLimiter = createRateLimiter({
  windowMs: env.RATE_LIMIT_ADMISSIONS_WINDOW_MS,
  max: env.RATE_LIMIT_ADMISSIONS_MAX,
  keyPrefix: 'admissions',
})

export const uploadRateLimiter = createRateLimiter({
  windowMs: env.RATE_LIMIT_UPLOAD_WINDOW_MS,
  max: env.RATE_LIMIT_UPLOAD_MAX,
  keyPrefix: 'upload',
  keyFn: (req) => req.authUser?.id,
})

export const billingRateLimiter = createRateLimiter({
  windowMs: env.RATE_LIMIT_BILLING_WINDOW_MS,
  max: env.RATE_LIMIT_BILLING_MAX,
  keyPrefix: 'billing',
  keyFn: (req) => req.authUser?.id,
})

export const feeRequestRateLimiter = createRateLimiter({
  windowMs: env.RATE_LIMIT_FEE_REQUEST_WINDOW_MS,
  max: env.RATE_LIMIT_FEE_REQUEST_MAX,
  keyPrefix: 'fee-request',
  keyFn: (req) => {
    const body = (req.body ?? {}) as Record<string, unknown>
    const slug = typeof req.params.schoolSlug === 'string' ? req.params.schoolSlug : ''
    const admissionNo =
      typeof body.admissionNo === 'string' ? body.admissionNo.trim().toLowerCase() : ''
    const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown'
    const digest = admissionNo
      ? createHash('sha256').update(`${slug}:${admissionNo}`).digest('hex').slice(0, 24)
      : 'no-admission'
    return `${ip}:${digest}`
  },
})
