import type { SiteBlockConfig, SiteBlockType } from '../../lib/types'

export const SITE_BLOCK_TYPES: SiteBlockType[] = [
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
]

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

export const DEFAULT_BLOCK_CONFIGS: Record<SiteBlockType, SiteBlockConfig> = {
  hero: {
    heading: 'Welcome to our school',
    subheading: 'Inspiring excellence, character and curiosity in every learner.',
    primaryLabel: 'Admissions',
    primaryHref: '/admissions',
  },
  richText: {
    heading: 'About our school',
    body: 'Share your school story, values and achievements here.',
    alignment: 'left',
  },
  image: {
    imageUrl: '',
    alt: 'School photograph',
    caption: '',
    alignment: 'center',
  },
  imageText: {
    heading: 'Learning together',
    body: 'Add a short description alongside your image.',
    imageUrl: '',
    imageAlt: 'School life',
    imagePosition: 'right',
  },
  announcements: {
    heading: 'Latest announcements',
    limit: 3,
    emptyText: 'No public announcements yet.',
  },
  admissions: {
    heading: 'Join our school',
    body: 'Find out how to apply for admission and what documents you need.',
    buttonLabel: 'Admissions information',
    buttonHref: '/admissions',
    showForm: false,
  },
  resultsChecker: {
    heading: 'Check student results',
    body: 'Published term results are available to students and parents through the school portal.',
    buttonLabel: 'Go to results',
  },
  contact: {
    heading: 'Get in touch',
    body: 'We would love to hear from you.',
    email: '',
    phone: '',
    address: '',
  },
  cta: {
    heading: 'Ready to take the next step?',
    body: 'Reach out to our admissions office or sign in to the school portal.',
    buttonLabel: 'Contact us',
    buttonHref: '/contact',
  },
  loginButton: {
    heading: 'School portal',
    body: 'Staff, students and parents can sign in to SAM here.',
    buttonLabel: 'Log in',
  },
  gallery: {
    heading: 'School gallery',
    body: 'Moments from across our school community.',
    images: [],
  },
}

export type BlockField =
  | {
      key: string
      label: string
      kind: 'text' | 'textarea' | 'url' | 'image' | 'email' | 'color'
      maxLength?: number
      hint?: string
    }
  | {
      key: string
      label: string
      kind: 'select'
      options: Array<{ value: string; label: string }>
      hint?: string
    }
  | { key: string; label: string; kind: 'number'; min?: number; max?: number; hint?: string }
  | { key: string; label: string; kind: 'checkbox'; hint?: string }
  | { key: 'images'; label: string; kind: 'images' }

const alignmentField: BlockField = {
  key: 'alignment',
  label: 'Alignment',
  kind: 'select',
  options: [
    { value: 'left', label: 'Left' },
    { value: 'center', label: 'Center' },
    { value: 'right', label: 'Right' },
  ],
}

const urlHint = 'Use https://…, a site path like /admissions, #anchor, mailto: or tel:.'

export const BLOCK_FIELDS: Record<SiteBlockType, BlockField[]> = {
  hero: [
    { key: 'heading', label: 'Heading', kind: 'text', maxLength: 160 },
    { key: 'subheading', label: 'Subheading', kind: 'textarea', maxLength: 400 },
    { key: 'primaryLabel', label: 'Primary button label', kind: 'text', maxLength: 60 },
    { key: 'primaryHref', label: 'Primary button link', kind: 'url', hint: urlHint },
    { key: 'secondaryLabel', label: 'Secondary button label', kind: 'text', maxLength: 60 },
    { key: 'secondaryHref', label: 'Secondary button link', kind: 'url', hint: urlHint },
    { key: 'imageUrl', label: 'Image', kind: 'image' },
    { key: 'imageAlt', label: 'Image description', kind: 'text', maxLength: 160 },
    {
      key: 'textColor',
      label: 'Hero text colour',
      kind: 'color',
      hint: 'Used for the hero text and secondary button over the image. Pick a colour that contrasts with your photo.',
    },
  ],
  richText: [
    { key: 'heading', label: 'Heading', kind: 'text', maxLength: 160 },
    { key: 'body', label: 'Body', kind: 'textarea', maxLength: 8000, hint: 'Separate paragraphs with a blank line.' },
    alignmentField,
  ],
  image: [
    { key: 'imageUrl', label: 'Image', kind: 'image' },
    { key: 'alt', label: 'Alternative text', kind: 'text', maxLength: 160 },
    { key: 'caption', label: 'Caption', kind: 'text', maxLength: 300 },
    alignmentField,
  ],
  imageText: [
    { key: 'heading', label: 'Heading', kind: 'text', maxLength: 160 },
    { key: 'body', label: 'Body', kind: 'textarea', maxLength: 5000 },
    { key: 'imageUrl', label: 'Image', kind: 'image' },
    { key: 'imageAlt', label: 'Image description', kind: 'text', maxLength: 160 },
    {
      key: 'imagePosition',
      label: 'Image position',
      kind: 'select',
      options: [
        { value: 'left', label: 'Left' },
        { value: 'right', label: 'Right' },
      ],
    },
  ],
  announcements: [
    { key: 'heading', label: 'Heading', kind: 'text', maxLength: 160 },
    {
      key: 'limit',
      label: 'Number of announcements',
      kind: 'number',
      min: 1,
      max: 6,
      hint: 'Between 1 and 6 published public announcements.',
    },
    { key: 'emptyText', label: 'Empty state text', kind: 'text', maxLength: 200 },
  ],
  admissions: [
    { key: 'heading', label: 'Heading', kind: 'text', maxLength: 160 },
    { key: 'body', label: 'Body', kind: 'textarea', maxLength: 1000 },
    { key: 'buttonLabel', label: 'Button label', kind: 'text', maxLength: 60 },
    { key: 'buttonHref', label: 'Button link', kind: 'url', hint: urlHint },
    {
      key: 'showForm',
      label: 'Show application form',
      kind: 'checkbox',
      hint: 'Visitors can submit an admissions application directly on this page.',
    },
  ],
  resultsChecker: [
    { key: 'heading', label: 'Heading', kind: 'text', maxLength: 160 },
    { key: 'body', label: 'Body', kind: 'textarea', maxLength: 400 },
    { key: 'buttonLabel', label: 'Button label', kind: 'text', maxLength: 60 },
  ],
  contact: [
    { key: 'heading', label: 'Heading', kind: 'text', maxLength: 160 },
    { key: 'body', label: 'Body', kind: 'textarea', maxLength: 500 },
    { key: 'email', label: 'Email', kind: 'email', hint: 'Leave blank to use the school contact email.' },
    { key: 'phone', label: 'Phone', kind: 'text', maxLength: 40 },
    { key: 'address', label: 'Address', kind: 'text', maxLength: 300 },
  ],
  cta: [
    { key: 'heading', label: 'Heading', kind: 'text', maxLength: 160 },
    { key: 'body', label: 'Body', kind: 'textarea', maxLength: 600 },
    { key: 'buttonLabel', label: 'Button label', kind: 'text', maxLength: 60 },
    { key: 'buttonHref', label: 'Button link', kind: 'url', hint: urlHint },
    { key: 'secondaryLabel', label: 'Secondary button label', kind: 'text', maxLength: 60 },
    { key: 'secondaryHref', label: 'Secondary button link', kind: 'url', hint: urlHint },
  ],
  loginButton: [
    { key: 'heading', label: 'Heading', kind: 'text', maxLength: 160 },
    { key: 'body', label: 'Body', kind: 'textarea', maxLength: 400 },
    { key: 'buttonLabel', label: 'Button label', kind: 'text', maxLength: 60 },
  ],
  gallery: [
    { key: 'heading', label: 'Heading', kind: 'text', maxLength: 160 },
    { key: 'body', label: 'Body', kind: 'textarea', maxLength: 400 },
    { key: 'images', label: 'Gallery images', kind: 'images' },
  ],
}

export function isSafeSiteUrl(value: string): boolean {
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
}

export function validateBlockFields(type: SiteBlockType, config: SiteBlockConfig): string[] {
  const issues: string[] = []
  for (const field of BLOCK_FIELDS[type]) {
    if (field.kind === 'images') {
      const images = config.images
      if (images !== undefined) {
        if (!Array.isArray(images)) {
          issues.push('Gallery images must be a list')
        } else {
          if (images.length > 12) issues.push('Add at most 12 gallery images')
          for (const item of images) {
            if (
              typeof item !== 'object' ||
              item === null ||
              typeof (item as { url?: unknown }).url !== 'string' ||
              !isSafeSiteUrl((item as { url: string }).url) ||
              (item as { url: string }).url.trim() === ''
            ) {
              issues.push('Every gallery image needs a valid image URL')
              break
            }
          }
        }
      }
      continue
    }

    const raw = config[field.key]
    if (raw === undefined || raw === null || raw === '') {
      if (field.kind === 'number' && raw !== undefined && raw !== null) {
        issues.push(`${field.label} must be a number`)
      }
      continue
    }
    if (field.kind === 'number') {
      if (typeof raw !== 'number' || !Number.isInteger(raw)) {
        issues.push(`${field.label} must be a whole number`)
      } else if (
        (field.min !== undefined && raw < field.min) ||
        (field.max !== undefined && raw > field.max)
      ) {
        issues.push(`${field.label} must be between ${field.min} and ${field.max}`)
      }
    } else if (field.kind === 'checkbox') {
      if (typeof raw !== 'boolean') issues.push(`${field.label} must be true or false`)
    } else if (field.kind === 'select') {
      if (!field.options.some((option) => option.value === raw)) {
        issues.push(`Choose a valid ${field.label.toLowerCase()}`)
      }
    } else if (typeof raw !== 'string') {
      issues.push(`${field.label} must be text`)
    } else {
      if (field.maxLength !== undefined && raw.length > field.maxLength) {
        issues.push(`${field.label} must be ${field.maxLength} characters or fewer`)
      }
      if (
        (field.kind === 'url' || field.kind === 'image') &&
        !isSafeSiteUrl(raw.trim())
      ) {
        issues.push(field.kind === 'image' ? `${field.label}: enter a valid image URL` : `${field.label}: ${urlHint}`)
      }
      if (field.kind === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.trim())) {
        issues.push(`${field.label} must be a valid email address`)
      }
      if (field.kind === 'color' && !/^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
        issues.push(`${field.label} must be a 6-digit hex colour like #FFFFFF`)
      }
    }
  }
  return issues
}

/** Strips unknown keys so strict backend config validation always accepts the payload. */
export function cleanBlockConfig(type: SiteBlockType, config: SiteBlockConfig): SiteBlockConfig {
  const allowed = new Set(BLOCK_FIELDS[type].map((field) => field.key))
  const cleaned: SiteBlockConfig = {}
  for (const [key, value] of Object.entries(config)) {
    if (!allowed.has(key)) continue
    if (value === undefined || value === null || value === '') continue
    if (Array.isArray(value)) {
      if (value.length > 0) cleaned[key] = value
    } else {
      cleaned[key] = value
    }
  }
  return cleaned
}
