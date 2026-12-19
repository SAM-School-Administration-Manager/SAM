import type { InputHTMLAttributes } from 'react'

type TextFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  id: string
  label: string
  error?: string
  hint?: string
}

export function TextField({ id, label, error, hint, className = '', ...inputProps }: TextFieldProps) {
  const describedBy = [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ')

  return (
    <div className={`flex flex-col gap-xs ${className}`}>
      <label htmlFor={id} className="font-label text-label-md text-on-surface">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={`h-12 w-full rounded-xl border bg-surface px-md font-body text-body-md text-on-surface placeholder:text-outline transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-primary ${
          error ? 'border-error' : 'border-outline-variant hover:border-outline'
        }`}
        {...inputProps}
      />
      {hint && !error && (
        <p id={`${id}-hint`} className="font-body text-body-sm text-on-surface-variant">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="font-body text-body-sm text-error">
          {error}
        </p>
      )}
    </div>
  )
}
