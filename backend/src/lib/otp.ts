import crypto from 'node:crypto'
import type { ChannelType } from '@prisma/client'
import { env } from '../config/env.js'
import { sendOutboxMessageToProvider } from './providers/index.js'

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

export async function deliverOtp(type: ChannelType, value: string, otp: string): Promise<void> {
  const body =
    type === 'EMAIL'
      ? `Your SAM verification code is ${otp}. Enter it to verify this channel. Valid for ${OTP_TTL_MINUTES} minutes. If you did not request this code, you can ignore this message.`
      : `Your SAM verification code is ${otp}. Valid for ${OTP_TTL_MINUTES} min.`
  await sendOutboxMessageToProvider({
    provider: type,
    recipient: value,
    subject: type === 'EMAIL' ? 'Your SAM channel verification code' : null,
    body,
    kind: 'CHANNEL_OTP',
  })
}
