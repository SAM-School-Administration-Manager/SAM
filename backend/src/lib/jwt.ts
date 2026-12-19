import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import { AppError } from './errors.js'

export function signAccessToken(userId: string): string {
  return jwt.sign({ sub: userId, type: 'access', jti: crypto.randomUUID() }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
  })
}

export function verifyAccessToken(token: string): { userId: string } {
  let payload: string | jwt.JwtPayload
  try {
    payload = jwt.verify(token, env.JWT_ACCESS_SECRET)
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      throw new AppError(401, 'TOKEN_EXPIRED', 'Access token has expired')
    }
    throw new AppError(401, 'INVALID_TOKEN', 'Invalid access token')
  }

  if (
    typeof payload === 'string' ||
    payload.type !== 'access' ||
    typeof payload.sub !== 'string' ||
    payload.sub.length === 0
  ) {
    throw new AppError(401, 'INVALID_TOKEN', 'Invalid access token')
  }

  return { userId: payload.sub }
}
