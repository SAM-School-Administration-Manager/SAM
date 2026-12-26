import type { MembershipRole, MembershipStatus, PlatformRole } from '@prisma/client'

declare global {
  namespace Express {
    interface Request {
      requestId?: string
      authUser?: {
        id: string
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
      rawBody?: Buffer
    }
  }
}

export {}
