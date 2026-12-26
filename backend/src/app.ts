import express, { type Express } from 'express'
import cors from 'cors'
import helmet from 'helmet'
import morgan from 'morgan'
import { env } from './config/env.js'
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js'
import { apiRouter } from './routes/index.js'

const app: Express = express()

function isAllowedOrigin(origin: string): boolean {
  if (env.corsOrigins.includes(origin)) return true
  try {
    const url = new URL(origin)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
    const host = url.hostname
    if (host.endsWith(`.${env.APP_BASE_DOMAIN}`)) return true
    if (env.APP_BASE_DOMAIN === 'localhost' && host.endsWith('.localhost')) return true
    return false
  } catch {
    return false
  }
}

app.use(helmet())
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || isAllowedOrigin(origin)) {
        callback(null, true)
      } else {
        callback(null, false)
      }
    },
  }),
)
app.use(express.json({ limit: '1mb' }))
if (env.NODE_ENV !== 'test') {
  app.use(morgan('dev'))
}

app.use('/api', apiRouter)

app.use(notFoundHandler)
app.use(errorHandler)

export default app
