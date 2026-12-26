import { TextField } from '../../../components/ui/TextField'
import {
  BLOCK_FIELDS,
  type BlockField,
} from '../../../components/site/blockSchema'
import type { SiteBlockConfig, SiteBlockType } from '../../../lib/types'

type GalleryImage = { url: string; alt?: string; caption?: string }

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

    return (
      <TextField
        key={field.key}
        id={id}
        label={field.label}
        type={field.kind === 'email' ? 'email' : field.kind === 'image' ? 'url' : 'text'}
        maxLength={field.maxLength}
        hint={field.hint}
        placeholder={field.kind === 'image' ? 'https://… or /uploads/…' : undefined}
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

    return (
      <div key="images" className="flex flex-col gap-sm">
        <div className="flex items-center justify-between">
          <p className="font-label text-label-md text-on-surface">Gallery images</p>
          <button
            type="button"
            disabled={images.length >= 12}
            onClick={() => setField('images', [...images, { url: '', alt: '', caption: '' }])}
            className="rounded-full border border-outline-variant px-md py-xs font-label text-label-sm text-primary hover:bg-surface-container-low disabled:opacity-50"
          >
            Add image
          </button>
        </div>
        <p className="font-body text-body-sm text-on-surface-variant">
          Up to 12 images. Use uploaded image URLs or site paths.
        </p>
        {images.length === 0 ? (
          <p className="font-body text-body-sm text-on-surface-variant">No images added yet.</p>
        ) : (
          images.map((item, index) => (
            <div
              key={index}
              className="flex flex-col gap-sm rounded-xl border border-outline-variant/80 bg-surface-container-low p-md"
            >
              <div className="flex items-center justify-between">
                <p className="font-label text-label-sm uppercase text-on-surface-variant">
                  Image {index + 1}
                </p>
                <button
                  type="button"
                  onClick={() => setField('images', images.filter((_, i) => i !== index))}
                  className="font-label text-label-sm text-error hover:underline"
                >
                  Remove
                </button>
              </div>
              <TextField
                id={`${idPrefix}-image-${index}-url`}
                label="Image URL"
                value={item.url}
                onChange={(event) => updateImage(index, 'url', event.target.value)}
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
