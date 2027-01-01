import { z } from 'zod'

export const SITE_BLOCK_TYPES = [
  'hero',
  'richText',
  'image',
  'imageText',
  'announcements',
  'admissions',
  'resultsChecker',
  'contact',
  'cta',
  'loginButton',
  'gallery',
] as const

export type SiteBlockType = (typeof SITE_BLOCK_TYPES)[number]

const safeUrlSchema = z
  .string()
  .trim()
  .max(500, 'URL is too long')
  .refine((value) => {
    if (value === '') return true
    if (value.startsWith('/') && !value.startsWith('//')) return true
    if (value.startsWith('#')) return true
    if (/^(mailto:|tel:)/i.test(value)) return true
    try {
      const url = new URL(value)
      return url.protocol === 'http:' || url.protocol === 'https:'
    } catch {
      return false
    }
  }, 'Enter a valid http(s) URL, mailto/tel link, or site path')

const imageUrlSchema = z
  .string()
  .trim()
  .min(1, 'Image URL is required')
  .max(500, 'URL is too long')
  .refine((value) => safeUrlSchema.safeParse(value).success, 'Enter a valid image URL')

const alignmentSchema = z.enum(['left', 'center', 'right'])

const colorSchema = z
  .string()
  .trim()
  .refine(
    (value) => value === '' || /^#[0-9a-fA-F]{6}$/.test(value),
    'Use a 6-digit hex colour like #FFFFFF',
  )

const emailOrEmptySchema = z
  .string()
  .trim()
  .max(254, 'Email is too long')
  .refine(
    (value) => value === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
    'Enter a valid email address',
  )

const blockConfigSchemas: Record<SiteBlockType, z.ZodType<Record<string, unknown>>> = {
  hero: z
    .object({
      heading: z.string().trim().max(160).optional(),
      subheading: z.string().trim().max(400).optional(),
      primaryLabel: z.string().trim().max(60).optional(),
      primaryHref: safeUrlSchema.optional(),
      secondaryLabel: z.string().trim().max(60).optional(),
      secondaryHref: safeUrlSchema.optional(),
      imageUrl: safeUrlSchema.optional(),
      imageAlt: z.string().trim().max(160).optional(),
      textColor: colorSchema.optional(),
      alignment: alignmentSchema.optional(),
    })
    .strict(),
  richText: z
    .object({
      heading: z.string().trim().max(160).optional(),
      body: z.string().trim().max(8000).optional(),
      alignment: alignmentSchema.optional(),
    })
    .strict(),
  image: z
    .object({
      imageUrl: safeUrlSchema.optional(),
      alt: z.string().trim().max(160).optional(),
      caption: z.string().trim().max(300).optional(),
      alignment: alignmentSchema.optional(),
    })
    .strict(),
  imageText: z
    .object({
      heading: z.string().trim().max(160).optional(),
      body: z.string().trim().max(5000).optional(),
      imageUrl: safeUrlSchema.optional(),
      imageAlt: z.string().trim().max(160).optional(),
      imagePosition: z.enum(['left', 'right']).optional(),
    })
    .strict(),
  announcements: z
    .object({
      heading: z.string().trim().max(160).optional(),
      limit: z.number().int().min(1).max(6).optional(),
      emptyText: z.string().trim().max(200).optional(),
    })
    .strict(),
  admissions: z
    .object({
      heading: z.string().trim().max(160).optional(),
      body: z.string().trim().max(1000).optional(),
      buttonLabel: z.string().trim().max(60).optional(),
      buttonHref: safeUrlSchema.optional(),
      showForm: z.boolean().optional(),
    })
    .strict(),
  resultsChecker: z
    .object({
      heading: z.string().trim().max(160).optional(),
      body: z.string().trim().max(400).optional(),
      buttonLabel: z.string().trim().max(60).optional(),
    })
    .strict(),
  contact: z
    .object({
      heading: z.string().trim().max(160).optional(),
      body: z.string().trim().max(500).optional(),
      email: emailOrEmptySchema.optional(),
      phone: z.string().trim().max(40).optional(),
      address: z.string().trim().max(300).optional(),
    })
    .strict(),
  cta: z
    .object({
      heading: z.string().trim().max(160).optional(),
      body: z.string().trim().max(600).optional(),
      buttonLabel: z.string().trim().max(60).optional(),
      buttonHref: safeUrlSchema.optional(),
      secondaryLabel: z.string().trim().max(60).optional(),
      secondaryHref: safeUrlSchema.optional(),
    })
    .strict(),
  loginButton: z
    .object({
      heading: z.string().trim().max(160).optional(),
      body: z.string().trim().max(400).optional(),
      buttonLabel: z.string().trim().max(60).optional(),
    })
    .strict(),
  gallery: z
    .object({
      heading: z.string().trim().max(160).optional(),
      body: z.string().trim().max(400).optional(),
      images: z
        .array(
          z
            .object({
              url: imageUrlSchema,
              alt: z.string().trim().max(160).optional(),
              caption: z.string().trim().max(200).optional(),
            })
            .strict(),
        )
        .max(12, 'Add at most 12 gallery images')
        .optional(),
    })
    .strict(),
}

export function isSiteBlockType(value: string): value is SiteBlockType {
  return (SITE_BLOCK_TYPES as readonly string[]).includes(value)
}

export const MAX_BLOCK_CONFIG_BYTES = 20_000

export type BlockConfigValidationResult =
  | { ok: true; config: Record<string, unknown> }
  | { ok: false; issues: Array<{ path: string; message: string }> }

export function validateBlockConfig(
  type: SiteBlockType,
  config: unknown,
): BlockConfigValidationResult {
  if (typeof config !== 'object' || config === null || Array.isArray(config)) {
    return { ok: false, issues: [{ path: 'config', message: 'Config must be a JSON object' }] }
  }

  let serialized: string
  try {
    serialized = JSON.stringify(config)
  } catch {
    return { ok: false, issues: [{ path: 'config', message: 'Config must be valid JSON' }] }
  }
  if (serialized.length > MAX_BLOCK_CONFIG_BYTES) {
    return {
      ok: false,
      issues: [{ path: 'config', message: 'Block config is too large' }],
    }
  }

  const parsed = blockConfigSchemas[type].safeParse(config)
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.length > 0 ? `config.${issue.path.map(String).join('.')}` : 'config',
        message: issue.message,
      })),
    }
  }
  return { ok: true, config: parsed.data }
}

export const BLOCK_TYPE_LABELS: Record<SiteBlockType, string> = {
  hero: 'Hero',
  richText: 'Rich text',
  image: 'Image',
  imageText: 'Image + text',
  announcements: 'Announcements / News',
  admissions: 'Admissions CTA',
  resultsChecker: 'Results checker',
  contact: 'Contact',
  cta: 'CTA banner',
  loginButton: 'Login button',
  gallery: 'Gallery',
}
