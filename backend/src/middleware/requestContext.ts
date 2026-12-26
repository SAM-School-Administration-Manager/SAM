import crypto from 'node:crypto'
import type { RequestHandler } from 'express'
import { env } from '../config/env.js'
import { logger } from '../lib/logger.js'

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/

export const requestContext: RequestHandler = (req, res, next) => {
  const incoming = req.headers['x-request-id']
  const requestId =
    typeof incoming === 'string' && REQUEST_ID_PATTERN.test(incoming.trim())
      ? incoming.trim()
      : crypto.randomUUID()
  req.requestId = requestId
  res.setHeader('x-request-id', requestId)

  if (env.NODE_ENV !== 'test') {
    const startedAt = process.hrtime.bigint()
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000
      logger.info('http.request', {
        requestId,
        method: req.method,
        path: (req.originalUrl || req.url || '').split('?')[0],
        status: res.statusCode,
        durationMs: Math.round(durationMs * 100) / 100,
        userId: req.authUser?.id ?? null,
      })
    })
  }

  next()
}
