import crypto from 'node:crypto'
import { env } from '../config/env.js'

export const OTP_TTL_MINUTES = 10
export const OTP_MAX_ATTEMPTS = 5

export function generateOtp(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0')
}

export function otpExpiry(): Date {
  return new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000)
}

export function devOtpsEnabled(): boolean {
  return env.NODE_ENV !== 'production'
}

/** Dev delivery adapter. Real SMS/WhatsApp/email OTP providers arrive in Phase 8. */
export function deliverOtp(type: string, value: string, otp: string): void {
  if (env.NODE_ENV === 'development') {
    console.log(`[dev-otp] ${type} ${value}: ${otp}`)
  }
}
