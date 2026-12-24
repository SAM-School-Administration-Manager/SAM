import { Router } from 'express'
import { requireAuth } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import {
  acceptInviteSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  resetPasswordSchema,
  signupSchema,
} from './auth.schemas.js'
import * as authService from './auth.service.js'

export const authRouter = Router()

authRouter.post('/signup', validateBody(signupSchema), async (req, res) => {
  const result = await authService.signup(req.body)
  res.status(201).json(result)
})

authRouter.post('/login', validateBody(loginSchema), async (req, res) => {
  const result = await authService.login(req.body)
  res.status(200).json(result)
})

authRouter.post('/refresh', validateBody(refreshSchema), async (req, res) => {
  const result = await authService.refresh(req.body.refreshToken)
  res.status(200).json(result)
})

authRouter.post('/logout', requireAuth, validateBody(refreshSchema), async (req, res) => {
  await authService.logout(req.authUser!.id, req.body.refreshToken)
  res.status(204).send()
})

authRouter.get('/me', requireAuth, async (req, res) => {
  const result = await authService.me(req.authUser!.id)
  res.status(200).json(result)
})

authRouter.post('/change-password', requireAuth, validateBody(changePasswordSchema), async (req, res) => {
  const result = await authService.changePassword(req.authUser!.id, req.body)
  res.status(200).json(result)
})

authRouter.post('/forgot-password', validateBody(forgotPasswordSchema), async (req, res) => {
  const result = await authService.forgotPassword(req.body.email)
  res.status(200).json(result)
})

authRouter.post('/reset-password', validateBody(resetPasswordSchema), async (req, res) => {
  const result = await authService.resetPassword(req.body.token, req.body.password)
  res.status(200).json(result)
})

authRouter.get('/invites/:token', async (req, res) => {
  const result = await authService.getInvite(req.params.token)
  res.status(200).json(result)
})

authRouter.post('/accept-invite', validateBody(acceptInviteSchema), async (req, res) => {
  const result = await authService.acceptInvite(req.body)
  res.status(201).json(result)
})
