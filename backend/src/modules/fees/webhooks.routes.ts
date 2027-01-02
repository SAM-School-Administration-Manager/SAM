import { Router } from 'express'
import { handlePaystackWebhook } from '../billing/billing.webhook.js'

export const webhooksRouter = Router()

webhooksRouter.post('/paystack', async (req, res) => {
  const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}))
  const header = req.headers['x-paystack-signature']
  const signature = Array.isArray(header) ? header[0] : header
  const result = await handlePaystackWebhook(rawBody, signature)
  res.status(200).json(result)
})
