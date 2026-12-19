import { SamLoaderMark } from './SamLoaderMark'

export function FullPageLoader({ label = 'Loading…' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-screen flex-col items-center justify-center gap-lg bg-surface px-lg text-on-surface-variant"
    >
      <SamLoaderMark />
      <span className="font-body text-body-sm">{label}</span>
    </div>
  )
}
