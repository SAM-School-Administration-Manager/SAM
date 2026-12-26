import { ApiError } from '../../../lib/api'
import type { SubscriptionStatus } from '../../../lib/types'

export function apiErrorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback
}

export const SUBSCRIPTION_STATUS_LABELS: Record<SubscriptionStatus, string> = {
  TRIAL: 'Trial',
  ACTIVE: 'Active',
  PAST_DUE: 'Past due',
  GRACE: 'Grace period',
  CANCELED: 'Canceled',
}

export const SUBSCRIPTION_STATUS_TONES: Record<SubscriptionStatus, string> = {
  TRIAL: 'bg-secondary/20 text-on-surface',
  ACTIVE: 'bg-success/10 text-success',
  PAST_DUE: 'bg-error/10 text-error',
  GRACE: 'bg-error/10 text-error',
  CANCELED: 'bg-surface-container-high text-on-surface-variant',
}

export const INVOICE_STATUS_TONES: Record<string, string> = {
  OPEN: 'bg-accent/15 text-on-surface',
  PAID: 'bg-success/10 text-success',
  VOID: 'bg-surface-container-high text-on-surface-variant',
  UNCOLLECTIBLE: 'bg-error/10 text-error',
}

export function cycleLabel(cycle: 'TERM' | 'ANNUAL'): string {
  return cycle === 'ANNUAL' ? 'Annual' : 'Per term'
}
