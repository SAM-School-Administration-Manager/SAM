import type { ChannelType } from '@prisma/client'

export type EmailMessage = {
  to: string
  subject: string
  text: string
}

export type SmsMessage = {
  to: string
  body: string
}

export type WhatsAppMessage = {
  to: string
  body: string
}

export interface EmailProvider {
  readonly name: string
  send(message: EmailMessage): Promise<void>
}

export interface SmsProvider {
  readonly name: string
  send(message: SmsMessage): Promise<void>
}

export interface WhatsAppProvider {
  readonly name: string
  send(message: WhatsAppMessage): Promise<void>
}

export type OutboxProviderMessage = {
  provider: ChannelType
  recipient: string
  subject?: string | null
  body: string
  kind?: string
  messageId?: string
}

export type CapturedProviderMessage = OutboxProviderMessage & {
  sentAt: Date
}
