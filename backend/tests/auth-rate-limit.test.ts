import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'
import app from '../src/app.js'
import { env } from '../src/config/env.js'
import { hashPassword } from '../src/lib/password.js'
import { testPrisma } from './db.js'
import { resetRateLimits } from '../src/middleware/rateLimit.js'

const originalRateLimitEnabled = env.RATE_LIMIT_ENABLED

afterEach(() => {
  env.RATE_LIMIT_ENABLED = originalRateLimitEnabled
  resetRateLimits()
})

describe('auth rate limiting under shared school IPs', () => {
  it('lets 25 distinct accounts log in and refresh from one IP without locking the school out', async () => {
    env.RATE_LIMIT_ENABLED = 'true'
    resetRateLimits()

    const passwordHash = await hashPassword('SharedPass123!')
    const refreshTokens: string[] = []
    for (let i = 0; i < 25; i++) {
      const email = `lab.user${i}@example.com`
      await testPrisma.user.create({ data: { email, name: `Lab User ${i}`, passwordHash } })
      const res = await request(app).post('/api/auth/login').send({ email, password: 'SharedPass123!' })
      expect(res.status).toBe(200)
      refreshTokens.push(res.body.refreshToken as string)
    }

    for (const refreshToken of refreshTokens) {
      const res = await request(app).post('/api/auth/refresh').send({ refreshToken })
      expect(res.status).toBe(200)
    }
  }, 20000)

  it('still blocks brute-force attempts on a single account without blocking neighbors on same IP', async () => {
    env.RATE_LIMIT_ENABLED = 'true'
    resetRateLimits()

    const passwordHash = await hashPassword('CorrectPass123!')
    await testPrisma.user.create({ data: { email: 'victim@example.com', name: 'Victim', passwordHash } })
    await testPrisma.user.create({ data: { email: 'neighbor@example.com', name: 'Neighbor', passwordHash } })

    for (let i = 0; i < 20; i++) {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'victim@example.com', password: 'WrongPassword!' })
      expect(res.status).toBe(401)
    }

    const blocked = await request(app)
      .post('/api/auth/login')
      .send({ email: 'victim@example.com', password: 'WrongPassword!' })
    expect(blocked.status).toBe(429)

    const neighbor = await request(app)
      .post('/api/auth/login')
      .send({ email: 'neighbor@example.com', password: 'CorrectPass123!' })
    expect(neighbor.status).toBe(200)
  })
})
