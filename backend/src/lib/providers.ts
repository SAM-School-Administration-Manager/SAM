import crypto from 'node:crypto'
import { env } from '../config/env.js'
import { AppError } from './errors.js'

export type DevMessage = {
  to: string
  subject?: string
  body: string
}

function ensureDevDelivery(kind: string): void {
  if (env.NODE_ENV === 'production') {
    throw new AppError(503, 'PROVIDER_NOT_CONFIGURED', `${kind} delivery is not configured yet`)
  }
}

export async function sendEmail(message: DevMessage): Promise<void> {
  ensureDevDelivery('Email')
  if (env.NODE_ENV === 'development') {
    console.log(`[dev:email] to=${message.to} subject=${message.subject ?? ''}\n${message.body}`)
  }
}

export async function sendChannelMessage(channel: 'sms' | 'whatsapp', message: DevMessage): Promise<void> {
  ensureDevDelivery(channel === 'sms' ? 'SMS' : 'WhatsApp')
  if (env.NODE_ENV === 'development') {
    console.log(`[dev:${channel}] to=${message.to}\n${message.body}`)
  }
}

export function generateOtp(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0')
}
