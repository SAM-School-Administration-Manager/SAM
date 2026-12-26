import 'dotenv/config'
import app from './app.js'
import { env } from './config/env.js'
import { startOutboxWorker } from './workers/outbox.js'
import { startBillingReminderWorker } from './workers/billingReminders.js'

app.listen(env.PORT, () => {
  console.log(`SAM backend listening on http://localhost:${env.PORT}`)
  startOutboxWorker()
  startBillingReminderWorker()
})
