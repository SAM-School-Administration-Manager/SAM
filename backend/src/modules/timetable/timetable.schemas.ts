import { z } from 'zod'

/** Day numbering used across the timetable API: 1 = Monday … 7 = Sunday. */
export const DAYS_OF_WEEK = [
  { value: 1, name: 'Monday' },
  { value: 2, name: 'Tuesday' },
  { value: 3, name: 'Wednesday' },
  { value: 4, name: 'Thursday' },
  { value: 5, name: 'Friday' },
  { value: 6, name: 'Saturday' },
  { value: 7, name: 'Sunday' },
] as const

export const dayOfWeekSchema = z.number().int().min(1).max(7)
export const timeSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM 24-hour time format')

export const periodInputSchema = z.object({
  id: z.string().trim().min(1).optional(),
  label: z.string().trim().min(1, 'Period label is required').max(40, 'Period label is too long'),
  startTime: timeSchema,
  endTime: timeSchema,
  order: z.number().int().min(0).max(11),
})

export const replacePeriodsSchema = z.object({
  periods: z
    .array(periodInputSchema)
    .min(1, 'Add at least one period')
    .max(12, 'A school can have at most 12 periods per day'),
})

export type ReplacePeriodsInput = z.infer<typeof replacePeriodsSchema>

export const slotInputSchema = z.object({
  dayOfWeek: dayOfWeekSchema,
  periodId: z.string().trim().min(1),
  subjectId: z.string().trim().min(1),
  staffId: z.string().trim().min(1).nullable().optional(),
})

export const replaceSlotsSchema = z.object({
  slots: z.array(slotInputSchema).max(84, 'Too many slots for one class'),
})

export type ReplaceSlotsInput = z.infer<typeof replaceSlotsSchema>
