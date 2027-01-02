import { Router } from 'express'
import healthRouter from './health.routes.js'
import { academicRouter } from '../modules/academic/academic.routes.js'
import { admissionsRouter } from '../modules/admissions/admissions.routes.js'
import { publicAdmissionsRouter } from '../modules/admissions/public.routes.js'
import { announcementsRouter } from '../modules/announcements/announcements.routes.js'
import { authRouter } from '../modules/auth/auth.routes.js'
import { billingRouter } from '../modules/billing/billing.routes.js'
import { publicBillingRouter } from '../modules/billing/billing.public.routes.js'
import { platformRouter } from '../modules/billing/platform.routes.js'
import { channelsRouter } from '../modules/channels/channels.routes.js'
import { feesRouter } from '../modules/fees/fees.routes.js'
import { publicFeesRouter } from '../modules/fees/fees.public.routes.js'
import { paymentsRouter } from '../modules/fees/payments.routes.js'
import { webhooksRouter } from '../modules/fees/webhooks.routes.js'
import { notificationPreferencesRouter } from '../modules/notifications/preferences.routes.js'
import { notificationSettingsRouter } from '../modules/notifications/notification-settings.routes.js'
import { notificationsRouter } from '../modules/notifications/notifications.routes.js'
import { platformAdminRouter } from '../modules/platform/platform.routes.js'
import { resultsRouter } from '../modules/results/results.routes.js'
import { schoolsRouter } from '../modules/schools/schools.routes.js'
import { domainsRouter } from '../modules/site/domains.routes.js'
import { publicRouter } from '../modules/site/public.routes.js'
import { siteRouter } from '../modules/site/site.routes.js'
import { invitesRouter } from '../modules/staff/invites.routes.js'
import { staffRouter } from '../modules/staff/staff.routes.js'
import { studentsRouter } from '../modules/students/students.routes.js'
import { timetableRouter } from '../modules/timetable/timetable.routes.js'
import { uploadsRouter } from '../modules/uploads/uploads.routes.js'

const apiRouter = Router()

apiRouter.use('/health', healthRouter)
apiRouter.use('/auth', authRouter)
apiRouter.use('/channels', channelsRouter)
apiRouter.use('/invites', invitesRouter)
apiRouter.use('/payments', paymentsRouter)
apiRouter.use('/webhooks', webhooksRouter)
apiRouter.use(
  '/public',
  publicRouter,
  publicAdmissionsRouter,
  publicBillingRouter,
  publicFeesRouter,
)
apiRouter.use('/uploads', uploadsRouter)
apiRouter.use('/notifications/preferences', notificationPreferencesRouter)
apiRouter.use('/platform', platformAdminRouter)
apiRouter.use('/platform', platformRouter)
apiRouter.use('/schools/:schoolId/academic', academicRouter)
apiRouter.use('/schools/:schoolId/billing', billingRouter)
apiRouter.use('/schools/:schoolId/admissions', admissionsRouter)
apiRouter.use('/schools/:schoolId/announcements', announcementsRouter)
apiRouter.use('/schools/:schoolId/fees', feesRouter)
apiRouter.use('/schools/:schoolId/notifications', notificationsRouter)
apiRouter.use('/schools/:schoolId/notification-settings', notificationSettingsRouter)
apiRouter.use('/schools/:schoolId/results', resultsRouter)
apiRouter.use('/schools/:schoolId/students', studentsRouter)
apiRouter.use('/schools/:schoolId/staff', staffRouter)
apiRouter.use('/schools/:schoolId/site', siteRouter)
apiRouter.use('/schools/:schoolId/domains', domainsRouter)
apiRouter.use('/schools/:schoolId/timetable', timetableRouter)
apiRouter.use('/schools', schoolsRouter)

export { apiRouter }
