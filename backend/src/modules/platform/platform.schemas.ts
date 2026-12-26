import { z } from 'zod'
import { SLUG_REGEX } from '../../lib/slug.js'
import { passwordSchema } from '../auth/auth.schemas.js'
import { moduleTogglesSchema } from '../schools/schools.schemas.js'

const emailSchema = z.string().trim().toLowerCase().pipe(z.email())
const idSchema = z.string().trim().min(1, 'Required')

const pageSchema = z.coerce.number().int().min(1).default(1)
const pageSizeSchema = z.coerce.number().int().min(1).max(100).default(20)

export const listPlatformSchoolsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  page: pageSchema,
  pageSize: pageSizeSchema,
})

export type ListPlatformSchoolsQuery = z.infer<typeof listPlatformSchoolsQuerySchema>

export const createPlatformSchoolSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'School name must be at least 2 characters')
    .max(120, 'School name is too long'),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      SLUG_REGEX,
      'School URL must be 3–40 characters: lowercase letters, numbers, or hyphens, starting and ending with a letter or number',
    )
    .optional(),
  adminName: z
    .string()
    .trim()
    .min(2, 'Admin name must be at least 2 characters')
    .max(100, 'Admin name is too long'),
  adminEmail: emailSchema,
  adminPassword: passwordSchema.optional(),
  planCode: z.string().trim().min(1).max(60).optional(),
})

export type CreatePlatformSchoolInput = z.infer<typeof createPlatformSchoolSchema>

export const suspendSchoolSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(2, 'Provide a reason for suspending this school')
    .max(500, 'Reason is too long'),
})

export type SuspendSchoolInput = z.infer<typeof suspendSchoolSchema>

export const activateSchoolSchema = z.preprocess(
  (value) => value ?? {},
  z.object({
    reason: z.string().trim().max(500, 'Reason is too long').optional(),
  }),
)

export type ActivateSchoolInput = z.infer<typeof activateSchoolSchema>

const nonEmptyModuleToggles = moduleTogglesSchema.refine(
  (value) => Object.values(value).some((entry) => entry !== undefined),
  { message: 'Provide at least one module toggle' },
)

export const updateSchoolModulesSchema = z.object({
  modules: nonEmptyModuleToggles,
})

export type UpdateSchoolModulesInput = z.infer<typeof updateSchoolModulesSchema>

export const putModuleDefaultsSchema = z.preprocess(
  (value) => {
    if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      'modules' in (value as Record<string, unknown>)
    ) {
      return value
    }
    return { modules: value }
  },
  z.object({ modules: nonEmptyModuleToggles }),
)

export type PutModuleDefaultsInput = z.infer<typeof putModuleDefaultsSchema>

export const listPlatformAuditLogsQuerySchema = z.object({
  schoolId: idSchema.optional(),
  action: z.string().trim().max(120).optional(),
  page: pageSchema,
  pageSize: pageSizeSchema,
})

export type ListPlatformAuditLogsQuery = z.infer<
  typeof listPlatformAuditLogsQuerySchema
>

export const listPlatformBillingInvoicesQuerySchema = z.object({
  status: z.enum(['OPEN', 'PAID', 'VOID', 'UNCOLLECTIBLE']).optional(),
  schoolId: idSchema.optional(),
  page: pageSchema,
  pageSize: pageSizeSchema,
})

export type ListPlatformBillingInvoicesQuery = z.infer<
  typeof listPlatformBillingInvoicesQuerySchema
>
