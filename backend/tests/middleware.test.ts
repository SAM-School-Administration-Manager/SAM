import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { requireOnboardingComplete } from '../src/middleware/auth.js'
import { errorHandler } from '../src/middleware/errorHandler.js'

function makeApp(mustChangePassword: boolean) {
  const app = express()
  app.get(
    '/gated',
    (req, _res, next) => {
      req.authUser = {
        id: 'user_1',
        email: 'student@example.com',
        phone: null,
        name: 'Student',
        platformRole: null,
        mustChangePassword,
      }
      next()
    },
    requireOnboardingComplete,
    (_req, res) => {
      res.json({ ok: true })
    },
  )
  app.use(errorHandler)
  return app
}

describe('requireOnboardingComplete middleware', () => {
  it('blocks users who still need to change their password', async () => {
    const res = await request(makeApp(true)).get('/gated')
    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('ONBOARDING_REQUIRED')
  })

  it('allows users whose onboarding is complete', async () => {
    const res = await request(makeApp(false)).get('/gated')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ ok: true })
  })
})
