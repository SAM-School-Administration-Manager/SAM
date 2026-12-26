import type { ErrorRequestHandler, RequestHandler } from 'express'
import { Prisma } from '@prisma/client'
import { MulterError } from 'multer'
import { ZodError } from 'zod'
import { AppError } from '../lib/errors.js'
import { logger } from '../lib/logger.js'

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } })
}

function sendError(
  res: Parameters<ErrorRequestHandler>[2],
  status: number,
  code: string,
  message: string,
  details?: unknown,
) {
  res.status(status).json({
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
    },
  })
}

export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) {
    next(err)
    return
  }

  if (err instanceof AppError) {
    sendError(res, err.status, err.code, err.message, err.details)
    return
  }

  if (err instanceof ZodError) {
    sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'Validation failed',
      err.issues.map((issue) => ({
        path: issue.path.map(String).join('.'),
        message: issue.message,
      })),
    )
    return
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      sendError(res, 409, 'CONFLICT', 'A record with those details already exists')
      return
    }
    if (err.code === 'P2025') {
      sendError(res, 404, 'NOT_FOUND', 'Record not found')
      return
    }
  }

  if (err instanceof MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      sendError(res, 413, 'FILE_TOO_LARGE', 'File must be 5 MB or smaller')
      return
    }
    sendError(res, 400, 'INVALID_UPLOAD', err.message)
    return
  }

  if (err && typeof err === 'object' && 'type' in err) {
    const type = (err as { type?: string }).type
    if (type === 'entity.parse.failed') {
      sendError(res, 400, 'INVALID_JSON', 'Request body must be valid JSON')
      return
    }
    if (type === 'entity.too.large') {
      sendError(res, 413, 'PAYLOAD_TOO_LARGE', 'Request body is too large')
      return
    }
  }

  logger.error('request.unhandled_error', {
    requestId: req.requestId ?? null,
    method: req.method,
    path: (req.originalUrl || req.url || '').split('?')[0],
    errorName: err instanceof Error ? err.name : typeof err,
    errorMessage: err instanceof Error ? err.message : undefined,
    stack: err instanceof Error ? err.stack?.split('\n').slice(0, 4).join('\n') : undefined,
  })
  sendError(res, 500, 'INTERNAL_ERROR', 'Something went wrong on our side')
}
