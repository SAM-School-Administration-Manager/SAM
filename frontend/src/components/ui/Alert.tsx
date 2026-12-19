import type { ReactNode } from 'react'
import { IconAlert, IconCheck } from '../icons'

export function Alert({
  tone = 'error',
  children,
}: {
  tone?: 'error' | 'success' | 'info'
  children: ReactNode
}) {
  const styles = {
    error: 'border-error/30 bg-error/5 text-error',
    success: 'border-success/30 bg-success/5 text-success',
    info: 'border-outline-variant bg-surface-container-low text-on-surface-variant',
  }[tone]

  const Icon = tone === 'success' ? IconCheck : IconAlert

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-sm rounded-xl border px-md py-sm font-body text-body-sm ${styles}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  )
}
