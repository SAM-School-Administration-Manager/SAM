import type { MembershipRole, MembershipStatus, PlatformRole } from '@prisma/client'

declare global {
  namespace Express {
    interface Request {
      authUser?: {
        id: string
        username?: string | null
        email: string | null
        phone: string | null
        name: string
        platformRole: PlatformRole | null
        mustChangePassword: boolean
      }
      membership?: {
        id: string
        schoolId: string
        role: MembershipRole
        status: MembershipStatus
      }
      validatedQuery?: unknown
    }
  }
}

export {}
