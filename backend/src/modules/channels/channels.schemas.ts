import { z } from 'zod'

export const addChannelSchema = z.object({
  type: z.enum(['EMAIL', 'SMS', 'WHATSAPP']),
  value: z.string().trim().min(1, 'Enter an email address or phone number').max(200, 'Value is too long'),
})

export const verifyChannelSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit verification code'),
})

export type AddChannelInput = z.infer<typeof addChannelSchema>
export type VerifyChannelInput = z.infer<typeof verifyChannelSchema>
