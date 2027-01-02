import os from 'node:os'
import path from 'node:path'

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://sam:sam@localhost:5435/sam_test'

export const TEST_ENV = {
  NODE_ENV: 'test',
  DATABASE_URL: TEST_DATABASE_URL,
  JWT_ACCESS_SECRET: 'test-access-secret-at-least-32-characters-long',
  JWT_REFRESH_SECRET: 'test-refresh-secret-at-least-32-characters-long',
  ACCESS_TOKEN_TTL_SECONDS: '900',
  REFRESH_TOKEN_TTL_DAYS: '30',
  APP_BASE_DOMAIN: 'localhost',
  APP_URL: 'http://localhost:5173',
  CORS_ORIGINS: 'http://localhost:5173',
  UPLOAD_DIR: path.join(os.tmpdir(), 'sam-test-uploads'),
  CUSTOM_DOMAIN_A_TARGET: '',
  EMAIL_PROVIDER: 'mock',
  SMS_PROVIDER: 'mock',
  WHATSAPP_PROVIDER: 'mock',
  OUTBOX_POLL_MS: '5000',
  PAYSTACK_MODE: 'mock',
  PAYSTACK_SECRET_KEY: 'sk_test_mock_secret_key',
  PAYSTACK_BASE_URL: 'https://api.paystack.co',
  REMITA_CREDENTIALS_KEY: 'test-remita-credentials-key-at-least-32-chars',
  REMITA_BASE_URL: 'https://login.remita.net',
}
