import { z } from 'zod'
import { SITE_BLOCK_TYPES } from './site.blocks.js'

export const PAGE_SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/

const pageSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Page URL slug is required')
  .max(60, 'Page URL slug is too long')
  .regex(PAGE_SLUG_REGEX, 'Use lowercase letters, numbers and hyphens')

const nullableTrimmedString = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional()

export const createSitePageSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Page title is required')
    .max(120, 'Page title is too long'),
  slug: pageSlugSchema.optional(),
  seoTitle: nullableTrimmedString(160),
  seoDescription: nullableTrimmedString(320),
  isHome: z.boolean().optional(),
})

export type CreateSitePageInput = z.infer<typeof createSitePageSchema>

export const updateSitePageSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Page title is required')
      .max(120, 'Page title is too long')
      .optional(),
    slug: pageSlugSchema.optional(),
    seoTitle: nullableTrimmedString(160),
    seoDescription: nullableTrimmedString(320),
    status: z.enum(['DRAFT', 'PUBLISHED']).optional(),
    isHome: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update',
  })

export type UpdateSitePageInput = z.infer<typeof updateSitePageSchema>

export const createSiteBlockSchema = z.object({
  type: z.enum(SITE_BLOCK_TYPES),
  config: z.unknown().optional(),
  visible: z.boolean().optional(),
})

export type CreateSiteBlockInput = z.infer<typeof createSiteBlockSchema>

export const updateSiteBlockSchema = z
  .object({
    config: z.unknown().optional(),
    visible: z.boolean().optional(),
    order: z.number().int().min(0).max(200).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update',
  })

export type UpdateSiteBlockInput = z.infer<typeof updateSiteBlockSchema>

export const reorderSiteBlocksSchema = z.object({
  blockIds: z
    .array(z.string().trim().min(1).max(60))
    .min(1, 'Provide the ordered block ids')
    .max(200, 'Too many blocks'),
})

export type ReorderSiteBlocksInput = z.infer<typeof reorderSiteBlocksSchema>

export const addDomainSchema = z.object({
  hostname: z
    .string()
    .trim()
    .min(3, 'Enter a domain name')
    .max(253, 'Domain name is too long')
    .transform((value) => value.toLowerCase().replace(/\.+$/g, ''))
    .refine(
      (value) =>
        /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(value),
      'Enter a valid domain name like www.yourschool.edu.ng',
    ),
})

export type AddDomainInput = z.infer<typeof addDomainSchema>

export const publicSchoolQuerySchema = z.object({
  host: z.string().trim().max(300).optional(),
})

export type PublicSchoolQuery = z.infer<typeof publicSchoolQuerySchema>

export const publicAnnouncementsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(20).default(6),
})

export type PublicAnnouncementsQuery = z.infer<typeof publicAnnouncementsQuerySchema>
