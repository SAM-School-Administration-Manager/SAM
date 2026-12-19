import type { NextFunction, Request, RequestHandler, Response } from 'express'
import type { ZodType } from 'zod'
import { AppError } from '../lib/errors.js'

function toDetails(issues: Array<{ path: PropertyKey[]; message: string }>) {
  return issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }))
}

export function validateBody<T>(schema: ZodType<T>): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body)
    if (!result.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', toDetails(result.error.issues))
    }
    req.body = result.data
    next()
  }
}

export function validateQuery<T>(schema: ZodType<T>): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.query)
    if (!result.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', toDetails(result.error.issues))
    }
    req.validatedQuery = result.data
    next()
  }
}
