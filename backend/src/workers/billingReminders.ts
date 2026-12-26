import { env } from '../config/env.js'
import { scheduleRenewalReminders } from '../modules/billing/billing.service.js'

const REMINDER_INTERVAL_MS = 60 * 60 * 1000

let timer: NodeJS.Timeout | null = null
let ticking = false

export function startBillingReminderWorker(): void {
  if (env.NODE_ENV === 'test' || timer) return
  timer = setInterval(async () => {
    if (ticking) return
    ticking = true
    try {
      await scheduleRenewalReminders()
    } catch (error) {
      console.error('[billing-reminders] run failed', error)
    } finally {
      ticking = false
    }
  }, REMINDER_INTERVAL_MS)
  timer.unref?.()
}

export function stopBillingReminderWorker(): void {
  if (!timer) return
  clearInterval(timer)
  timer = null
}
