import { Router } from 'express'
import { requireAuthAllowIncomplete } from '../../middleware/auth.js'
import { authIpRateLimiter, authRateLimiter } from '../../middleware/rateLimit.js'
import { validateBody } from '../../middleware/validate.js'
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  resetPasswordSchema,
  signupSchema,
  studentLoginSchema,
} from './auth.schemas.js'
import * as authService from './auth.service.js'

export const authRouter = Router()

authRouter.post(
  '/signup',
  authIpRateLimiter,
  authRateLimiter,
  validateBody(signupSchema),
  async (req, res) => {
    const result = await authService.signup(req.body)
    res.status(201).json(result)
  },
)

authRouter.post(
  '/login',
  authIpRateLimiter,
  authRateLimiter,
  validateBody(loginSchema),
  async (req, res) => {
    const result = await authService.login(req.body)
    res.status(200).json(result)
  },
)

authRouter.post(
  '/student-login',
  authIpRateLimiter,
  authRateLimiter,
  validateBody(studentLoginSchema),
  async (req, res) => {
    const result = await authService.studentLogin(req.body)
    res.status(200).json(result)
  },
)

authRouter.post(
  '/refresh',
  authIpRateLimiter,
  validateBody(refreshSchema),
  async (req, res) => {
    const result = await authService.refresh(req.body.refreshToken)
    res.status(200).json(result)
  },
)

authRouter.post('/logout', requireAuthAllowIncomplete, validateBody(refreshSchema), async (req, res) => {
  await authService.logout(req.authUser!.id, req.body.refreshToken)
  res.status(204).send()
})

authRouter.get('/me', requireAuthAllowIncomplete, async (req, res) => {
  const result = await authService.me(req.authUser!.id)
  res.status(200).json(result)
})

authRouter.post(
  '/change-password',
  requireAuthAllowIncomplete,
  validateBody(changePasswordSchema),
  async (req, res) => {
    const result = await authService.changePassword(req.authUser!.id, req.body)
    res.status(200).json(result)
  },
)

authRouter.post(
  '/forgot-password',
  authIpRateLimiter,
  authRateLimiter,
  validateBody(forgotPasswordSchema),
  async (req, res) => {
    const result = await authService.forgotPassword(req.body)
    res.status(200).json(result)
  },
)

authRouter.post(
  '/reset-password',
  authIpRateLimiter,
  authRateLimiter,
  validateBody(resetPasswordSchema),
  async (req, res) => {
    const result = await authService.resetPassword(req.body.token, req.body.password)
    res.status(200).json(result)
  },
)
