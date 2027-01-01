import { useRef, useState, type DragEvent } from 'react'
import { TextField } from '../../../components/ui/TextField'
import { ImageUploadField } from '../../../components/ui/ImageUploadField'
import { useToast } from '../../../components/ui/Toast'
import { IconUpload } from '../../../components/icons'
import {
  BLOCK_FIELDS,
  type BlockField,
} from '../../../components/site/blockSchema'
import { ApiError } from '../../../lib/api'
import {
  IMAGE_UPLOAD_ACCEPT,
  imageAltFromFileName,
  uploadImageFile,
  validateImageFile,
} from '../../../lib/imageUpload'
import type { SiteBlockConfig, SiteBlockType } from '../../../lib/types'

type GalleryImage = { url: string; alt?: string; caption?: string }

const MAX_GALLERY_IMAGES = 12

function fieldValue(config: SiteBlockConfig, key: string): string {
  const value = config[key]
  return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : ''
}

export function BlockConfigEditor({
  idPrefix,
  type,
  config,
  onChange,
}: {
  idPrefix: string
  type: SiteBlockType
  config: SiteBlockConfig
  onChange: (next: SiteBlockConfig) => void
}) {
  const galleryInputRef = useRef<HTMLInputElement>(null)
  const toast = useToast()
  const [galleryDragging, setGalleryDragging] = useState(false)
  const [galleryUpload, setGalleryUpload] = useState<{ done: number; total: number } | null>(null)
  const [galleryError, setGalleryError] = useState<string | null>(null)

  function setField(key: string, value: unknown) {
    onChange({ ...config, [key]: value })
  }

  function renderField(field: Exclude<BlockField, { kind: 'images' }>) {
    const id = `${idPrefix}-${field.key}`

    if (field.kind === 'checkbox') {
      return (
        <div key={field.key} className="flex items-start gap-sm">
          <input
            id={id}
            type="checkbox"
            checked={config[field.key] === true}
            onChange={(event) => setField(field.key, event.target.checked)}
            className="mt-1 h-4 w-4 rounded-sm border-outline-variant text-primary focus:ring-primary"
          />
          <div className="flex flex-col">
            <label htmlFor={id} className="font-label text-label-md text-on-surface">
              {field.label}
            </label>
            {field.hint && (
              <p className="font-body text-body-sm text-on-surface-variant">{field.hint}</p>
            )}
          </div>
        </div>
      )
    }

    if (field.kind === 'select') {
      return (
        <div key={field.key} className="flex flex-col gap-xs">
          <label htmlFor={id} className="font-label text-label-md text-on-surface">
            {field.label}
          </label>
          <select
            id={id}
            value={fieldValue(config, field.key) || field.options[0]?.value || ''}
            onChange={(event) => setField(field.key, event.target.value)}
            className="h-11 w-full rounded-xl border border-outline-variant bg-surface px-md font-body text-body-md text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
          >
            {field.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          {field.hint && (
            <p className="font-body text-body-sm text-on-surface-variant">{field.hint}</p>
          )}
        </div>
      )
    }

    if (field.kind === 'number') {
      return (
        <TextField
          key={field.key}
          id={id}
          label={field.label}
          type="number"
          min={field.min}
          max={field.max}
          hint={field.hint}
          value={fieldValue(config, field.key)}
          onChange={(event) =>
            setField(
              field.key,
              event.target.value === '' ? undefined : Number(event.target.value),
            )
          }
        />
      )
    }

    if (field.kind === 'color') {
      const value = fieldValue(config, field.key)
      const pickerValue = /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#FFFFFF'
      return (
        <div key={field.key} className="flex flex-col gap-xs">
          <label htmlFor={id} className="font-label text-label-md text-on-surface">
            {field.label}
          </label>
          <div className="flex items-center gap-sm">
            <input
              id={id}
              type="color"
              value={pickerValue}
              onChange={(event) => setField(field.key, event.target.value.toUpperCase())}
              className="h-11 w-14 cursor-pointer rounded-xl border border-outline-variant bg-surface p-xs"
            />
            <input
              aria-label={`${field.label} hex`}
              value={value}
              placeholder="#FFFFFF"
              onChange={(event) => setField(field.key, event.target.value)}
              className="h-11 flex-1 rounded-xl border border-outline-variant bg-surface px-md font-mono text-mono-sm text-on-surface focus:outline-none focus:ring-2 focus-visible:ring-primary"
            />
          </div>
          {field.hint && (
            <p className="font-body text-body-sm text-on-surface-variant">{field.hint}</p>
          )}
        </div>
      )
    }

    if (field.kind === 'textarea') {
      return (
        <div key={field.key} className="flex flex-col gap-xs">
          <label htmlFor={id} className="font-label text-label-md text-on-surface">
            {field.label}
          </label>
          <textarea
            id={id}
            rows={4}
            maxLength={field.maxLength}
            value={fieldValue(config, field.key)}
            onChange={(event) => setField(field.key, event.target.value)}
            className="w-full rounded-xl border border-outline-variant bg-surface px-md py-sm font-body text-body-md text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary"
          />
          {field.hint && (
            <p className="font-body text-body-sm text-on-surface-variant">{field.hint}</p>
          )}
          {field.maxLength && (
            <p className="font-mono text-mono-sm text-on-surface-variant">
              {fieldValue(config, field.key).length}/{field.maxLength}
            </p>
          )}
        </div>
      )
    }

    if (field.kind === 'image') {
      return (
        <ImageUploadField
          key={field.key}
          id={id}
          label={field.label}
          value={fieldValue(config, field.key)}
          onChange={(url) => setField(field.key, url)}
          hint={field.hint}
        />
      )
    }

    return (
      <TextField
        key={field.key}
        id={id}
        label={field.label}
        type={field.kind === 'email' ? 'email' : 'text'}
        maxLength={field.maxLength}
        hint={field.hint}
        value={fieldValue(config, field.key)}
        onChange={(event) => setField(field.key, event.target.value)}
      />
    )
  }

  function renderImages() {
    const raw = config.images
    const images: GalleryImage[] = Array.isArray(raw)
      ? raw.filter(
          (item): item is GalleryImage =>
            typeof item === 'object' && item !== null && typeof (item as GalleryImage).url === 'string',
        )
      : []

    function updateImage(index: number, key: keyof GalleryImage, value: string) {
      const next = images.map((item, current) =>
        current === index ? { ...item, [key]: value } : item,
      )
      setField('images', next)
    }

    const busy = Boolean(galleryUpload)

    function openGalleryPicker() {
      if (!busy) galleryInputRef.current?.click()
    }

    async function handleGalleryFiles(fileList: FileList | File[]) {
      if (galleryUpload) return
      const files = Array.from(fileList)
      if (files.length === 0) return

      const remaining = MAX_GALLERY_IMAGES - images.length
      if (remaining <= 0) {
        setGalleryError(`A gallery can hold at most ${MAX_GALLERY_IMAGES} images.`)
        return
      }
      if (files.length > remaining) {
        setGalleryError(
          `You can add up to ${remaining} more image${remaining === 1 ? '' : 's'} (gallery limit is ${MAX_GALLERY_IMAGES}).`,
        )
        return
      }
      for (const file of files) {
        const issue = validateImageFile(file, file.name)
        if (issue) {
          setGalleryError(issue)
          return
        }
      }

      setGalleryError(null)
      setGalleryUpload({ done: 0, total: files.length })
      const added: GalleryImage[] = []
      let failure: string | null = null

      for (const file of files) {
        try {
          const url = await uploadImageFile(file)
          added.push({ url, alt: imageAltFromFileName(file.name), caption: '' })
        } catch (cause) {
          failure =
            cause instanceof ApiError
              ? `${file.name}: ${cause.message}`
              : `${file.name}: upload failed. Please try again.`
          break
        }
        setGalleryUpload({ done: added.length, total: files.length })
      }

      if (added.length > 0) {
        setField('images', [...images, ...added])
        toast.info('Photos uploaded. Click Save draft or Publish above to apply them to your page.', 6000)
      }
      setGalleryUpload(null)
      setGalleryError(failure)
    }

    function handleGalleryDrop(event: DragEvent<HTMLDivElement>) {
      event.preventDefault()
      setGalleryDragging(false)
      if (busy) return
      void handleGalleryFiles(event.dataTransfer.files)
    }

    return (
      <div key="images" className="flex flex-col gap-md">
        <div className="flex flex-wrap items-center justify-between gap-sm">
          <p className="font-label text-label-md text-on-surface">Gallery images</p>
          <button
            type="button"
            disabled={images.length >= MAX_GALLERY_IMAGES || busy}
            onClick={() => {
              setGalleryError(null)
              setField('images', [...images, { url: '', alt: '', caption: '' }])
            }}
            className="rounded-full border border-outline-variant px-md py-xs font-label text-label-sm text-primary hover:bg-surface-container-low disabled:opacity-50"
          >
            Add by URL
          </button>
        </div>

        <div
          onDragOver={(event) => {
            event.preventDefault()
            if (!busy) setGalleryDragging(true)
          }}
          onDragLeave={(event) => {
            event.preventDefault()
            setGalleryDragging(false)
          }}
          onDrop={handleGalleryDrop}
          onClick={openGalleryPicker}
          className={`flex cursor-pointer flex-col items-center justify-center gap-xs rounded-xl border-2 border-dashed p-md text-center transition-colors ${
            galleryDragging
              ? 'border-primary bg-primary/5'
              : 'border-outline-variant bg-surface-container-low hover:border-primary/60'
          } ${busy ? 'cursor-not-allowed opacity-60' : ''}`}
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-surface text-primary">
            <IconUpload />
          </span>
          <p className="font-label text-label-sm text-on-surface">
            {galleryUpload
              ? `Uploading ${galleryUpload.done} of ${galleryUpload.total} images…`
              : galleryDragging
                ? 'Drop images to upload'
                : 'Drag & drop photos here, or click to browse'}
          </p>
          <p className="font-body text-body-sm text-on-surface-variant">
            Up to {MAX_GALLERY_IMAGES} images · JPG, PNG, WebP or GIF, max 5MB each
          </p>
        </div>

        <input
          ref={galleryInputRef}
          type="file"
          multiple
          accept={IMAGE_UPLOAD_ACCEPT}
          aria-label="Upload gallery images"
          disabled={busy}
          onChange={(event) => {
            void handleGalleryFiles(event.target.files ?? [])
            event.target.value = ''
          }}
          className="sr-only"
        />

        {galleryError && (
          <p role="alert" className="font-body text-body-sm text-error">
            {galleryError}
          </p>
        )}

        {images.length === 0 ? (
          <p className="font-body text-body-sm text-on-surface-variant">No images added yet.</p>
        ) : (
          images.map((item, index) => (
            <div
              key={index}
              className="flex flex-col gap-sm rounded-xl border border-outline-variant/80 bg-surface-container-low p-md"
            >
              <ImageUploadField
                id={`${idPrefix}-image-${index}`}
                label={`Image ${index + 1}`}
                uploadLabel={`Upload gallery image ${index + 1}`}
                value={item.url}
                onChange={(url) => updateImage(index, 'url', url)}
                action={
                  <button
                    type="button"
                    onClick={() => setField('images', images.filter((_, i) => i !== index))}
                    className="font-label text-label-sm text-error hover:underline"
                  >
                    Remove
                  </button>
                }
              />
              <TextField
                id={`${idPrefix}-image-${index}-alt`}
                label="Alternative text"
                value={item.alt ?? ''}
                onChange={(event) => updateImage(index, 'alt', event.target.value)}
              />
              <TextField
                id={`${idPrefix}-image-${index}-caption`}
                label="Caption"
                value={item.caption ?? ''}
                onChange={(event) => updateImage(index, 'caption', event.target.value)}
              />
            </div>
          ))
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-md">
      {BLOCK_FIELDS[type].map((field) =>
        field.kind === 'images' ? (
          renderImages()
        ) : (
          renderField(field as Exclude<BlockField, { kind: 'images' }>)
        ),
      )}
    </div>
  )
}
