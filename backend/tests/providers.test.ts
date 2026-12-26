import { afterEach, describe, expect, it } from 'vitest'
import { env } from '../src/config/env.js'
import {
  buildAnnouncementTemplate,
  buildBillingReminderTemplate,
  buildFeeReceiptTemplate,
  buildInviteTemplate,
  buildMgtCopyTemplate,
  buildPasswordResetTemplate,
} from '../src/lib/notifications/templates.js'
import {
  channelPreferenceKey,
  notificationTypeForKind,
} from '../src/lib/notifications/mapping.js'
import { createResendEmailProvider } from '../src/lib/providers/email.resend.js'
import { createSmtpEmailProvider } from '../src/lib/providers/email.smtp.js'
import { createTermiiSmsProvider } from '../src/lib/providers/sms.termii.js'
import { createMetaWhatsAppProvider } from '../src/lib/providers/whatsapp.meta.js'
import {
  clearCapturedProviderMessages,
  getCapturedProviderMessages,
  getEmailProvider,
  getSmsProvider,
  getWhatsAppProvider,
  sendOutboxMessageToProvider,
} from '../src/lib/providers/index.js'
import { createStorageAdapter } from '../src/lib/storage.js'

type CapturedCall = {
  url: string
  method: string
  headers: Record<string, string>
  body: unknown
}

function fakeFetch(
  calls: CapturedCall[],
  response: () => Response = () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
) {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const headers: Record<string, string> = {}
    const initHeaders = init?.headers
    if (initHeaders && typeof initHeaders === 'object' && !Array.isArray(initHeaders)) {
      for (const [key, value] of Object.entries(initHeaders)) {
        headers[key.toLowerCase()] = String(value)
      }
    }
    calls.push({
      url: String(input),
      method: init?.method ?? 'GET',
      headers,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body,
    })
    return response()
  }) as unknown as typeof fetch
}

const providerEnvKeys = [
  'EMAIL_PROVIDER',
  'SMS_PROVIDER',
  'WHATSAPP_PROVIDER',
  'RESEND_API_KEY',
  'EMAIL_FROM',
  'SMTP_HOST',
  'TERMII_API_KEY',
  'TERMII_SENDER_ID',
  'WHATSAPP_TOKEN',
  'WHATSAPP_PHONE_NUMBER_ID',
] as const

const originalEnv = Object.fromEntries(providerEnvKeys.map((key) => [key, env[key]]))

afterEach(() => {
  for (const key of providerEnvKeys) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(env as any)[key] = originalEnv[key]
  }
  clearCapturedProviderMessages()
})

describe('Phase 8 — provider adapters and factories', () => {
  it('defaults to mock providers and captures outbox dispatches unchanged', async () => {
    expect(getEmailProvider().name).toBe('mock')
    expect(getSmsProvider().name).toBe('mock')
    expect(getWhatsAppProvider().name).toBe('mock')

    clearCapturedProviderMessages()
    await sendOutboxMessageToProvider({
      provider: 'EMAIL',
      recipient: 'owner@example.com',
      subject: 'Hello',
      body: 'Body text',
      kind: 'TEST',
      messageId: 'msg-1',
    })
    await sendOutboxMessageToProvider({
      provider: 'SMS',
      recipient: '+2348012345678',
      body: 'SMS text',
    })
    await sendOutboxMessageToProvider({
      provider: 'WHATSAPP',
      recipient: '+2348012345678',
      body: 'WA text',
    })
    const captured = getCapturedProviderMessages()
    expect(captured).toHaveLength(3)
    expect(captured[0]).toMatchObject({
      provider: 'EMAIL',
      recipient: 'owner@example.com',
      subject: 'Hello',
      body: 'Body text',
      kind: 'TEST',
      messageId: 'msg-1',
    })
    expect(captured[1]).toMatchObject({ provider: 'SMS', body: 'SMS text' })
    expect(captured[2]).toMatchObject({ provider: 'WHATSAPP', body: 'WA text' })
  })

  it('sends email through Resend HTTP API and surfaces non-2xx errors', async () => {
    const calls: CapturedCall[] = []
    const provider = createResendEmailProvider({
      apiKey: 're_test_key',
      from: 'School <no-reply@example.com>',
      fetchImpl: fakeFetch(calls),
    })
    await provider.send({ to: 'ada@example.com', subject: 'Welcome', text: 'Hello Ada' })
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe('https://api.resend.com/emails')
    expect(calls[0]!.method).toBe('POST')
    expect(calls[0]!.headers.authorization).toBe('Bearer re_test_key')
    expect(calls[0]!.headers['content-type']).toBe('application/json')
    expect(calls[0]!.body).toEqual({
      from: 'School <no-reply@example.com>',
      to: ['ada@example.com'],
      subject: 'Welcome',
      text: 'Hello Ada',
    })

    const failing = createResendEmailProvider({
      apiKey: 're_test_key',
      from: 'no-reply@example.com',
      fetchImpl: fakeFetch([], () => new Response('bad domain', { status: 422 })),
    })
    await expect(
      failing.send({ to: 'ada@example.com', subject: 'Hi', text: 'Body' }),
    ).rejects.toThrow(/Resend email failed with status 422/)

    expect(() => createResendEmailProvider({ apiKey: '', from: 'a@b.com' })).toThrow(
      /RESEND_API_KEY/,
    )
    expect(() => createResendEmailProvider({ apiKey: 'key', from: '' })).toThrow(/EMAIL_FROM/)
  })

  it('sends email through SMTP transport and validates config', async () => {
    expect(() =>
      createSmtpEmailProvider({ host: '', port: 587, secure: false, from: 'a@b.com' }),
    ).toThrow(/SMTP_HOST/)
    expect(() =>
      createSmtpEmailProvider({ host: 'smtp.example.com', port: 587, secure: false, from: '' }),
    ).toThrow(/EMAIL_FROM/)

    const sent: Array<Record<string, unknown>> = []
    const provider = createSmtpEmailProvider({
      host: 'smtp.example.com',
      port: 587,
      secure: false,
      user: 'user',
      pass: 'pass',
      from: 'School <no-reply@example.com>',
      transport: {
        async sendMail(options) {
          sent.push(options)
        },
      },
    })
    await provider.send({ to: 'ada@example.com', subject: 'Welcome', text: 'Hello Ada' })
    expect(sent).toEqual([
      {
        from: 'School <no-reply@example.com>',
        to: 'ada@example.com',
        subject: 'Welcome',
        text: 'Hello Ada',
      },
    ])
  })

  it('normalizes Nigerian phones for Termii and posts the expected payload', async () => {
    const calls: CapturedCall[] = []
    const provider = createTermiiSmsProvider({
      apiKey: 'termii_key',
      senderId: 'SAM',
      fetchImpl: fakeFetch(calls),
    })
    await provider.send({ to: '08012345678', body: 'School resumes Monday.' })
    expect(calls[0]!.url).toBe('https://api.ng.termii.com/api/sms/send')
    expect(calls[0]!.body).toEqual({
      to: '2348012345678',
      from: 'SAM',
      sms: 'School resumes Monday.',
      type: 'plain',
      channel: 'generic',
      api_key: 'termii_key',
    })

    const failing = createTermiiSmsProvider({
      apiKey: 'termii_key',
      senderId: 'SAM',
      fetchImpl: fakeFetch([], () => new Response('invalid sender', { status: 400 })),
    })
    await expect(failing.send({ to: '+2348012345678', body: 'Hi' })).rejects.toThrow(
      /Termii SMS failed with status 400/,
    )
    await expect(failing.send({ to: 'not-a-phone', body: 'Hi' })).rejects.toThrow(
      /Invalid SMS recipient phone number/,
    )
    expect(() => createTermiiSmsProvider({ apiKey: '', senderId: 'SAM' })).toThrow(
      /TERMII_API_KEY/,
    )
    expect(() => createTermiiSmsProvider({ apiKey: 'key', senderId: '' })).toThrow(
      /TERMII_SENDER_ID/,
    )
  })

  it('sends Meta WhatsApp text or approved template messages', async () => {
    const calls: CapturedCall[] = []
    const textProvider = createMetaWhatsAppProvider({
      token: 'wa_token',
      phoneNumberId: '123456',
      apiVersion: 'v20.0',
      fetchImpl: fakeFetch(calls),
    })
    await textProvider.send({ to: '08012345678', body: 'Hello parent' })
    expect(calls[0]!.url).toBe('https://graph.facebook.com/v20.0/123456/messages')
    expect(calls[0]!.headers.authorization).toBe('Bearer wa_token')
    expect(calls[0]!.body).toEqual({
      messaging_product: 'whatsapp',
      to: '2348012345678',
      type: 'text',
      text: { preview_url: false, body: 'Hello parent' },
    })

    const templateProvider = createMetaWhatsAppProvider({
      token: 'wa_token',
      phoneNumberId: '123456',
      apiVersion: '20.0',
      templateName: 'school_announcement',
      templateLanguage: 'en_US',
      fetchImpl: fakeFetch(calls),
    })
    await templateProvider.send({ to: '+2348012345678', body: 'Ignored for template' })
    expect(calls[1]!.url).toBe('https://graph.facebook.com/v20.0/123456/messages')
    expect(calls[1]!.body).toEqual({
      messaging_product: 'whatsapp',
      to: '2348012345678',
      type: 'template',
      template: { name: 'school_announcement', language: { code: 'en_US' } },
    })

    const failing = createMetaWhatsAppProvider({
      token: 'wa_token',
      phoneNumberId: '123456',
      fetchImpl: fakeFetch([], () => new Response('bad token', { status: 401 })),
    })
    await expect(failing.send({ to: '+2348012345678', body: 'Hi' })).rejects.toThrow(
      /Meta WhatsApp failed with status 401/,
    )
    expect(() => createMetaWhatsAppProvider({ token: '', phoneNumberId: '1' })).toThrow(
      /WHATSAPP_TOKEN/,
    )
    expect(() => createMetaWhatsAppProvider({ token: 't', phoneNumberId: '' })).toThrow(
      /WHATSAPP_PHONE_NUMBER_ID/,
    )
  })

  it('selects real providers from env and reports missing configuration clearly', () => {
    env.EMAIL_PROVIDER = 'resend'
    env.RESEND_API_KEY = ''
    env.EMAIL_FROM = ''
    expect(() => getEmailProvider()).toThrow(/RESEND_API_KEY/)

    env.EMAIL_PROVIDER = 'smtp'
    env.SMTP_HOST = ''
    expect(() => getEmailProvider()).toThrow(/SMTP_HOST/)

    env.SMS_PROVIDER = 'termii'
    env.TERMII_API_KEY = ''
    expect(() => getSmsProvider()).toThrow(/TERMII_API_KEY/)

    env.WHATSAPP_PROVIDER = 'meta'
    env.WHATSAPP_TOKEN = ''
    expect(() => getWhatsAppProvider()).toThrow(/WHATSAPP_TOKEN/)

    env.EMAIL_PROVIDER = 'resend'
    env.RESEND_API_KEY = 're_key'
    env.EMAIL_FROM = 'no-reply@example.com'
    expect(getEmailProvider().name).toBe('resend')
    env.SMS_PROVIDER = 'termii'
    env.TERMII_API_KEY = 'key'
    env.TERMII_SENDER_ID = 'SAM'
    expect(getSmsProvider().name).toBe('termii')
    env.WHATSAPP_PROVIDER = 'meta'
    env.WHATSAPP_TOKEN = 'token'
    env.WHATSAPP_PHONE_NUMBER_ID = '123'
    expect(getWhatsAppProvider().name).toBe('meta')
  })

  it('builds notification templates with expected subjects, bodies and payloads', () => {
    const invite = buildInviteTemplate({
      schoolName: 'Greenfield',
      link: 'https://app/accept-invite?token=abc',
      expiresAt: '2026-01-01T00:00:00.000Z',
    })
    expect(invite.subject).toContain('Greenfield')
    expect(invite.text).toContain('https://app/accept-invite?token=abc')

    const reset = buildPasswordResetTemplate({
      schoolName: 'Greenfield',
      name: 'Ada',
      resetUrl: 'https://app/reset-password?token=x',
      expiresInMinutes: 30,
      provider: 'EMAIL',
      schoolSlug: 'greenfield',
      expiresAt: '2026-01-01T00:00:00.000Z',
    })
    expect(reset.subject).toContain('Reset your')
    expect(reset.payload).toMatchObject({ schoolSlug: 'greenfield' })

    const smsAnnouncement = buildAnnouncementTemplate({
      schoolName: 'Greenfield',
      title: 'Trip',
      body: 'Bring slips.',
      provider: 'SMS',
      portalUrl: 'https://app/student/announcements',
      payload: { title: 'Trip', body: 'Bring slips.' },
    })
    expect(smsAnnouncement.subject).toBeNull()
    expect(smsAnnouncement.text).toContain('Trip')
    expect(smsAnnouncement.text).toContain('Bring slips.')

    const mgt = buildMgtCopyTemplate({
      schoolName: 'Greenfield',
      title: 'Trip',
      body: 'Bring slips.',
      scope: 'CLASS',
      classLabel: 'JSS 1 A',
      authorName: 'Teacher',
      portalUrl: 'https://app/admin/announcements',
      payload: { title: 'Trip' },
    })
    expect(mgt.subject).toContain('[MGT copy]')
    expect(mgt.subject).toContain('Trip')
    expect(mgt.text).toContain('Scope: CLASS (JSS 1 A)')

    const receipt = buildFeeReceiptTemplate({
      schoolName: 'Greenfield',
      studentName: 'Ada',
      amountText: 'NGN 20,000',
      termName: 'First Term',
      sessionName: '2025/2026',
      receiptNo: 'RCPT-1',
      method: 'CASH',
      paidAtText: '2025-09-01',
      invoiceTotalText: 'NGN 50,000',
      balanceText: 'NGN 30,000',
      provider: 'EMAIL',
      portalUrl: 'https://app/student/fees',
      payload: { receiptNo: 'RCPT-1' },
    })
    expect(receipt.subject).toContain('RCPT-1')
    expect(receipt.text).toContain('Receipt number: RCPT-1')

    const reminder = buildBillingReminderTemplate({
      schoolName: 'Greenfield',
      planName: 'Starter',
      isTrial: false,
      daysLabel: 'in 7 days',
      renewalDate: '2026-01-08',
      amountText: 'NGN 50,000',
      cycle: 'TERM',
      billingUrl: 'https://app/admin/billing',
      schoolId: 'school_1',
      bucket: 7,
      periodEnd: '2026-01-08T00:00:00.000Z',
    })
    expect(reminder.subject).toContain('Starter')
    expect(reminder.text).toContain('https://app/admin/billing')
    expect(reminder.payload).toEqual({
      schoolId: 'school_1',
      bucket: 7,
      periodEnd: '2026-01-08T00:00:00.000Z',
    })

    expect(notificationTypeForKind('MGT_COPY')).toBe('MGT_COPY')
    expect(notificationTypeForKind('UNKNOWN_KIND')).toBeNull()
    expect(channelPreferenceKey('SMS')).toBe('announcementsSms')
  })

  it('supports local storage urlFor and validates S3 configuration without network calls', async () => {
    const local = createStorageAdapter('local')
    const stored = await local.save({
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]),
      extension: '.png',
      mimeType: 'image/png',
      folder: 'test folder/../site',
    })
    expect(stored.key.startsWith('testfolder/site/')).toBe(true)
    expect(await local.urlFor(stored.key, 'http://school.localhost')).toBe(
      `http://school.localhost/uploads/${stored.key}`,
    )
    expect(await local.urlFor('a/b.png')).toBe('/uploads/a/b.png')
    await local.remove(stored.key)

    expect(() => createStorageAdapter('s3')).toThrow(/S3_REGION/)
    expect(() =>
      createStorageAdapter('s3', {
        region: 'us-east-1',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
        bucket: '',
      }),
    ).toThrow(/S3_BUCKET/)
    expect(() => createStorageAdapter('unknown')).toThrow(/Unsupported storage driver/)

    const s3 = createStorageAdapter('s3', {
      region: 'us-east-1',
      accessKeyId: 'key',
      secretAccessKey: 'secret',
      bucket: 'sam-bucket',
      publicBaseUrl: 'https://cdn.example.com/',
    })
    expect(await s3.urlFor('site/logo.png', 'http://school.localhost')).toBe(
      'https://cdn.example.com/site/logo.png',
    )
  })
})
