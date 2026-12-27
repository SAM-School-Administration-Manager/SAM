import { useRef, useState, type DragEvent, type ReactNode } from 'react'
import { ApiError } from '../../lib/api'
import { IMAGE_UPLOAD_ACCEPT, uploadImageFile, validateImageFile } from '../../lib/imageUpload'
import { IconUpload } from '../icons'
import { TextField } from './TextField'
import { useToast } from './Toast'

export function ImageUploadField({
  id,
  label,
  value,
  onChange,
  uploadLabel,
  urlLabel = 'Image URL',
  previewAlt,
  hint,
  disabled = false,
  action,
}: {
  id: string
  label: string
  value: string
  onChange: (url: string) => void
  uploadLabel?: string
  urlLabel?: string
  previewAlt?: string
  hint?: string
  disabled?: boolean
  action?: ReactNode
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const toast = useToast()
  const [dragging, setDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const previewFailed = value !== '' && failedUrl === value

  const inputId = `${id}-file`
  const resolvedUploadLabel = uploadLabel ?? `Upload ${label.toLowerCase()}`
  const isDisabled = disabled || uploading

  async function handleFile(file: File | undefined) {
    if (!file || isDisabled) return
    const validationError = validateImageFile(file, label)
    if (validationError) {
      setError(validationError)
      return
    }

    setError(null)
    setUploading(true)
    try {
      const url = await uploadImageFile(file)
      onChange(url)
      toast.info('Image uploaded. Click Save draft or Publish above to apply it to your page.', 6000)
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Upload failed. Please try again.')
    } finally {
      setUploading(false)
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragging(false)
    if (isDisabled) return
    void handleFile(event.dataTransfer.files[0])
  }

  function openPicker() {
    if (!isDisabled) inputRef.current?.click()
  }

  return (
    <div className="flex flex-col gap-xs">
      <div className="flex items-center justify-between gap-sm">
        <label htmlFor={inputId} className="font-label text-label-md text-on-surface">
          {label}
        </label>
        {action}
      </div>

      <div
        onDragOver={(event) => {
          event.preventDefault()
          if (!isDisabled) setDragging(true)
        }}
        onDragLeave={(event) => {
          event.preventDefault()
          setDragging(false)
        }}
        onDrop={handleDrop}
        onClick={openPicker}
        className={`flex cursor-pointer flex-col items-center justify-center gap-xs rounded-xl border-2 border-dashed p-md text-center transition-colors ${
          dragging
            ? 'border-primary bg-primary/5'
            : 'border-outline-variant bg-surface-container-low hover:border-primary/60'
        } ${isDisabled ? 'cursor-not-allowed opacity-60' : ''}`}
      >
        {value && !previewFailed ? (
          <img
            src={value}
            alt={previewAlt ?? `${label} preview`}
            onError={() => setFailedUrl(value)}
            className="max-h-40 w-full rounded-lg bg-surface object-contain"
          />
        ) : (
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-surface text-primary">
            <IconUpload />
          </span>
        )}
        <p className="font-label text-label-sm text-on-surface">
          {uploading
            ? 'Uploading image…'
            : dragging
              ? 'Drop image to upload'
              : value
                ? 'Drop a new image here to replace, or click to browse'
                : 'Drag & drop an image here, or click to browse'}
        </p>
        <p className="font-body text-body-sm text-on-surface-variant">
          JPG, PNG, WebP or GIF · max 5MB
        </p>
      </div>

      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={IMAGE_UPLOAD_ACCEPT}
        aria-label={resolvedUploadLabel}
        disabled={isDisabled}
        onChange={(event) => {
          void handleFile(event.target.files?.[0])
          event.target.value = ''
        }}
        className="sr-only"
      />

      <div className="flex flex-wrap items-center gap-sm pt-xs">
        <button
          type="button"
          disabled={isDisabled}
          onClick={openPicker}
          className="inline-flex h-9 items-center justify-center rounded-full border border-outline-variant bg-surface px-md font-label text-label-sm text-primary transition-colors hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
        >
          {uploading ? 'Uploading…' : value ? 'Replace image' : 'Choose file'}
        </button>
        {value && (
          <button
            type="button"
            disabled={isDisabled}
            onClick={() => {
              setError(null)
              onChange('')
            }}
            className="inline-flex h-9 items-center justify-center rounded-full px-md font-label text-label-sm text-error hover:bg-error/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
          >
            Remove image
          </button>
        )}
      </div>

      {hint && <p className="font-body text-body-sm text-on-surface-variant">{hint}</p>}
      {error && (
        <p role="alert" className="font-body text-body-sm text-error">
          {error}
        </p>
      )}

      <TextField
        id={`${id}-url`}
        label={urlLabel}
        type="url"
        placeholder="https://… or /uploads/…"
        value={value}
        onChange={(event) => {
          setError(null)
          onChange(event.target.value)
        }}
      />
      <p className="font-body text-body-sm text-on-surface-variant">
        Uploading fills the field — click Save draft or Publish on the page to apply it.
      </p>
    </div>
  )
}
