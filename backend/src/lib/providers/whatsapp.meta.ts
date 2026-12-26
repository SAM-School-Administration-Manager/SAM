import { normalizeToInternationalDigits } from './sms.termii.js'
import { postJson, readErrorDetail } from './http.js'
import type { WhatsAppMessage, WhatsAppProvider } from './types.js'

export type MetaWhatsAppConfig = {
  token: string
  phoneNumberId: string
  apiVersion?: string
  templateName?: string
  templateLanguage?: string
  baseUrl?: string
  timeoutMs?: number
  fetchImpl?: typeof fetch
}

export function createMetaWhatsAppProvider(config: MetaWhatsAppConfig): WhatsAppProvider {
  if (!config.token) {
    throw new Error('Meta WhatsApp provider requires WHATSAPP_TOKEN')
  }
  if (!config.phoneNumberId) {
    throw new Error('Meta WhatsApp provider requires WHATSAPP_PHONE_NUMBER_ID')
  }
  const rawVersion = (config.apiVersion ?? 'v20.0').trim()
  const version = rawVersion.startsWith('v') ? rawVersion : `v${rawVersion}`
  const baseUrl = (config.baseUrl ?? 'https://graph.facebook.com').replace(/\/+$/, '')
  const templateName = (config.templateName ?? '').trim()
  const templateLanguage = (config.templateLanguage ?? 'en').trim() || 'en'

  return {
    name: 'meta',
    async send(message: WhatsAppMessage) {
      const to = normalizeToInternationalDigits(message.to)
      if (!to) {
        throw new Error(`Invalid WhatsApp recipient phone number: ${message.to}`)
      }
      const body = templateName
        ? {
            messaging_product: 'whatsapp',
            to,
            type: 'template',
            template: {
              name: templateName,
              language: { code: templateLanguage },
            },
          }
        : {
            messaging_product: 'whatsapp',
            to,
            type: 'text',
            text: { preview_url: false, body: message.body },
          }

      const response = await postJson(
        `${baseUrl}/${version}/${config.phoneNumberId}/messages`,
        {
          headers: {
            Authorization: `Bearer ${config.token}`,
            'Content-Type': 'application/json',
          },
          body,
        },
        {
          fetchImpl: config.fetchImpl,
          timeoutMs: config.timeoutMs,
          providerLabel: 'Meta WhatsApp',
        },
      )
      if (!response.ok) {
        const detail = await readErrorDetail(response)
        throw new Error(
          `Meta WhatsApp failed with status ${response.status}${detail ? `: ${detail}` : ''}`,
        )
      }
    },
  }
}
