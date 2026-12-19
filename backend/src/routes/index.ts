import { Router } from 'express'
import healthRouter from './health.routes.js'
import { authRouter } from '../modules/auth/auth.routes.js'
import { schoolsRouter } from '../modules/schools/schools.routes.js'

const apiRouter = Router()

apiRouter.use('/health', healthRouter)
apiRouter.use('/auth', authRouter)
apiRouter.use('/schools', schoolsRouter)

export { apiRouter }
