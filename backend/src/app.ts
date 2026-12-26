import express, { type Express } from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { env } from './config/env.js'
import { prisma } from './lib/prisma.js'
import { uploadsRootDir } from './lib/storage.js'
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js'
import { requestContext } from './middleware/requestContext.js'
import { apiRouter } from './routes/index.js'

const app: Express = express()
if (env.NODE_ENV === 'production') {
  app.set('trust proxy', 1)
}

function isStaticallyAllowedOrigin(origin: string): boolean {
  if (env.corsOrigins.includes(origin)) return true
  try {
    const url = new URL(origin)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
    const appOrigin = new URL(env.APP_URL).origin
    if (url.origin === appOrigin) return true
    const host = url.hostname
    if (host.endsWith(`.${env.APP_BASE_DOMAIN}`)) return true
    if (env.APP_BASE_DOMAIN === 'localhost' && host.endsWith('.localhost')) return true
    return false
  } catch {
    return false
  }
}

async function isAllowedOrigin(origin: string): Promise<boolean> {
  if (isStaticallyAllowedOrigin(origin)) return true
  try {
    const url = new URL(origin)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
    const host = url.hostname.toLowerCase()
    const domain = await prisma.domain.findUnique({
      where: { hostname: host },
      include: { school: { select: { status: true } } },
    })
    return Boolean(
      domain && domain.status === 'VERIFIED' && domain.school.status === 'ACTIVE',
    )
  } catch {
    return false
  }
}

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
)
app.use(requestContext)
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true)
        return
      }
      isAllowedOrigin(origin)
        .then((allowed) => callback(null, allowed))
        .catch(() => callback(null, false))
    },
  }),
)
app.use(
  express.json({
    limit: '1mb',
    verify: (req, _res, buf) => {
      ;(req as express.Request).rawBody = Buffer.from(buf)
    },
  }),
)

app.use('/uploads', express.static(uploadsRootDir()))
app.use('/api', apiRouter)

app.use(notFoundHandler)
app.use(errorHandler)

export default app
