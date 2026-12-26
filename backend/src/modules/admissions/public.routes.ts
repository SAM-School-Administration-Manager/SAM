import { Router, type RequestHandler } from 'express'
import { AppError } from '../../lib/errors.js'
import { admissionsRateLimiter, publicRateLimiter } from '../../middleware/rateLimit.js'
import { publicAdmissionSchema } from './admissions.schemas.js'
import * as admissionsService from './admissions.service.js'

export const publicAdmissionsRouter = Router()

const validatePublicAdmission: RequestHandler = async (req, _res, next) => {
  const raw = (req.body ?? {}) as Record<string, unknown>
  const parsed = publicAdmissionSchema.safeParse(raw)
  const details = parsed.success
    ? []
    : parsed.error.issues.map((issue) => ({
        path: issue.path.map(String).join('.'),
        message: issue.message,
      }))

  try {
    const school = await admissionsService.resolvePublicAdmissionSchool(
      {
        host: typeof raw.host === 'string' ? raw.host : undefined,
        schoolSlug: typeof raw.schoolSlug === 'string' ? raw.schoolSlug : undefined,
      },
      req.headers.host,
    )
    const validation = await admissionsService.validatePublicAdmissionInput(raw, school.id)
    details.push(...validation.issues)
  } catch (error) {
    if (details.length === 0 || !(error instanceof AppError) || error.status !== 404) {
      throw error
    }
  }

  if (details.length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', details)
  }
  req.body = parsed.data
  next()
}

publicAdmissionsRouter.post(
  '/admissions',
  admissionsRateLimiter,
  validatePublicAdmission,
  async (req, res) => {
    const result = await admissionsService.submitPublicAdmission(req.body, req.headers.host)
    res.status(201).json(result)
  },
)

publicAdmissionsRouter.get(
  '/sites/:schoolSlug/admissions/config',
  publicRateLimiter,
  async (req, res) => {
  const result = await admissionsService.getPublicAdmissionsConfig(
    String(req.params.schoolSlug),
  )
  res.status(200).json(result)
})
