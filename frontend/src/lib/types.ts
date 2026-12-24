export type MembershipRole = 'SCHOOL_ADMIN' | 'STAFF' | 'STUDENT'

export type AuthUser = {
  id: string
  username: string | null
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

export type SchoolSettings = {
  contactEmail?: string
  contactPhone?: string
  address?: string
  motto?: string
  logoUrl?: string
  primaryColor?: string
  secondaryColor?: string
  mgtEmails?: string[]
  [key: string]: unknown
}

export type SchoolDetail = {
  id: string
  name: string
  slug: string
  status: 'ACTIVE' | 'SUSPENDED'
  settings: SchoolSettings
  modules: Record<string, boolean>
  createdAt: string
  updatedAt: string
}

export type ModuleKey = 'results' | 'fees' | 'announcements' | 'admissions' | 'timetable' | 'website'

export type SignupInput = {
  name: string
  email: string
  password: string
  schoolName: string
  schoolSlug?: string
}

export type LoginInput = {
  email?: string
  identifier?: string
  schoolSlug?: string
  password: string
}

export type AcceptInviteInput = {
  token: string
  name: string
  password: string
}

export type SessionPayload = {
  user: AuthUser
  schools: SchoolSummary[]
  activeSchool: SchoolSummary | null
  onboardingRequired: boolean
  accessToken: string
  refreshToken: string
}

export type MePayload = {
  user: AuthUser
  schools: SchoolSummary[]
  activeSchool: SchoolSummary | null
  onboardingRequired: boolean
}

export type SlugAvailability =
  | { slug: string; available: true }
  | { slug: string; available: false; reason: 'invalid' | 'reserved' | 'taken' }

export type Term = {
  id: string
  sessionId: string
  name: string
  startDate: string | null
  endDate: string | null
  isCurrent: boolean
  createdAt: string
  updatedAt: string
  session?: { id: string; name: string }
}

export type AcademicSession = {
  id: string
  schoolId: string
  name: string
  startDate: string | null
  endDate: string | null
  createdAt: string
  updatedAt: string
  terms: Term[]
}

export type ClassSubject = {
  id: string
  subjectId: string
  subject: { id: string; name: string; code: string | null }
}

export type ClassArm = {
  id: string
  schoolId: string
  level: string
  arm: string
  createdAt: string
  updatedAt: string
  subjects: ClassSubject[]
}

export type Subject = {
  id: string
  schoolId: string
  name: string
  code: string | null
  createdAt: string
  updatedAt: string
}

export type Student = {
  id: string
  userId: string
  admissionNo: string
  name: string
  email: string | null
  username: string | null
  phone: string
  gender: 'MALE' | 'FEMALE' | 'OTHER' | null
  dob: string | null
  guardianName: string | null
  guardianPhone: string | null
  guardianEmail: string | null
  status: 'ACTIVE' | 'INACTIVE'
  mustChangePassword: boolean
  classArm: { id: string; level: string; arm: string; label: string }
  createdAt: string
}

export type ImportValidationRow = {
  rowNumber: number
  admissionNo: string
  name: string
  className: string
  classArmId: string | null
  gender: 'MALE' | 'FEMALE' | 'OTHER' | null
  dob: string | null
  phone: string
  guardianName: string | null
  guardianPhone: string | null
  guardianEmail: string | null
  errors: string[]
}

export type ImportValidationResult = {
  fileName: string
  fileSize: number
  summary: { totalRows: number; validRows: number; invalidRows: number }
  rows: ImportValidationRow[]
}

export type ImportCommitResult = {
  job: {
    id: string
    fileName: string
    fileSize: number
    status: string
    report: unknown
    createdAt: string
  }
  created: number
  students: Array<{ admissionNo: string; name: string; className: string; phone: string }>
}

export type StaffAssignment = {
  id: string
  classArm: { id: string; level: string; arm: string; label: string }
  subject: { id: string; name: string; code: string | null }
}

export type StaffProfile = {
  phone: string | null
  qualifications: string | null
}

export type StaffMember = {
  userId: string
  name: string
  email: string | null
  phone: string | null
  status: 'ACTIVE' | 'SUSPENDED'
  profile: StaffProfile | null
  assignments: StaffAssignment[]
}

export type StaffHomePayload = {
  userId: string
  name: string
  email: string | null
  phone: string | null
  profile: StaffProfile | null
  assignments: StaffAssignment[]
}

export type Invite = {
  id: string
  email: string
  role: MembershipRole
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED'
  expiresAt: string
  acceptedAt: string | null
  revokedAt: string | null
  createdAt: string
  invitedBy: { id: string; name: string } | null
}

export type InviteCreateResult = {
  invite: Invite
  devInviteUrl?: string
  devToken?: string
}

export type InvitePreview = {
  email: string
  role: MembershipRole
  school: { id: string; name: string; slug: string }
  expiresAt: string
}

export type ChannelLink = {
  id: string
  linkId: string
  channelId: string
  type: 'EMAIL' | 'SMS' | 'WHATSAPP'
  value: string
  relationship: 'SELF' | 'GUARDIAN'
  verifiedAt: string | null
  createdAt: string
}

export type ChannelAddResult = {
  channel: ChannelLink
  alreadyVerified: boolean
  verified: boolean
  devOtp?: string
}
