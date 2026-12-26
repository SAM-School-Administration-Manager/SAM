import { getEmailProvider } from './providers/index.js'

export type EmailMessage = {
  to: string
  subject: string
  text: string
}

/**
 * Direct transactional email helper (e.g. staff invites). Uses the configured
 * email provider; in dev/test mode the mock provider logs instead of sending.
 */
export async function sendEmail(message: EmailMessage): Promise<void> {
  await getEmailProvider().send(message)
}
