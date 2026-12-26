import type { PasswordRecipeField } from '../../../lib/types'

const PASSWORD_FIELD_OPTIONS: Array<{
  value: PasswordRecipeField
  label: string
  description: string
}> = [
  { value: 'admissionNo', label: 'Admission number', description: 'Example: ADM001' },
  { value: 'fullName', label: 'Full name', description: 'Spaces removed: AdaObi' },
  { value: 'phone', label: 'Phone number', description: 'Digits only' },
  { value: 'dateOfBirth', label: 'Date of birth', description: 'YYYYMMDD' },
  { value: 'gender', label: 'Gender', description: 'Spaces removed' },
  { value: 'guardianName', label: 'Guardian name', description: 'Spaces removed' },
  { value: 'guardianPhone', label: 'Guardian phone', description: 'Digits only' },
]

export function PasswordRecipePicker({
  idPrefix,
  value,
  onChange,
  error,
}: {
  idPrefix: string
  value: PasswordRecipeField[]
  onChange: (next: PasswordRecipeField[]) => void
  error?: string
}) {
  function toggle(field: PasswordRecipeField) {
    if (value.includes(field)) {
      onChange(value.filter((item) => item !== field))
    } else {
      onChange([...value, field])
    }
  }

  return (
    <div className="flex flex-col gap-sm">
      <div>
        <p className="font-label text-label-md text-on-surface">Initial password recipe</p>
        <p className="mt-[2px] font-body text-body-sm text-on-surface-variant">
          Each student&apos;s initial password is these fields joined in the order you select, with
          spaces removed. It must be 8–128 characters for every student.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-xs sm:grid-cols-2">
        {PASSWORD_FIELD_OPTIONS.map((option) => {
          const position = value.indexOf(option.value)
          const checked = position >= 0
          return (
            <label
              key={option.value}
              htmlFor={`${idPrefix}-${option.value}`}
              className={`flex cursor-pointer items-center justify-between gap-sm rounded-xl border px-md py-sm transition-colors ${
                checked
                  ? 'border-primary/40 bg-surface-container-low'
                  : 'border-outline-variant/60 bg-surface'
              }`}
            >
              <span className="min-w-0">
                <span className="block font-label text-label-md text-on-surface">
                  {option.label}
                </span>
                <span className="block font-body text-body-sm text-on-surface-variant">
                  {option.description}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-sm">
                {checked && (
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-full bg-primary font-label text-label-sm text-on-primary"
                    aria-label={`Position ${position + 1}`}
                  >
                    {position + 1}
                  </span>
                )}
                <input
                  id={`${idPrefix}-${option.value}`}
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(option.value)}
                  className="h-5 w-5 accent-primary"
                />
              </span>
            </label>
          )
        })}
      </div>

      <p className="rounded-xl border border-outline-variant/60 bg-surface-container-low/60 px-md py-sm font-body text-body-sm text-on-surface">
        {value.length === 0 ? (
          <span className="text-on-surface-variant">Select at least one field.</span>
        ) : (
          <>
            <span className="font-label text-label-sm uppercase text-on-surface-variant">
              Password pattern:{' '}
            </span>
            {value
              .map(
                (field) =>
                  PASSWORD_FIELD_OPTIONS.find((option) => option.value === field)?.label ?? field,
              )
              .join(' + ')}
          </>
        )}
      </p>

      {error && <p className="font-body text-body-sm text-error">{error}</p>}
    </div>
  )
}
