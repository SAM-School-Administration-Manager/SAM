import { z } from 'zod'
import { SLUG_REGEX } from '../../lib/slug.js'

const emailSchema = z.string().trim().toLowerCase().pipe(z.email())

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')

const schoolSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    SLUG_REGEX,
    'School URL must be 3–40 characters: lowercase letters, numbers, or hyphens, starting and ending with a letter or number',
  )

export const signupSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100, 'Name is too long'),
  email: emailSchema,
  password: passwordSchema,
  schoolName: z
    .string()
    .trim()
    .min(2, 'School name must be at least 2 characters')
    .max(120, 'School name is too long'),
  schoolSlug: schoolSlugSchema.optional(),
})

export type SignupInput = z.infer<typeof signupSchema>

export const loginSchema = z
  .object({
    email: emailSchema.optional(),
    identifier: z.string().trim().min(1, 'Admission number is required').max(60).optional(),
    schoolSlug: schoolSlugSchema.optional(),
    password: z.string().min(1, 'Password is required').max(128),
  })
  .refine((data) => Boolean(data.email) || Boolean(data.identifier), {
    message: 'Enter your email address or admission number',
    path: ['email'],
  })
  .refine((data) => !(data.email && data.identifier), {
    message: 'Provide either an email address or an admission number, not both',
    path: ['identifier'],
  })
  .refine((data) => !data.identifier || Boolean(data.schoolSlug), {
    message: 'School URL is required for student login',
    path: ['schoolSlug'],
  })

export type LoginInput = z.infer<typeof loginSchema>

export const refreshSchema = z.object({
  refreshToken: z.string().trim().min(1, 'Refresh token is required'),
})

export type RefreshInput = z.infer<typeof refreshSchema>

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required').max(128),
    newPassword: passwordSchema,
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: 'New password must be different from your current password',
    path: ['newPassword'],
  })

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>

export const forgotPasswordSchema = z.object({
  email: emailSchema,
})

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(1, 'Reset token is required'),
  password: passwordSchema,
})

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>

export const acceptInviteSchema = z.object({
  token: z.string().trim().min(1, 'Invite token is required'),
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100, 'Name is too long'),
  password: passwordSchema,
})

export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>
