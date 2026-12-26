import { Router } from 'express'
import { logger } from '../lib/logger.js'
import { prisma } from '../lib/prisma.js'

const healthRouter = Router()

healthRouter.get('/', (_req, res) => {
  res.status(200).json({ status: 'ok', uptime: process.uptime() })
})

healthRouter.get('/ready', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    res.status(200).json({ status: 'ready', database: 'ok' })
  } catch (error) {
    logger.warn('health.ready_failed', {
      error: error instanceof Error ? error.message : 'unknown error',
    })
    res.status(503).json({ status: 'unavailable' })
  }
})

export default healthRouter
