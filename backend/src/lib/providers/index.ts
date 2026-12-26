import { env } from '../../config/env.js'
import { recordProviderMessage } from './capture.js'
import { createResendEmailProvider } from './email.resend.js'
import { createSmtpEmailProvider } from './email.smtp.js'
import {
  createMockEmailProvider,
  createMockSmsProvider,
  createMockWhatsAppProvider,
} from './mock.js'
import { createTermiiSmsProvider } from './sms.termii.js'
import { createMetaWhatsAppProvider } from './whatsapp.meta.js'
import type {
  CapturedProviderMessage,
  EmailProvider,
  OutboxProviderMessage,
  SmsProvider,
  WhatsAppProvider,
} from './types.js'

export { getCapturedProviderMessages, clearCapturedProviderMessages } from './capture.js'
export { createMockEmailProvider, createMockSmsProvider, createMockWhatsAppProvider } from './mock.js'
export { createResendEmailProvider } from './email.resend.js'
export { createSmtpEmailProvider } from './email.smtp.js'
export { createTermiiSmsProvider, normalizeToInternationalDigits } from './sms.termii.js'
export { createMetaWhatsAppProvider } from './whatsapp.meta.js'
export type {
  CapturedProviderMessage,
  EmailMessage,
  EmailProvider,
  OutboxProviderMessage,
  SmsMessage,
  SmsProvider,
  WhatsAppMessage,
  WhatsAppProvider,
} from './types.js'

export function getEmailProvider(): EmailProvider {
  switch (env.EMAIL_PROVIDER) {
    case 'mock':
    case 'console':
      return createMockEmailProvider()
    case 'resend':
      return createResendEmailProvider({
        apiKey: env.RESEND_API_KEY,
        from: env.EMAIL_FROM,
        timeoutMs: env.PROVIDER_TIMEOUT_MS,
      })
    case 'smtp':
      return createSmtpEmailProvider({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
        from: env.EMAIL_FROM,
      })
    default:
      throw new Error(`Unsupported email provider: ${String(env.EMAIL_PROVIDER)}`)
  }
}

export function getSmsProvider(): SmsProvider {
  switch (env.SMS_PROVIDER) {
    case 'mock':
    case 'console':
      return createMockSmsProvider()
    case 'termii':
      return createTermiiSmsProvider({
        apiKey: env.TERMII_API_KEY,
        senderId: env.TERMII_SENDER_ID,
        baseUrl: env.TERMII_BASE_URL,
        timeoutMs: env.PROVIDER_TIMEOUT_MS,
      })
    default:
      throw new Error(`Unsupported SMS provider: ${String(env.SMS_PROVIDER)}`)
  }
}

export function getWhatsAppProvider(): WhatsAppProvider {
  switch (env.WHATSAPP_PROVIDER) {
    case 'mock':
    case 'console':
      return createMockWhatsAppProvider()
    case 'meta':
      return createMetaWhatsAppProvider({
        token: env.WHATSAPP_TOKEN,
        phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
        apiVersion: env.WHATSAPP_API_VERSION,
        templateName: env.WHATSAPP_TEMPLATE_NAME,
        templateLanguage: env.WHATSAPP_TEMPLATE_LANGUAGE,
        timeoutMs: env.PROVIDER_TIMEOUT_MS,
      })
    default:
      throw new Error(`Unsupported WhatsApp provider: ${String(env.WHATSAPP_PROVIDER)}`)
  }
}

/**
 * Dispatches an outbox message through the configured provider and records it
 * for test/dev capture. In default mock mode the capture shape is unchanged.
 */
export async function sendOutboxMessageToProvider(
  message: OutboxProviderMessage,
): Promise<void> {
  if (message.provider === 'EMAIL') {
    await getEmailProvider().send({
      to: message.recipient,
      subject: message.subject ?? '',
      text: message.body,
    })
  } else if (message.provider === 'SMS') {
    await getSmsProvider().send({ to: message.recipient, body: message.body })
  } else {
    await getWhatsAppProvider().send({ to: message.recipient, body: message.body })
  }
  recordProviderMessage(message)
}
