import nodemailer from 'nodemailer'
import type { EmailMessage, EmailProvider } from './types.js'

export type SmtpTransport = {
  sendMail(options: {
    from: string
    to: string
    subject: string
    text: string
  }): Promise<unknown>
}

export type SmtpConfig = {
  host: string
  port: number
  secure: boolean
  user?: string
  pass?: string
  from: string
  transport?: SmtpTransport
}

export function createSmtpEmailProvider(config: SmtpConfig): EmailProvider {
  if (!config.host) {
    throw new Error('SMTP email provider requires SMTP_HOST')
  }
  if (!config.from) {
    throw new Error('SMTP email provider requires EMAIL_FROM')
  }

  const transport: SmtpTransport =
    config.transport ??
    (nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      ...(config.user ? { auth: { user: config.user, pass: config.pass ?? '' } } : {}),
    }) as unknown as SmtpTransport)

  return {
    name: 'smtp',
    async send(message: EmailMessage) {
      try {
        await transport.sendMail({
          from: config.from,
          to: message.to,
          subject: message.subject,
          text: message.text,
        })
      } catch (error) {
        const detail = error instanceof Error ? error.message : 'unknown error'
        throw new Error(`SMTP email send failed: ${detail}`)
      }
    },
  }
}
