import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { IconAlert, IconCheck, IconClose } from '../icons'

export type ToastTone = 'success' | 'error' | 'info'

type ToastItem = {
  id: string
  tone: ToastTone
  message: string
}

type ToastContextValue = {
  toasts: ToastItem[]
  show: (message: string, tone?: ToastTone, durationMs?: number) => string
  success: (message: string, durationMs?: number) => string
  error: (message: string, durationMs?: number) => string
  info: (message: string, durationMs?: number) => string
  dismiss: (id: string) => void
}

const DEFAULT_DURATION_MS = 4500

const noop = () => ''

const ToastContext = createContext<ToastContextValue>({
  toasts: [],
  show: noop,
  success: noop,
  error: noop,
  info: noop,
  dismiss: () => undefined,
})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const idCounter = useRef(0)
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  const dismiss = useCallback((id: string) => {
    const timer = timers.current.get(id)
    if (timer) {
      clearTimeout(timer)
      timers.current.delete(id)
    }
    setToasts((current) => current.filter((item) => item.id !== id))
  }, [])

  const show = useCallback(
    (message: string, tone: ToastTone = 'info', durationMs: number = DEFAULT_DURATION_MS) => {
      idCounter.current += 1
      const id = `toast-${idCounter.current}`
      setToasts((current) => [...current, { id, tone, message }])
      const timer = setTimeout(() => {
        timers.current.delete(id)
        setToasts((current) => current.filter((item) => item.id !== id))
      }, durationMs)
      timers.current.set(id, timer)
      return id
    },
    [],
  )

  const success = useCallback(
    (message: string, durationMs?: number) => show(message, 'success', durationMs),
    [show],
  )
  const error = useCallback(
    (message: string, durationMs?: number) => show(message, 'error', durationMs),
    [show],
  )
  const info = useCallback(
    (message: string, durationMs?: number) => show(message, 'info', durationMs),
    [show],
  )

  useEffect(() => {
    const activeTimers = timers.current
    return () => {
      for (const timer of activeTimers.values()) clearTimeout(timer)
      activeTimers.clear()
    }
  }, [])

  const value = useMemo<ToastContextValue>(
    () => ({ toasts, show, success, error, info, dismiss }),
    [toasts, show, success, error, info, dismiss],
  )

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-label="Notifications"
        className="pointer-events-none fixed inset-x-md bottom-md z-[100] flex flex-col items-end gap-sm sm:inset-x-auto sm:right-lg"
      >
        {toasts.map((item) => {
          const Icon = item.tone === 'success' ? IconCheck : IconAlert
          const toneClass =
            item.tone === 'success'
              ? 'border-success/30 bg-surface text-success'
              : item.tone === 'error'
                ? 'border-error/30 bg-surface text-error'
                : 'border-outline-variant bg-surface text-on-surface'
          return (
            <div
              key={item.id}
              role="status"
              aria-live="polite"
              className={`pointer-events-auto flex w-full max-w-sm items-start gap-sm rounded-xl border px-md py-sm font-body text-body-sm shadow-xl shadow-primary/10 ${toneClass}`}
            >
              <Icon className="mt-0.5 h-4 w-4 shrink-0" />
              <p className="min-w-0 flex-1 break-words">{item.message}</p>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Dismiss notification"
                className="shrink-0 rounded-full p-[2px] text-on-surface-variant transition-colors hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <IconClose className="h-4 w-4" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  return useContext(ToastContext)
}
