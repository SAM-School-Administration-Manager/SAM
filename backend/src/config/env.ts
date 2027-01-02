import 'dotenv/config'
import { z } from 'zod'

const booleanString = (defaultValue: boolean) =>
  z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => (value === undefined ? defaultValue : value === 'true'))

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  APP_BASE_DOMAIN: z.string().min(1).default('localhost'),
  APP_URL: z.string().url().default('http://localhost:5173'),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  UPLOAD_DIR: z.string().min(1).default('uploads'),
  CUSTOM_DOMAIN_A_TARGET: z.string().trim().default(''),
  EMAIL_PROVIDER: z.enum(['mock', 'console', 'resend', 'smtp']).default('mock'),
  SMS_PROVIDER: z.enum(['mock', 'console', 'termii']).default('mock'),
  WHATSAPP_PROVIDER: z.enum(['mock', 'console', 'meta']).default('mock'),
  RESEND_API_KEY: z.string().default(''),
  EMAIL_FROM: z.string().trim().default(''),
  SMTP_HOST: z.string().trim().default(''),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: booleanString(false),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  TERMII_API_KEY: z.string().default(''),
  TERMII_SENDER_ID: z.string().trim().default(''),
  TERMII_BASE_URL: z.string().url().default('https://api.ng.termii.com'),
  WHATSAPP_TOKEN: z.string().default(''),
  WHATSAPP_PHONE_NUMBER_ID: z.string().trim().default(''),
  WHATSAPP_API_VERSION: z.string().trim().default('v20.0'),
  WHATSAPP_TEMPLATE_NAME: z.string().trim().default(''),
  WHATSAPP_TEMPLATE_LANGUAGE: z.string().trim().default('en'),
  PROVIDER_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
  OUTBOX_POLL_MS: z.coerce.number().int().positive().default(5000),
  PAYSTACK_MODE: z.enum(['mock', 'live']).default('mock'),
  PAYSTACK_SECRET_KEY: z.string().min(1).default('sk_test_sam_dev_mock_secret'),
  PAYSTACK_BASE_URL: z.string().url().default('https://api.paystack.co'),
  REMITA_CREDENTIALS_KEY: z.string().default(''),
  REMITA_BASE_URL: z.string().url().default('https://login.remita.net'),
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  S3_ENDPOINT: z.string().trim().default(''),
  S3_REGION: z.string().trim().default(''),
  S3_BUCKET: z.string().trim().default(''),
  S3_ACCESS_KEY_ID: z.string().trim().default(''),
  S3_SECRET_ACCESS_KEY: z.string().trim().default(''),
  S3_FORCE_PATH_STYLE: booleanString(false),
  S3_PUBLIC_BASE_URL: z.string().trim().default(''),
  S3_SIGNED_URL_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
  RATE_LIMIT_ENABLED: z.enum(['true', 'false']).optional(),
  RATE_LIMIT_AUTH_MAX: z.coerce.number().int().positive().default(20),
  RATE_LIMIT_AUTH_IP_MAX: z.coerce.number().int().positive().default(300),
  RATE_LIMIT_AUTH_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_OTP_MAX: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_OTP_WINDOW_MS: z.coerce.number().int().positive().default(10 * 60 * 1000),
  RATE_LIMIT_PUBLIC_MAX: z.coerce.number().int().positive().default(120),
  RATE_LIMIT_PUBLIC_WINDOW_MS: z.coerce.number().int().positive().default(60 * 1000),
  RATE_LIMIT_ADMISSIONS_MAX: z.coerce.number().int().positive().default(20),
  RATE_LIMIT_ADMISSIONS_WINDOW_MS: z.coerce.number().int().positive().default(10 * 60 * 1000),
  RATE_LIMIT_UPLOAD_MAX: z.coerce.number().int().positive().default(30),
  RATE_LIMIT_UPLOAD_WINDOW_MS: z.coerce.number().int().positive().default(60 * 1000),
  RATE_LIMIT_BILLING_MAX: z.coerce.number().int().positive().default(30),
  RATE_LIMIT_BILLING_WINDOW_MS: z.coerce.number().int().positive().default(60 * 1000),
  RATE_LIMIT_FEE_REQUEST_MAX: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_FEE_REQUEST_WINDOW_MS: z.coerce.number().int().positive().default(10 * 60 * 1000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
  SENTRY_DSN: z.string().trim().default(''),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`)
  throw new Error(`Invalid environment configuration:\n${issues.join('\n')}`)
}

const data = parsed.data

export const env = {
  ...data,
  corsOrigins: data.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
}
