import { env } from '../config/env.js'

type LogLevel = 'debug' | 'info' | 'warn' | 'error'

const LEVEL_WEIGHT: Record<LogLevel | 'silent', number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 99,
}

const SENSITIVE_KEY_PATTERN = /password|token|secret|otp|authorization|cookie/i

function sanitizeMeta(meta: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!meta) return {}
  const clean: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(meta)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) continue
    clean[key] = value
  }
  return clean
}

function isEnabled(level: LogLevel): boolean {
  if (env.NODE_ENV === 'test' && env.LOG_LEVEL !== 'debug') return false
  return LEVEL_WEIGHT[level] >= LEVEL_WEIGHT[env.LOG_LEVEL ?? 'info']
}

function write(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
  if (!isEnabled(level)) return
  const entry = {
    time: new Date().toISOString(),
    level,
    message,
    ...sanitizeMeta(meta),
  }
  const line = JSON.stringify(entry)
  if (level === 'error') {
    console.error(line)
  } else if (level === 'warn') {
    console.warn(line)
  } else {
    console.log(line)
  }
}

export const logger = {
  debug(message: string, meta?: Record<string, unknown>) {
    write('debug', message, meta)
  },
  info(message: string, meta?: Record<string, unknown>) {
    write('info', message, meta)
  },
  warn(message: string, meta?: Record<string, unknown>) {
    write('warn', message, meta)
  },
  error(message: string, meta?: Record<string, unknown>) {
    write('error', message, meta)
  },
}
