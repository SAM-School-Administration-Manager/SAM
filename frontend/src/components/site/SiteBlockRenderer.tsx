import { useQuery } from '@tanstack/react-query'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../lib/api'
import type {
  PublicAnnouncement,
  PublicAnnouncementsResponse,
  PublicSchoolSettings,
  PublicSiteBlock,
  SiteBlockConfig,
  SiteBlockType,
} from '../../lib/types'
import { BLOCK_TYPE_LABELS } from './blockSchema'
import { PublicAdmissionsForm } from './PublicAdmissionsForm'

export { BLOCK_TYPE_LABELS }

type RenderBlock = {
  id: string
  type: SiteBlockType
  config?: SiteBlockConfig
}

type SiteBlockRendererProps = {
  block: RenderBlock | PublicSiteBlock
  schoolSlug?: string
  schoolName?: string
  settings?: PublicSchoolSettings | null
  announcements?: PublicAnnouncement[]
}

function stringValue(config: SiteBlockConfig, key: string): string {
  const value = config[key]
  return typeof value === 'string' ? value.trim() : ''
}

function alignmentClass(config: SiteBlockConfig): string {
  const alignment = config.alignment
  if (alignment === 'center') return 'text-center'
  if (alignment === 'right') return 'text-right'
  return 'text-left'
}

function alignmentItems(config: SiteBlockConfig): string {
  const alignment = config.alignment
  if (alignment === 'center') return 'items-center'
  if (alignment === 'right') return 'items-end'
  return 'items-start'
}

function SafeParagraphs({
  text,
  className = '',
  paragraphClassName = 'text-on-surface-variant',
}: {
  text: string
  className?: string
  paragraphClassName?: string
}) {
  const paragraphs = text
    .split(/\n\s*\n|\n/)
    .map((part) => part.trim())
    .filter(Boolean)
  if (paragraphs.length === 0) return null
  return (
    <div className={`flex flex-col gap-sm ${className}`}>
      {paragraphs.map((paragraph, index) => (
        <p
          key={index}
          className={`whitespace-pre-wrap font-body text-body-lg ${paragraphClassName}`}
        >
          {paragraph}
        </p>
      ))}
    </div>
  )
}

function hexColorValue(value: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value.toUpperCase() : ''
}

function isExternalHref(href: string): boolean {
  return /^https?:\/\//i.test(href)
}

function SiteLink({
  href,
  children,
  className,
  style,
}: {
  href: string
  children: ReactNode
  className: string
  style?: CSSProperties
}) {
  const trimmed = href.trim()
  if (!trimmed)
    return (
      <span className={`${className} opacity-60`} style={style}>
        {children}
      </span>
    )
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return (
      <Link to={trimmed} className={className} style={style}>
        {children}
      </Link>
    )
  }
  if (isExternalHref(trimmed)) {
    return (
      <a href={trimmed} target="_blank" rel="noopener noreferrer" className={className} style={style}>
        {children}
      </a>
    )
  }
  return (
    <a href={trimmed} className={className} style={style}>
      {children}
    </a>
  )
}

function imageSrc(url?: string): string {
  const trimmed = (url ?? '').trim()
  if (!trimmed) return ''
  return trimmed.startsWith('/') || isExternalHref(trimmed) ? trimmed : ''
}

function SiteImage({
  url,
  alt,
  className = '',
}: {
  url?: string
  alt?: string
  className?: string
}) {
  const [failed, setFailed] = useState(false)
  const trimmed = (url ?? '').trim()

  if (!trimmed || failed) {
    return (
      <div
        role="img"
        aria-label={alt || 'Image placeholder'}
        className={`flex min-h-36 items-center justify-center rounded-2xl border border-dashed border-outline-variant bg-surface-container px-md text-center font-body text-body-sm text-on-surface-variant ${className}`}
      >
        <span>{alt ? `Image: ${alt}` : 'Add an image URL in the site editor'}</span>
      </div>
    )
  }

  const src = imageSrc(trimmed)
  if (!src) {
    return (
      <div
        role="img"
        aria-label={alt || 'Image unavailable'}
        className={`flex min-h-36 items-center justify-center rounded-2xl border border-dashed border-outline-variant bg-surface-container px-md text-center font-body text-body-sm text-on-surface-variant ${className}`}
      >
        <span>{alt || 'Image not available'}</span>
      </div>
    )
  }

  return (
    <img
      src={src}
      alt={alt || ''}
      loading="lazy"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  )
}

function HeroBackgroundImage({ url, alt }: { url: string; alt: string }) {
  const [failed, setFailed] = useState(false)
  const src = imageSrc(url)
  if (!src || failed) return null
  return (
    <img
      src={src}
      alt={alt}
      loading="eager"
      onError={() => setFailed(true)}
      className="absolute inset-0 z-0 h-full w-full object-cover"
    />
  )
}

function primaryButtonStyle(): CSSProperties {
  return { backgroundColor: 'var(--color-secondary)', color: 'var(--color-on-secondary)' }
}

function primaryButtonClass(): string {
  return 'inline-flex h-11 items-center justify-center gap-sm rounded-full px-lg font-label text-label-md transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2'
}

function secondaryButtonClass(): string {
  return 'inline-flex h-11 items-center justify-center gap-sm rounded-full border border-outline-variant bg-surface px-lg font-label text-label-md text-primary transition-colors duration-150 hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
}

function heroSecondaryButtonStyle(textColor: string): CSSProperties {
  return { borderColor: textColor, color: textColor, backgroundColor: 'transparent' }
}

function SectionHeading({ heading, className = '' }: { heading: string; className?: string }) {
  return (
    <h2 className={`font-headline text-headline-md text-on-surface ${className}`}>{heading}</h2>
  )
}

function AnnouncementsContent({
  config,
  schoolSlug,
  announcements,
}: {
  config: SiteBlockConfig
  schoolSlug?: string
  announcements?: PublicAnnouncement[]
}) {
  const limitRaw = config.limit
  const limit = typeof limitRaw === 'number' && limitRaw >= 1 && limitRaw <= 6 ? limitRaw : 3
  const query = useQuery<PublicAnnouncementsResponse>({
    queryKey: ['public-announcements', schoolSlug, limit],
    queryFn: () =>
      apiFetch<PublicAnnouncementsResponse>(
        `/public/sites/${encodeURIComponent(schoolSlug ?? '')}/announcements?limit=${limit}`,
        { auth: false },
      ),
    enabled: announcements === undefined && Boolean(schoolSlug),
    retry: false,
  })

  const heading = stringValue(config, 'heading') || 'Latest announcements'
  const emptyText = stringValue(config, 'emptyText') || 'No public announcements yet.'
  const items = (announcements ?? query.data?.announcements ?? []).slice(0, limit)

  return (
    <section className="mx-auto w-full max-w-5xl px-md py-2xl md:px-xl">
      <SectionHeading heading={heading} />
      {items.length === 0 ? (
        <p className="mt-md font-body text-body-md text-on-surface-variant">
          {query.isError ? 'Announcements are temporarily unavailable.' : emptyText}
        </p>
      ) : (
        <div className="mt-lg grid grid-cols-1 gap-md md:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <article
              key={item.id}
              className="rounded-2xl border border-outline-variant/80 bg-surface-container-low p-lg shadow-sm shadow-primary/5"
            >
              <h3 className="font-title text-title-md text-on-surface">{item.title}</h3>
              <p className="mt-xs font-mono text-mono-sm text-on-surface-variant">
                {new Date(item.publishedAt).toLocaleDateString()}
              </p>
              <SafeParagraphs text={item.body} className="mt-sm" />
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

export function SiteBlockRenderer({
  block,
  schoolSlug,
  schoolName,
  settings,
  announcements,
}: SiteBlockRendererProps) {
  const config = block.config ?? {}
  const type = block.type

  if (type === 'hero') {
    const heading = stringValue(config, 'heading') || schoolName || 'Welcome to our school'
    const subheading =
      stringValue(config, 'subheading') ||
      'A welcoming learning community dedicated to excellence and character.'
    const primaryLabel = stringValue(config, 'primaryLabel')
    const primaryHref = stringValue(config, 'primaryHref')
    const secondaryLabel = stringValue(config, 'secondaryLabel')
    const secondaryHref = stringValue(config, 'secondaryHref')
    const imageUrl = stringValue(config, 'imageUrl')
    const imageAlt = stringValue(config, 'imageAlt') || heading
    const hasImage = Boolean(imageSrc(imageUrl))
    const configuredTextColor = hexColorValue(stringValue(config, 'textColor'))
    const textColor =
      configuredTextColor || (hasImage ? '#FFFFFF' : 'var(--color-on-surface)')

    return (
      <section className="relative isolate flex min-h-[28rem] w-full items-end overflow-hidden bg-surface-container-low md:min-h-[36rem]">
        {hasImage && (
          <>
            <HeroBackgroundImage url={imageUrl} alt={imageAlt} />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-[1] bg-primary/40"
            />
          </>
        )}
        <div
          className="relative z-10 mx-auto flex w-full max-w-6xl flex-col items-start gap-md px-md pb-2xl pt-3xl text-left md:px-xl md:pb-3xl"
          style={{ color: textColor }}
        >
          <h1 className="font-display text-display-lg-mobile text-current md:text-display-lg">
            {heading}
          </h1>
          <SafeParagraphs
            text={subheading}
            paragraphClassName="text-current opacity-90"
          />
          {(primaryLabel || secondaryLabel) && (
            <div className="mt-sm flex flex-wrap gap-sm">
              {primaryLabel && (
                <SiteLink
                  href={primaryHref}
                  style={primaryButtonStyle()}
                  className={primaryButtonClass()}
                >
                  {primaryLabel}
                </SiteLink>
              )}
              {secondaryLabel && (
                <SiteLink
                  href={secondaryHref}
                  style={heroSecondaryButtonStyle(textColor)}
                  className="inline-flex h-11 items-center justify-center gap-sm rounded-full border bg-transparent px-lg font-label text-label-md transition-opacity duration-150 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current"
                >
                  {secondaryLabel}
                </SiteLink>
              )}
            </div>
          )}
        </div>
      </section>
    )
  }

  if (type === 'richText') {
    const heading = stringValue(config, 'heading')
    const body = stringValue(config, 'body') || 'Add content for this section in the site editor.'
    return (
      <section className={`mx-auto w-full max-w-5xl px-md py-2xl md:px-xl ${alignmentClass(config)}`}>
        {heading && <SectionHeading heading={heading} className="mb-md" />}
        <SafeParagraphs text={body} />
      </section>
    )
  }

  if (type === 'image') {
    const url = stringValue(config, 'imageUrl')
    const alt = stringValue(config, 'alt') || 'School image'
    const caption = stringValue(config, 'caption')
    return (
      <section className={`mx-auto w-full max-w-5xl px-md py-xl md:px-xl ${alignmentClass(config)}`}>
        <figure className={`flex flex-col gap-sm ${alignmentItems(config)}`}>
          <SiteImage url={url} alt={alt} className="max-h-[28rem] w-full rounded-2xl" />
          {caption && (
            <figcaption className="font-body text-body-sm text-on-surface-variant">
              {caption}
            </figcaption>
          )}
        </figure>
      </section>
    )
  }

  if (type === 'imageText') {
    const heading = stringValue(config, 'heading') || schoolName || 'Our school'
    const body = stringValue(config, 'body') || 'Add a description to accompany this image.'
    const imageUrl = stringValue(config, 'imageUrl')
    const imageAlt = stringValue(config, 'imageAlt') || heading
    const imageLeft = config.imagePosition === 'left'
    const image = (
      <SiteImage url={imageUrl} alt={imageAlt} className="h-64 w-full rounded-2xl md:h-80" />
    )
    const text = (
      <div className="flex flex-col gap-md">
        <SectionHeading heading={heading} />
        <SafeParagraphs text={body} />
      </div>
    )
    return (
      <section className="mx-auto w-full max-w-6xl px-md py-2xl md:px-xl">
        <div className="grid grid-cols-1 items-center gap-xl md:grid-cols-2">
          {imageLeft ? (
            <>
              {image}
              {text}
            </>
          ) : (
            <>
              {text}
              {image}
            </>
          )}
        </div>
      </section>
    )
  }

  if (type === 'announcements') {
    return (
      <AnnouncementsContent
        config={config}
        schoolSlug={schoolSlug}
        announcements={announcements}
      />
    )
  }

  if (type === 'admissions') {
    const heading = stringValue(config, 'heading') || 'Admissions'
    const body =
      stringValue(config, 'body') || 'Learn how to apply for admission to our school.'
    const buttonLabel = stringValue(config, 'buttonLabel') || 'Admissions information'
    const buttonHref = stringValue(config, 'buttonHref') || '/admissions'
    const showForm = config.showForm === true

    return (
      <section className="bg-surface-container-low">
        <div className="mx-auto w-full max-w-5xl px-md py-2xl md:px-xl">
          <SectionHeading heading={heading} />
          <SafeParagraphs text={body} className="mt-md" />
          {showForm ? (
            <PublicAdmissionsForm
              heading={heading}
              schoolSlug={schoolSlug}
              primaryButtonStyle={primaryButtonStyle()}
              primaryButtonClass={primaryButtonClass()}
            />
          ) : (
            <div className="mt-lg">
              <SiteLink
                href={buttonHref}
                style={primaryButtonStyle()}
                className={primaryButtonClass()}
              >
                {buttonLabel}
              </SiteLink>
            </div>
          )}
        </div>
      </section>
    )
  }

  if (type === 'resultsChecker') {
    const heading = stringValue(config, 'heading') || 'Check results'
    const body =
      stringValue(config, 'body') ||
      'Sign in to the school portal to view published term results.'
    const buttonLabel = stringValue(config, 'buttonLabel') || 'Check results'
    return (
      <section className="mx-auto w-full max-w-5xl px-md py-2xl md:px-xl">
        <SectionHeading heading={heading} />
        <SafeParagraphs text={body} className="mt-md" />
        <div className="mt-lg">
          <Link to="/login" style={primaryButtonStyle()} className={primaryButtonClass()}>
            {buttonLabel}
          </Link>
        </div>
      </section>
    )
  }

  if (type === 'contact') {
    const heading = stringValue(config, 'heading') || 'Contact us'
    const body = stringValue(config, 'body') || ''
    const email = stringValue(config, 'email') || settings?.contactEmail || ''
    const phone = stringValue(config, 'phone') || settings?.contactPhone || ''
    const address = stringValue(config, 'address') || settings?.address || ''
    return (
      <section className="bg-surface-container-low">
        <div className="mx-auto w-full max-w-5xl px-md py-2xl md:px-xl">
          <SectionHeading heading={heading} />
          {body && <SafeParagraphs text={body} className="mt-md" />}
          <dl className="mt-lg flex flex-col gap-sm font-body text-body-md text-on-surface-variant">
            {email && (
              <div>
                <dt className="font-label text-label-sm uppercase text-on-surface">Email</dt>
                <dd>
                  <a href={`mailto:${email}`} className="text-primary hover:underline">
                    {email}
                  </a>
                </dd>
              </div>
            )}
            {phone && (
              <div>
                <dt className="font-label text-label-sm uppercase text-on-surface">Phone</dt>
                <dd>
                  <a href={`tel:${phone}`} className="text-primary hover:underline">
                    {phone}
                  </a>
                </dd>
              </div>
            )}
            {address && (
              <div>
                <dt className="font-label text-label-sm uppercase text-on-surface">Address</dt>
                <dd>{address}</dd>
              </div>
            )}
            {!email && !phone && !address && (
              <dd>Add contact details in the site editor or school settings.</dd>
            )}
          </dl>
        </div>
      </section>
    )
  }

  if (type === 'cta') {
    const heading = stringValue(config, 'heading') || 'Get in touch with our school'
    const body = stringValue(config, 'body') || ''
    const buttonLabel = stringValue(config, 'buttonLabel')
    const buttonHref = stringValue(config, 'buttonHref')
    const secondaryLabel = stringValue(config, 'secondaryLabel')
    const secondaryHref = stringValue(config, 'secondaryHref')
    return (
      <section className="bg-primary text-on-primary">
        <div className="mx-auto flex w-full max-w-5xl flex-col items-start gap-md px-md py-2xl md:px-xl">
          <h2 className="font-headline text-headline-md">{heading}</h2>
          {body && <p className="whitespace-pre-wrap font-body text-body-lg opacity-90">{body}</p>}
          {(buttonLabel || secondaryLabel) && (
            <div className="mt-sm flex flex-wrap gap-sm">
              {buttonLabel && (
                <SiteLink
                  href={buttonHref}
                  style={primaryButtonStyle()}
                  className={primaryButtonClass()}
                >
                  {buttonLabel}
                </SiteLink>
              )}
              {secondaryLabel && (
                <SiteLink href={secondaryHref} className={secondaryButtonClass()}>
                  {secondaryLabel}
                </SiteLink>
              )}
            </div>
          )}
        </div>
      </section>
    )
  }

  if (type === 'loginButton') {
    const heading = stringValue(config, 'heading') || 'School portal'
    const body = stringValue(config, 'body') || ''
    const buttonLabel = stringValue(config, 'buttonLabel') || 'Log in'
    return (
      <section className="mx-auto w-full max-w-5xl px-md py-2xl md:px-xl">
        <SectionHeading heading={heading} />
        {body && <SafeParagraphs text={body} className="mt-md" />}
        <div className="mt-lg">
          <Link to="/login" style={primaryButtonStyle()} className={primaryButtonClass()}>
            {buttonLabel}
          </Link>
        </div>
      </section>
    )
  }

  if (type === 'gallery') {
    const heading = stringValue(config, 'heading') || 'Gallery'
    const body = stringValue(config, 'body') || ''
    const images = Array.isArray(config.images)
      ? (config.images as Array<Record<string, unknown>>)
      : []
    return (
      <section className="mx-auto w-full max-w-6xl px-md py-2xl md:px-xl">
        <SectionHeading heading={heading} />
        {body && <SafeParagraphs text={body} className="mt-md" />}
        {images.length === 0 ? (
          <p className="mt-lg font-body text-body-md text-on-surface-variant">
            Add images to the gallery in the site editor.
          </p>
        ) : (
          <div className="mt-lg grid grid-cols-1 gap-md sm:grid-cols-2 lg:grid-cols-3">
            {images.map((item, index) => {
              const url = typeof item?.url === 'string' ? item.url : ''
              const alt = typeof item?.alt === 'string' ? item.alt : ''
              const caption = typeof item?.caption === 'string' ? item.caption : ''
              return (
                <figure
                  key={`${url}-${index}`}
                  className="overflow-hidden rounded-2xl border border-outline-variant/70 bg-surface-container-low"
                >
                  <SiteImage url={url} alt={alt} className="h-48 w-full rounded-none" />
                  {caption && (
                    <figcaption className="px-md py-sm font-body text-body-sm text-on-surface-variant">
                      {caption}
                    </figcaption>
                  )}
                </figure>
              )
            })}
          </div>
        )}
      </section>
    )
  }

  return (
    <section className="mx-auto w-full max-w-5xl px-md py-lg md:px-xl">
      <p className="font-body text-body-sm text-on-surface-variant">
        Unsupported block type: {type}
      </p>
    </section>
  )
}
