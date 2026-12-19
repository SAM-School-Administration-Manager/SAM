import { z } from 'zod'

export const slugAvailabilityQuerySchema = z.object({
  slug: z.string().trim().toLowerCase().min(1, 'Slug is required').max(60),
})

export type SlugAvailabilityQuery = z.infer<typeof slugAvailabilityQuerySchema>

const emailSchema = z.string().trim().toLowerCase().pipe(z.email())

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
        contactEmail: emailSchema.optional(),
        contactPhone: z.string().trim().max(30, 'Phone number is too long').optional(),
        address: z.string().trim().max(200, 'Address is too long').optional(),
        motto: z.string().trim().max(160, 'Motto is too long').optional(),
      })
      .partial()
      .optional(),
  })
  .refine((data) => data.name !== undefined || data.settings !== undefined, {
    message: 'Provide a name or settings to update',
    path: ['name'],
  })

export type UpdateSchoolInput = z.infer<typeof updateSchoolSchema>
