import express, { type Express } from 'express'
import cors from 'cors'
import helmet from 'helmet'
import morgan from 'morgan'
import { env } from './config/env.js'
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js'
import { apiRouter } from './routes/index.js'

const app: Express = express()

app.use(helmet())
app.use(cors({ origin: env.corsOrigins }))
app.use(express.json({ limit: '1mb' }))
if (env.NODE_ENV !== 'test') {
  app.use(morgan('dev'))
}

app.use('/api', apiRouter)

app.use(notFoundHandler)
app.use(errorHandler)

export default app
