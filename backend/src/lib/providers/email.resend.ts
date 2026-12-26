import type { EmailMessage, EmailProvider } from './types.js'
import { postJson, readErrorDetail } from './http.js'

export type ResendConfig = {
  apiKey: string
  from: string
  baseUrl?: string
  timeoutMs?: number
  fetchImpl?: typeof fetch
}

export function createResendEmailProvider(config: ResendConfig): EmailProvider {
  if (!config.apiKey) {
    throw new Error('Resend email provider requires RESEND_API_KEY')
  }
  if (!config.from) {
    throw new Error('Resend email provider requires EMAIL_FROM')
  }
  const baseUrl = (config.baseUrl ?? 'https://api.resend.com').replace(/\/+$/, '')

  return {
    name: 'resend',
    async send(message: EmailMessage) {
      const response = await postJson(
        `${baseUrl}/emails`,
        {
          headers: {
            Authorization: `Bearer ${config.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: {
            from: config.from,
            to: [message.to],
            subject: message.subject,
            text: message.text,
          },
        },
        {
          fetchImpl: config.fetchImpl,
          timeoutMs: config.timeoutMs,
          providerLabel: 'Resend email',
        },
      )
      if (!response.ok) {
        const detail = await readErrorDetail(response)
        throw new Error(
          `Resend email failed with status ${response.status}${detail ? `: ${detail}` : ''}`,
        )
      }
    },
  }
}
