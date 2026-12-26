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

export type SchoolModules = {
  results: boolean
  fees: boolean
  announcements: boolean
  admissions: boolean
  timetable: boolean
  website: boolean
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
  modules: SchoolModules
  createdAt: string
  updatedAt: string
}

export type Term = {
  id: string
  schoolId: string
  sessionId: string
  name: string
  startsAt: string | null
  endsAt: string | null
  isCurrent: boolean
  session?: { id: string; name: string }
}

export type AcademicSession = {
  id: string
  schoolId: string
  name: string
  startsAt: string | null
  endsAt: string | null
  terms: Term[]
}

export type ClassArm = {
  id: string
  schoolId: string
  level: string
  arm: string
  createdAt: string
  updatedAt: string
}

export type Subject = {
  id: string
  schoolId: string
  name: string
  code: string | null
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

export type OnboardingState = {
  required: boolean
  mustChangePassword: boolean
  requiresChannel: boolean
  hasVerifiedChannel: boolean
}

export type SessionPayload = {
  user: AuthUser
  schools: SchoolSummary[]
  activeSchool: SchoolSummary | null
  onboarding: OnboardingState
  accessToken: string
  refreshToken: string
}

export type MePayload = {
  user: AuthUser
  schools: SchoolSummary[]
  activeSchool: SchoolSummary | null
  onboarding: OnboardingState
}

export type StudentLoginInput = {
  schoolSlug: string
  admissionNumber: string
  password: string
}

export type PasswordRecipeField =
  | 'admissionNo'
  | 'fullName'
  | 'phone'
  | 'dateOfBirth'
  | 'gender'
  | 'guardianName'
  | 'guardianPhone'

export type Student = {
  id: string
  userId: string
  admissionNo: string
  fullName: string
  email: string | null
  phone: string | null
  gender: string | null
  dateOfBirth: string | null
  guardianName: string | null
  guardianPhone: string | null
  status: 'ACTIVE' | 'INACTIVE'
  classArmId: string | null
  classArm: { id: string; level: string; arm: string } | null
  classLabel: string | null
  importJobId: string | null
  createdAt: string
  updatedAt: string
}

export type ImportRowIssue = { field: string; message: string }

export type ValidatedImportRow = {
  rowNumber: number
  admissionNo: string
  fullName: string
  className: string
  classArmId: string | null
  classLabel: string | null
  phone: string | null
  gender: string | null
  dateOfBirth: string | null
  guardianName: string | null
  guardianPhone: string | null
  valid: boolean
  errors: ImportRowIssue[]
}

export type ImportValidation = {
  rows: ValidatedImportRow[]
  summary: { total: number; valid: number; invalid: number }
}

export type CredentialRow = {
  studentId: string
  admissionNo: string
  fullName: string
  classLabel: string | null
  phone: string | null
  initialPassword: string
  status?: 'ACTIVE' | 'INACTIVE'
}

export type StaffMember = {
  id: string
  userId: string
  name: string
  email: string
  phone: string | null
  status: 'ACTIVE' | 'SUSPENDED'
  membershipStatus: 'ACTIVE' | 'SUSPENDED'
  joinedAt: string
  assignmentCount: number
}

export type InviteStatus = 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED'

export type StaffInvite = {
  id: string
  email: string
  role: MembershipRole
  status: InviteStatus
  expiresAt: string
  acceptedAt: string | null
  revokedAt: string | null
  resendCount: number
  createdAt: string
}

export type InviteCreatedResult = {
  invite: StaffInvite
  inviteUrl?: string
  devToken?: string
}

export type InvitePreview = {
  email: string
  role: MembershipRole
  expiresAt: string
  school: { id: string; name: string; slug: string }
}

export type InviteAcceptResult = SessionPayload & {
  school: { id: string; name: string; slug: string; role: MembershipRole }
}

export type TeachingAssignment = {
  id: string
  staffUserId: string
  staffName: string
  staffEmail: string
  classArmId: string
  classLabel: string
  subjectId: string
  subjectName: string
  subjectCode: string | null
  createdAt: string
}

export type ChannelType = 'EMAIL' | 'SMS' | 'WHATSAPP'

export type Channel = {
  id: string
  type: ChannelType
  value: string
  relationship: string
  verified: boolean
  verifiedAt: string | null
  createdAt: string
}

export type ChannelAddResult = {
  channel: Channel
  verified?: boolean
  otpSent: boolean
  devOtp?: string
}

export type ChannelOtpResult = {
  channel: Channel
  otpSent: boolean
  devOtp?: string
}

export type SlugAvailability =
  | { slug: string; available: true }
  | { slug: string; available: false; reason: 'invalid' | 'reserved' | 'taken' }
