import { z } from 'zod'

export const slugAvailabilityQuerySchema = z.object({
  slug: z.string().trim().toLowerCase().min(1, 'Slug is required').max(60),
})

export type SlugAvailabilityQuery = z.infer<typeof slugAvailabilityQuerySchema>

const emailSchema = z.string().trim().toLowerCase().pipe(z.email())
const emailOrEmptySchema = z.union([z.literal(''), emailSchema])

const urlOrEmptySchema = z
  .string()
  .trim()
  .max(500, 'URL is too long')
  .refine((value) => {
    if (value === '') return true
    try {
      const url = new URL(value)
      return url.protocol === 'http:' || url.protocol === 'https:'
    } catch {
      return false
    }
  }, 'Enter a valid http(s) URL')

const colorSchema = z
  .string()
  .trim()
  .refine(
    (value) => value === '' || /^#[0-9a-fA-F]{6}$/.test(value),
    'Use a 6-digit hex colour like #0F766E',
  )

export const MODULE_KEYS = [
  'results',
  'fees',
  'announcements',
  'admissions',
  'timetable',
  'website',
] as const

export const moduleTogglesSchema = z
  .object({
    results: z.boolean().optional(),
    fees: z.boolean().optional(),
    announcements: z.boolean().optional(),
    admissions: z.boolean().optional(),
    timetable: z.boolean().optional(),
    website: z.boolean().optional(),
  })
  .partial()

export const updateSchoolSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'School name must be at least 2 characters')
      .max(120, 'School name is too long')
      .optional(),
    settings: z
      .object({
        contactEmail: emailOrEmptySchema.optional(),
        contactPhone: z.string().trim().max(30, 'Phone number is too long').optional(),
        address: z.string().trim().max(200, 'Address is too long').optional(),
        motto: z.string().trim().max(160, 'Motto is too long').optional(),
        logoUrl: urlOrEmptySchema.optional(),
        primaryColor: colorSchema.optional(),
        secondaryColor: colorSchema.optional(),
        mgtEmails: z.array(emailSchema).max(10, 'Add at most 10 MGT emails').optional(),
        resultsFeeGating: z.boolean().optional(),
        paystackSubaccountCode: z
          .string()
          .trim()
          .max(100, 'Subaccount code is too long')
          .refine(
            (value) => value === '' || /^[A-Za-z0-9_-]+$/.test(value),
            'Subaccount code may only contain letters, numbers, underscores and hyphens',
          )
          .optional(),
        paystackSubaccountName: z
          .string()
          .trim()
          .max(120, 'Subaccount name is too long')
          .optional(),
        paystackBankName: z.string().trim().max(120, 'Bank name is too long').optional(),
        paystackAccountNumber: z
          .string()
          .trim()
          .max(30, 'Account number is too long')
          .refine(
            (value) => value === '' || /^[0-9+\-\s]+$/.test(value),
            'Account number contains invalid characters',
          )
          .optional(),
      })
      .partial()
      .optional(),
    modules: moduleTogglesSchema.optional(),
  })
  .refine(
    (data) => data.name !== undefined || data.settings !== undefined || data.modules !== undefined,
    {
      message: 'Provide a name, settings or modules to update',
      path: ['name'],
    },
  )

export type UpdateSchoolInput = z.infer<typeof updateSchoolSchema>
