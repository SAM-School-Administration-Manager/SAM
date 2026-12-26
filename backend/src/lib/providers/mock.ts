import { env } from '../../config/env.js'
import type {
  EmailMessage,
  EmailProvider,
  SmsMessage,
  SmsProvider,
  WhatsAppMessage,
  WhatsAppProvider,
} from './types.js'

function logMock(message: {
  provider: string
  recipient: string
  subject?: string | null
  body: string
}): void {
  if (env.NODE_ENV === 'development') {
    console.log(
      `[dev-outbox] ${message.provider} -> ${message.recipient}${message.subject ? ` | ${message.subject}` : ''}`,
    )
    console.log(`[dev-outbox] ${message.body}`)
  }
}

export function createMockEmailProvider(): EmailProvider {
  return {
    name: 'mock',
    async send(message: EmailMessage) {
      logMock({ provider: 'EMAIL', recipient: message.to, subject: message.subject, body: message.text })
    },
  }
}

export function createMockSmsProvider(): SmsProvider {
  return {
    name: 'mock',
    async send(message: SmsMessage) {
      logMock({ provider: 'SMS', recipient: message.to, body: message.body })
    },
  }
}

export function createMockWhatsAppProvider(): WhatsAppProvider {
  return {
    name: 'mock',
    async send(message: WhatsAppMessage) {
      logMock({ provider: 'WHATSAPP', recipient: message.to, body: message.body })
    },
  }
}
