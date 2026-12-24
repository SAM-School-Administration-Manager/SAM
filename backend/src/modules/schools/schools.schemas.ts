import { z } from 'zod'

export const slugAvailabilityQuerySchema = z.object({
  slug: z.string().trim().toLowerCase().min(1, 'Slug is required').max(60),
})

export type SlugAvailabilityQuery = z.infer<typeof slugAvailabilityQuerySchema>

const emailSchema = z.string().trim().toLowerCase().pipe(z.email())

export const MODULE_KEYS = ['results', 'fees', 'announcements', 'admissions', 'timetable', 'website'] as const

export const schoolSettingsSchema = z
  .object({
    contactEmail: emailSchema.or(z.literal('')).optional(),
    contactPhone: z.string().trim().max(30, 'Phone number is too long').optional(),
    address: z.string().trim().max(200, 'Address is too long').optional(),
    motto: z.string().trim().max(160, 'Motto is too long').optional(),
    logoUrl: z.string().trim().max(500).url('Enter a valid logo URL').or(z.literal('')).optional(),
    primaryColor: z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/, 'Enter a valid hex colour like #181E4B')
      .or(z.literal(''))
      .optional(),
    secondaryColor: z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/, 'Enter a valid hex colour like #F1A501')
      .or(z.literal(''))
      .optional(),
    mgtEmails: z.array(emailSchema).max(20, 'Too many MGT email addresses').optional(),
  })
  .partial()

export const schoolModulesSchema = z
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
    settings: schoolSettingsSchema.optional(),
    modules: schoolModulesSchema.optional(),
  })
  .refine(
    (data) => data.name !== undefined || data.settings !== undefined || data.modules !== undefined,
    {
      message: 'Provide a name, settings or modules to update',
      path: ['name'],
    },
  )

export type UpdateSchoolInput = z.infer<typeof updateSchoolSchema>
