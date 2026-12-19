import crypto from 'node:crypto'
import type { Prisma } from '@prisma/client'
import { env } from '../config/env.js'
import { signAccessToken } from './jwt.js'

type Db = Prisma.TransactionClient

const REFRESH_TOKEN_TTL_MS = env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000

export function generateRefreshTokenValue(): string {
  return crypto.randomBytes(48).toString('base64url')
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex')
}

export function refreshTokenExpiry(): Date {
  return new Date(Date.now() + REFRESH_TOKEN_TTL_MS)
}

export async function storeRefreshToken(
  db: Db,
  userId: string,
): Promise<{ accessToken: string; refreshToken: string }> {
  const refreshToken = generateRefreshTokenValue()
  await db.refreshToken.create({
    data: {
      userId,
      tokenHash: hashToken(refreshToken),
      expiresAt: refreshTokenExpiry(),
    },
  })
  return { accessToken: signAccessToken(userId), refreshToken }
}
