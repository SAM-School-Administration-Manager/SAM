export type MembershipRole = 'SCHOOL_ADMIN' | 'STAFF' | 'STUDENT'

export type AuthUser = {
  id: string
  email: string | null
  phone: string | null
  name: string
  platformRole: 'PLATFORM_ADMIN' | null
  mustChangePassword: boolean
}

export type SchoolSummary = {
  id: string
  name: string
  slug: string
  role: MembershipRole
}

export type SchoolDetail = {
  id: string
  name: string
  slug: string
  status: 'ACTIVE' | 'SUSPENDED'
  settings: {
    contactEmail?: string
    contactPhone?: string
    address?: string
    motto?: string
    [key: string]: unknown
  }
  modules: Record<string, boolean>
  createdAt: string
  updatedAt: string
}

export type SignupInput = {
  name: string
  email: string
  password: string
  schoolName: string
  schoolSlug?: string
}

export type LoginInput = {
  email: string
  password: string
}

export type SessionPayload = {
  user: AuthUser
  schools: SchoolSummary[]
  activeSchool: SchoolSummary | null
  accessToken: string
  refreshToken: string
}

export type MePayload = {
  user: AuthUser
  schools: SchoolSummary[]
  activeSchool: SchoolSummary | null
}

export type SlugAvailability =
  | { slug: string; available: true }
  | { slug: string; available: false; reason: 'invalid' | 'reserved' | 'taken' }
