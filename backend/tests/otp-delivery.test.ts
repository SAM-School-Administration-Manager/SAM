import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'
import app from '../src/app.js'
import { env } from '../src/config/env.js'
import {
  clearCapturedProviderMessages,
  getCapturedProviderMessages,
} from '../src/lib/providers/index.js'

const originalNodeEnv = env.NODE_ENV
const originalRateLimit = env.RATE_LIMIT_ENABLED

afterEach(() => {
  env.NODE_ENV = originalNodeEnv
  env.RATE_LIMIT_ENABLED = originalRateLimit
})

async function signupToken() {
  const res = await request(app)
    .post('/api/auth/signup')
    .send({
      name: 'OTP Tester',
      email: `otp-tester-${Date.now()}@example.com`,
      password: 'password123',
      schoolName: 'OTP Delivery School',
    })
  expect(res.status).toBe(201)
  return res.body.accessToken as string
}

describe('channel OTP delivery', () => {
  it('delivers email and SMS OTPs through configured providers and records capture', async () => {
    const token = await signupToken()

    clearCapturedProviderMessages()
    const emailAdd = await request(app)
      .post('/api/channels')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'EMAIL', value: 'parent.otp@example.com' })
    expect(emailAdd.status).toBe(201)
    expect(emailAdd.body.otpSent).toBe(true)
    expect(emailAdd.body.devOtp).toMatch(/^\d{6}$/)

    const capturedAfterEmail = getCapturedProviderMessages()
    const emailMsg = capturedAfterEmail.find((m) => m.recipient === 'parent.otp@example.com')
    expect(emailMsg).toBeDefined()
    expect(emailMsg?.provider).toBe('EMAIL')
    expect(emailMsg?.body).toContain(emailAdd.body.devOtp)

    const smsAdd = await request(app)
      .post('/api/channels')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'SMS', value: '08031234567' })
    expect(smsAdd.status).toBe(201)
    const smsRecipient = smsAdd.body.channel.value as string
    const capturedAfterSms = getCapturedProviderMessages()
    const smsMsg = capturedAfterSms.find(
      (m) => m.provider === 'SMS' && m.recipient === smsRecipient,
    )
    expect(smsMsg).toBeDefined()
    expect(smsMsg?.body).toContain(smsAdd.body.devOtp)

    const verify = await request(app)
      .post(`/api/channels/${emailAdd.body.channel.id}/verify`)
      .set('Authorization', `Bearer ${token}`)
      .send({ otp: emailAdd.body.devOtp })
    expect(verify.status).toBe(200)
  })

  it('delivers OTP in production without exposing devOtp in the response', async () => {
    const token = await signupToken()
    const emailAdd = await request(app)
      .post('/api/channels')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'EMAIL', value: 'prod.otp@example.com' })
    expect(emailAdd.status).toBe(201)
    const channelId = emailAdd.body.channel.id as string

    env.NODE_ENV = 'production'
    env.RATE_LIMIT_ENABLED = 'false'
    clearCapturedProviderMessages()

    const sent = await request(app)
      .post(`/api/channels/${channelId}/send-otp`)
      .set('Authorization', `Bearer ${token}`)
    expect(sent.status).toBe(200)
    expect(sent.body.otpSent).toBe(true)
    expect(sent.body.devOtp).toBeUndefined()

    const captured = getCapturedProviderMessages()
    const otpMsg = captured.find(
      (m) => m.recipient === 'prod.otp@example.com' && m.kind === 'CHANNEL_OTP',
    )
    expect(otpMsg).toBeDefined()
    const code = /\b(\d{6})\b/.exec(otpMsg!.body)?.[1]
    expect(code).toBeDefined()

    const verify = await request(app)
      .post(`/api/channels/${channelId}/verify`)
      .set('Authorization', `Bearer ${token}`)
      .send({ otp: code })
    expect(verify.status).toBe(200)
  })
})
