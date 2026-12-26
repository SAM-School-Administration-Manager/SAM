import { z } from 'zod'

export const channelTypeSchema = z.enum(['EMAIL', 'SMS', 'WHATSAPP'])

export const addChannelSchema = z.object({
  type: channelTypeSchema,
  value: z.string().trim().min(1, 'Channel value is required').max(120, 'Channel value is too long'),
  relationship: z.string().trim().min(1).max(40).optional(),
})

export type AddChannelInput = z.infer<typeof addChannelSchema>

export const verifyChannelSchema = z.object({
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit verification code'),
})

export type VerifyChannelInput = z.infer<typeof verifyChannelSchema>
