import { normalizePhone } from '../phone.js'
import { postJson, readErrorDetail } from './http.js'
import type { SmsMessage, SmsProvider } from './types.js'

export type TermiiConfig = {
  apiKey: string
  senderId: string
  baseUrl?: string
  timeoutMs?: number
  fetchImpl?: typeof fetch
}

/** Converts a phone number to international digits (e.g. 2348012345678). */
export function normalizeToInternationalDigits(raw: string): string | null {
  const normalized = normalizePhone(raw)
  if (!normalized) return null
  return normalized.replace(/^\+/, '')
}

export function createTermiiSmsProvider(config: TermiiConfig): SmsProvider {
  if (!config.apiKey) {
    throw new Error('Termii SMS provider requires TERMII_API_KEY')
  }
  if (!config.senderId) {
    throw new Error('Termii SMS provider requires TERMII_SENDER_ID')
  }
  const baseUrl = (config.baseUrl ?? 'https://api.ng.termii.com').replace(/\/+$/, '')

  return {
    name: 'termii',
    async send(message: SmsMessage) {
      const to = normalizeToInternationalDigits(message.to)
      if (!to) {
        throw new Error(`Invalid SMS recipient phone number: ${message.to}`)
      }
      const response = await postJson(
        `${baseUrl}/api/sms/send`,
        {
          headers: { 'Content-Type': 'application/json' },
          body: {
            to,
            from: config.senderId,
            sms: message.body,
            type: 'plain',
            channel: 'generic',
            api_key: config.apiKey,
          },
        },
        {
          fetchImpl: config.fetchImpl,
          timeoutMs: config.timeoutMs,
          providerLabel: 'Termii SMS',
        },
      )
      if (!response.ok) {
        const detail = await readErrorDetail(response)
        throw new Error(
          `Termii SMS failed with status ${response.status}${detail ? `: ${detail}` : ''}`,
        )
      }
    },
  }
}
