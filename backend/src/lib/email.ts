import { env } from '../config/env.js'

export type EmailMessage = {
  to: string
  subject: string
  text: string
}

/**
 * Dev driver for Phase 1: logs invitations in development only.
 * A real provider adapter replaces this in Phase 8.
 */
export async function sendEmail(message: EmailMessage): Promise<void> {
  if (env.NODE_ENV === 'development') {
    console.log(`[dev-email] To: ${message.to} | Subject: ${message.subject}`)
    console.log(`[dev-email] ${message.text}`)
  }
}
