import type { MembershipRole, MembershipStatus, PlatformRole } from '@prisma/client'
import type { SchoolModules } from '../lib/schoolModules.js'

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
      schoolModules?: SchoolModules
      validatedQuery?: unknown
      rawBody?: Buffer
    }
  }
}

export {}
