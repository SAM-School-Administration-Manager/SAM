import { Router } from 'express'
import healthRouter from './health.routes.js'
import { academicRouter } from '../modules/academic/academic.routes.js'
import { authRouter } from '../modules/auth/auth.routes.js'
import { channelsRouter } from '../modules/channels/channels.routes.js'
import { schoolsRouter } from '../modules/schools/schools.routes.js'
import { invitesRouter } from '../modules/staff/invites.routes.js'
import { staffRouter } from '../modules/staff/staff.routes.js'
import { studentsRouter } from '../modules/students/students.routes.js'

const apiRouter = Router()

apiRouter.use('/health', healthRouter)
apiRouter.use('/auth', authRouter)
apiRouter.use('/channels', channelsRouter)
apiRouter.use('/invites', invitesRouter)
apiRouter.use('/schools/:schoolId/academic', academicRouter)
apiRouter.use('/schools/:schoolId/students', studentsRouter)
apiRouter.use('/schools/:schoolId/staff', staffRouter)
apiRouter.use('/schools', schoolsRouter)

export { apiRouter }
