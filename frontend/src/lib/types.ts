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
  modules: SchoolModules
}

export type SchoolModules = {
  results: boolean
  sessionsFees: boolean
  announcements: boolean
  admissions: boolean
  timetable: boolean
  website: boolean
}

export type PaidModuleKey = 'results' | 'sessionsFees' | 'announcements' | 'admissions'

export type SchoolModuleAccess = {
  key: PaidModuleKey
  name: string
  description: string
  enabled: boolean
  status: 'ACTIVE' | 'INACTIVE' | 'EXPIRED'
  source: 'PAID' | 'COMP' | null
  startsAt: string | null
  endsAt: string | null
  revokedAt: string | null
  note: string | null
}

export type SchoolModulesOverview = {
  core: {
    key: 'website'
    name: string
    description: string
    enabled: true
  }
  modules: SchoolModuleAccess[]
  activation: {
    available: false
    note: string
  }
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
  resultsFeeGating?: boolean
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
  type: 'MAIN' | 'LESSON'
  feesEnabled: boolean
  startsAt: string | null
  endsAt: string | null
  terms: Term[]
  _count?: { studentEnrollments: number }
}

export type ClassArm = {
  id: string
  schoolId: string
  sessionId: string
  level: string
  arm: string
  session?: { id: string; name: string; type: 'MAIN' | 'LESSON' }
  createdAt: string
  updatedAt: string
}

export type Subject = {
  id: string
  schoolId: string
  sessionId: string
  name: string
  code: string | null
  session?: { id: string; name: string; type: 'MAIN' | 'LESSON' }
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

export type StudentEnrollment = {
  id: string
  sessionId: string
  session: { id: string; name: string; type: 'MAIN' | 'LESSON'; feesEnabled: boolean }
  classArmId: string
  classArm: { id: string; level: string; arm: string }
  classLabel: string | null
  createdAt: string
  updatedAt: string
}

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
  enrollments: StudentEnrollment[]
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
  email: string
  phone: string | null
  gender: string | null
  dateOfBirth: string | null
  guardianName: string | null
  guardianPhone: string | null
  existingStudentId: string | null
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

export type AnnouncementScope = 'SCHOOL' | 'CLASS' | 'STAFF'
export type AnnouncementStatus = 'DRAFT' | 'PUBLISHED'

export type AnnouncementDeliveryCounts = {
  queued: number
  sent: number
  failed: number
  total: number
}

export type AnnouncementAuthor = {
  id: string
  name: string
  email: string | null
}

export type AnnouncementClassArm = {
  id: string
  level: string
  arm: string
  label: string
}

export type Announcement = {
  id: string
  schoolId: string
  authorId: string
  author: AnnouncementAuthor
  authorName: string
  authorEmail: string | null
  scope: AnnouncementScope
  sessionId: string | null
  session: { id: string; name: string; type: 'MAIN' | 'LESSON' } | null
  classArmId: string | null
  classArm: AnnouncementClassArm | null
  classLabel: string | null
  subject: string | null
  title: string
  body: string
  attachments: unknown[] | null
  status: AnnouncementStatus
  publishedAt: string | null
  isPublic: boolean
  createdAt: string
  updatedAt: string
  delivery?: AnnouncementDeliveryCounts
}

export type AnnouncementFeedItem = Announcement & {
  notificationId: string | null
  read: boolean
  readAt: string | null
}

export type Pagination = {
  page: number
  pageSize: number
  total: number
  totalPages: number
}

export type AnnouncementFeedResponse = {
  announcements: AnnouncementFeedItem[]
  pagination: Pagination
}

export type AnnouncementListResponse = {
  announcements: Announcement[]
  pagination: Pagination
}

export type AssignedClass = {
  id: string
  sessionId: string
  session?: { id: string; name: string; type: 'MAIN' | 'LESSON' }
  level: string
  arm: string
  label: string
}

export type OutboxFailure = {
  id: string
  recipient: string
  provider: ChannelType
  kind: string
  status: 'QUEUED' | 'SENT' | 'FAILED'
  attempts: number
  maxAttempts: number
  lastError: string | null
  nextAttemptAt: string | null
  sentAt: string | null
  createdAt: string
  updatedAt: string
  recipientUserId: string | null
  channelId: string | null
}

export type AnnouncementDeliveryReport = {
  announcementId: string
  title: string
  status: AnnouncementStatus
  publishedAt: string | null
  counts: AnnouncementDeliveryCounts
  notificationCount: number
  failures: OutboxFailure[]
}

export type Notification = {
  id: string
  schoolId: string
  announcementId: string | null
  type: string
  title: string
  body: string
  link: string | null
  read: boolean
  readAt: string | null
  createdAt: string
}

export type NotificationListResponse = {
  notifications: Notification[]
  unreadCount: number
  pagination: Pagination
}

export type NotificationMarkReadResult = {
  notification: Notification
  unreadCount: number
}

export type NotificationMarkAllReadResult = {
  updated: number
  unreadCount: number
}

export type NotificationSettings = {
  mgtEmails: string[]
  source: 'setting' | 'school'
  fallbackMgtEmails: string[]
}

export type SlugAvailability =
  | { slug: string; available: true }
  | { slug: string; available: false; reason: 'invalid' | 'reserved' | 'taken' }

export type GradeBand = {
  id?: string
  min: number
  max: number
  letter: string
  remark?: string | null
  order?: number
}

export type GradingScheme = {
  id: string
  name: string | null
  isActive: boolean
  bands: GradeBand[]
  updatedAt: string
}

export type AssessmentComponent = {
  id: string
  name: string
  maxScore: number
  order: number
}

export type ResultPublicationStatus = 'DRAFT' | 'REVIEW' | 'PUBLISHED'

export type ResultPublication = {
  id: string
  classArmId: string
  termId: string
  status: ResultPublicationStatus
  publishedById: string | null
  publishedAt: string | null
  createdAt: string
  updatedAt: string
}

export type ResultSummarySubjectComponent = {
  componentId: string
  name: string
  maxScore: number
  value: number | null
}

export type ResultSummarySubject = {
  subjectId: string
  subjectName: string
  components: ResultSummarySubjectComponent[]
  total: number
  grade: string | null
  remark: string | null
}

export type ReportCard = {
  school: {
    id: string
    name: string
    slug: string
    logoUrl: string | null
    motto: string | null
    address: string | null
    primaryColor: string | null
    secondaryColor: string | null
  }
  student: {
    id: string
    admissionNo: string
    fullName: string
    classArmId: string | null
    classLabel: string | null
  }
  classArm: {
    id: string
    level: string
    arm: string
    label: string
  }
  term: {
    id: string
    name: string
    sessionId: string
    sessionName: string
    startsAt: string | null
    endsAt: string | null
  }
  summary: {
    id: string
    total: number
    average: number
    grade: string | null
    position: number
    subjectCount: number
    subjects: ResultSummarySubject[]
    attendancePresent: number | null
    attendanceTotal: number | null
    classTeacherRemark: string | null
    principalRemark: string | null
    nextTermStartsAt: string | null
    createdAt: string
    updatedAt: string
  }
  publication: {
    status: ResultPublicationStatus
    publishedAt: string | null
    publishedById: string | null
  } | null
}

export type ScoreGrid = {
  classArm: { id: string; level: string; arm: string; label: string }
  subject: { id: string; name: string; code: string | null }
  term: { id: string; name: string; sessionId: string; sessionName: string }
  students: Array<{ id: string; admissionNo: string; fullName: string }>
  components: AssessmentComponent[]
  scores: Array<{
    studentId: string
    componentId: string
    value: number
    enteredBy: string
    updatedAt: string
  }>
  publication: ResultPublication | null
  locked: boolean
}

export type StaffAssignment = {
  id: string
  classArmId: string
  classLabel: string
  subjectId: string
  subjectName: string
  subjectCode: string | null
}

export type BroadsheetStudent = {
  studentId: string
  admissionNo: string
  fullName: string
  subjects: ResultSummarySubject[]
  total: number
  average: number
  grade: string | null
  position: number
  subjectCount: number
  summary: {
    id: string
    attendancePresent: number | null
    attendanceTotal: number | null
    classTeacherRemark: string | null
    principalRemark: string | null
    nextTermStartsAt: string | null
    updatedAt: string
  } | null
}

export type Broadsheet = {
  classArm: { id: string; level: string; arm: string; label: string }
  term: { id: string; name: string; sessionId: string; sessionName: string }
  components: AssessmentComponent[]
  subjects: Array<{ id: string; name: string; code?: string | null }>
  publication: ResultPublication | null
  students: BroadsheetStudent[]
}

export type PublishedTerm = {
  termId: string
  termName: string
  sessionId: string
  sessionName: string
  isCurrent: boolean
  classArmId: string
  classLabel: string
  summaryId: string
  publishedAt: string | null
  startsAt: string | null
  endsAt: string | null
}

export type StudentTermsResponse = {
  terms: PublishedTerm[]
  currentTerm: {
    id: string
    name: string
    sessionId: string
    sessionName: string
    startsAt: string | null
    endsAt: string | null
  } | null
}

export type FeeScheduleStatus = 'DRAFT' | 'PUBLISHED'

export type FeeSchedule = {
  id: string
  schoolId: string
  termId: string
  classArmId: string
  amount: number
  status: FeeScheduleStatus
  publishedAt: string | null
  publishedById: string | null
  publishedBy: { id: string; name: string } | null
  term: {
    id: string
    name: string
    startsAt: string | null
    endsAt: string | null
    isCurrent: boolean
    sessionId: string
    sessionName: string
    sessionType: 'MAIN' | 'LESSON'
    feesEnabled: boolean
  }
  classArm: { id: string; level: string; arm: string; label: string }
  classLabel: string
  createdAt: string
  updatedAt: string
}

export type FeeScheduleListResponse = {
  schedules: FeeSchedule[]
}

export type FeeRrrStatus = 'ACTIVE' | 'PAID' | 'EXPIRED' | 'CANCELLED' | 'REPLACED'

export type FeeRrr = {
  id: string
  schoolId: string
  studentId: string
  studentTermFeeId: string
  rrr: string
  orderId: string
  amount: number
  status: FeeRrrStatus
  provider: string
  slipToken: string
  slipPath: string
  slipUrl: string
  expiresAt: string | null
  lastCheckedAt: string | null
  paidAt: string | null
  createdAt: string
  updatedAt: string
}

export type FeePayment = {
  id: string
  schoolId: string
  studentId: string
  studentTermFeeId: string
  feeRrrId: string
  rrr: string
  amount: number
  status: 'SUCCESS'
  receiptNo: string
  paidAt: string
  createdAt: string
  updatedAt: string
}

export type StudentTermFee = {
  id: string
  schoolId: string
  studentId: string
  termId: string
  classArmId: string
  scheduleId: string
  amount: number
  paid: number
  outstanding: number
  status: 'UNPAID' | 'PAID'
  student: {
    id: string
    userId: string
    admissionNo: string
    fullName: string
    email: string | null
    phone: string | null
    status: string
  }
  term: {
    id: string
    name: string
    startsAt: string | null
    endsAt: string | null
    isCurrent: boolean
    sessionId: string
    sessionName: string
    sessionType: 'MAIN' | 'LESSON'
    feesEnabled: boolean
  }
  classArm: { id: string; level: string; arm: string; label: string }
  classLabel: string
  schedule: { id: string; amount: number; status: FeeScheduleStatus }
  rrr: FeeRrr | null
  rrrs: FeeRrr[]
  payments: FeePayment[]
  createdAt: string | null
  updatedAt: string | null
}

export type StudentFeeListResponse = {
  studentFees: StudentTermFee[]
  pagination: Pagination
}

export type FeesSummary = {
  counts: {
    total: number
    paid: number
    unpaid: number
  }
  totals: {
    billed: number
    collected: number
    outstanding: number
  }
}

export type FeeRrrRequestResponse = {
  rrr: FeeRrr
  termFee: StudentTermFee
  reused: boolean
}

export type FeePaymentResult = {
  rrr: FeeRrr
  payment: FeePayment
  alreadyProcessed: boolean
}

export type FeePaymentListItem = FeePayment & {
  student: { id: string; admissionNo: string; fullName: string }
  term: { id: string; name: string; sessionId: string; sessionName: string }
  classArm: { id: string; level: string; arm: string; label: string }
  classLabel: string
  provider: string
}

export type FeePaymentsListResponse = {
  payments: FeePaymentListItem[]
  pagination: Pagination
}

export type StudentFeesPayment = FeePayment & {
  termId: string
  termName: string
  sessionId: string
  sessionName: string
  classLabel: string
}

export type StudentFeesResponse = {
  student: {
    id: string
    admissionNo: string
    fullName: string
    email: string | null
    phone: string | null
  }
  enrollments: Array<{
    id: string
    sessionId: string
    session: { id: string; name: string; type: 'MAIN' | 'LESSON'; feesEnabled: boolean }
    classArmId: string
    classArm: { id: string; level: string; arm: string }
    classLabel: string
  }>
  termFees: StudentTermFee[]
  summary: {
    totalTerms: number
    paidTerms: number
    unpaidTerms: number
    totals: { billed: number; paid: number; outstanding: number }
  }
  payments: StudentFeesPayment[]
}

export type PaymentReceipt = {
  receiptNo: string
  issuedAt: string
  payment: FeePayment & { provider: string }
  student: {
    id: string
    admissionNo: string
    fullName: string
    email: string | null
  }
  term: {
    id: string
    name: string
    sessionId: string
    sessionName: string
  }
  classArm: {
    id: string
    level: string
    arm: string
    label: string
  }
  school: {
    id: string
    name: string
    slug: string
    logoUrl: string | null
    address: string | null
    motto: string | null
  }
}

export type RemitaSettings = {
  mode: 'MOCK' | 'LIVE'
  configured: boolean
  updatedAt: string | null
}

export type PublicFeesConfig = {
  enabled: boolean
  school: { name: string; slug: string }
  sessions: Array<{
    id: string
    name: string
    type: 'MAIN' | 'LESSON'
    terms: Array<{
      id: string
      name: string
      isCurrent: boolean
      startsAt: string | null
      endsAt: string | null
    }>
  }>
}

export type PublicFeeSlip = {
  slipToken: string
  slipUrl: string
  rrr: string
  amount: number
  status: FeeRrrStatus
  provider: string
  mock: boolean
  expiresAt: string | null
  paidAt: string | null
  createdAt: string
  canMockPay: boolean
  school: {
    id: string
    name: string
    slug: string
    logoUrl: string | null
    address: string | null
    motto: string | null
    primaryColor?: string
    secondaryColor?: string
  }
  student: { fullName: string; admissionNo: string }
  session: { id: string; name: string; type: 'MAIN' | 'LESSON' }
  term: { id: string; name: string; startsAt: string | null; endsAt: string | null }
  classArm: { id: string; label: string }
  payment: { receiptNo: string; amount: number; paidAt: string } | null
}

export type SiteBlockType =
  | 'hero'
  | 'richText'
  | 'image'
  | 'imageText'
  | 'announcements'
  | 'admissions'
  | 'resultsChecker'
  | 'contact'
  | 'cta'
  | 'loginButton'
  | 'gallery'

export type SiteBlockConfig = Record<string, unknown>
export type SitePageStatus = 'DRAFT' | 'PUBLISHED'

export type SitePage = {
  id: string
  schoolId: string
  slug: string
  title: string
  status: SitePageStatus
  isHome: boolean
  seoTitle: string | null
  seoDescription: string | null
  blocksCount: number
  createdAt: string
  updatedAt: string
}

export type SiteBlock = {
  id: string
  pageId: string
  type: SiteBlockType
  order: number
  config: SiteBlockConfig
  visible: boolean
  createdAt: string
  updatedAt: string
}

export type SitePageDetailResponse = {
  page: SitePage
  blocks: SiteBlock[]
}

export type PublicSiteBlock = {
  id: string
  type: SiteBlockType
  order: number
  config: SiteBlockConfig
}

export type PublicSchoolTheme = {
  logoUrl: string | null
  primaryColor: string
  secondaryColor: string
}

export type PublicSchoolSettings = {
  logoUrl: string | null
  primaryColor: string
  secondaryColor: string
  contactEmail: string | null
  contactPhone: string | null
  address: string | null
  motto: string | null
}

export type PublicSchoolProfile = {
  id: string
  name: string
  slug: string
  theme: PublicSchoolTheme
  settings: PublicSchoolSettings
  modules: SchoolModules
}

export type PublicNavigationItem = {
  id: string
  slug: string
  title: string
  isHome: boolean
}

export type PublicSchoolResponse = {
  school: PublicSchoolProfile
  navigation: PublicNavigationItem[]
  homePageSlug: string | null
}

export type PublicPage = {
  id: string
  slug: string
  title: string
  isHome: boolean
  seoTitle: string | null
  seoDescription: string | null
  updatedAt: string
  blocks: PublicSiteBlock[]
}

export type PublicPageResponse = {
  school: PublicSchoolProfile
  page: PublicPage
}

export type PublicAnnouncement = {
  id: string
  title: string
  body: string
  publishedAt: string
}

export type PublicAnnouncementsResponse = {
  announcements: PublicAnnouncement[]
}

export type DomainStatus = 'PENDING' | 'VERIFIED' | 'FAILED'

export type DomainRecord = {
  type: 'CNAME' | 'A'
  name: string
  value: string
}

export type DomainInstructions = {
  hostname: string
  cnameTarget: string
  aTarget: string | null
  records: DomainRecord[]
  instructions: string[]
}

export type SubdomainInfo = {
  hostname: string
  type: 'SUBDOMAIN'
  status: 'VERIFIED'
  instructions: DomainInstructions
}

export type DomainInfo = {
  id: string
  schoolId: string
  hostname: string
  type: 'CUSTOM' | 'SUBDOMAIN'
  status: DomainStatus
  createdAt?: string
  updatedAt?: string
  instructions?: DomainInstructions
}

export type DomainListResponse = {
  baseDomain: string
  subdomain: SubdomainInfo
  domains: DomainInfo[]
}

export type DomainVerification = {
  verified: boolean
  method: 'CNAME' | 'A' | null
  checkedAt: string
  cnameRecords: string[]
  aRecords: string[]
  expected: { cnameTarget: string; aTarget: string | null }
}

export type DomainAddResponse = {
  domain: DomainInfo
  instructions: DomainInstructions
}

export type DomainVerifyResponse = {
  domain: DomainInfo
  instructions: DomainInstructions
  verification: DomainVerification
}

export type UploadResult = {
  file: {
    url: string
    key: string
    size: number
    mimeType: string
  }
}

export type AdmissionStatus = 'NEW' | 'UNDER_REVIEW' | 'ACCEPTED' | 'REJECTED' | 'WAITLISTED'

export type AdmissionClassArm = {
  id: string
  sessionId?: string
  sessionName?: string
  level: string
  arm: string
  label: string
}

export type AdmissionAnswer = string | number | boolean | null

export type AdmissionApplication = {
  id: string
  schoolId: string
  applicantName: string
  applicantEmail: string | null
  applicantPhone: string | null
  guardianName: string | null
  guardianPhone: string | null
  dateOfBirth: string | null
  gender: string | null
  address: string | null
  sessionId: string | null
  session: { id: string; name: string; type: 'MAIN' | 'LESSON' } | null
  classAppliedId: string | null
  classApplied: AdmissionClassArm | null
  answers: Record<string, AdmissionAnswer>
  status: AdmissionStatus
  notes: string | null
  reviewedById: string | null
  reviewedBy: { id: string; name: string } | null
  reviewedAt: string | null
  convertedStudentId: string | null
  convertedStudent: {
    id: string
    userId: string
    admissionNo: string
    name: string
  } | null
  createdAt: string
  updatedAt: string
}

export type AdmissionsTotals = Record<AdmissionStatus, number> & { all: number }

export type AdmissionsListResponse = {
  applications: AdmissionApplication[]
  totals: AdmissionsTotals
  pagination: Pagination
}

export type PublicAdmissionSessionClassArm = AdmissionClassArm & {
  sessionId: string
  sessionName: string
}

export type PublicAdmissionsConfig = {
  schoolName: string
  admissionsEnabled: boolean
  sessions: Array<{
    id: string
    name: string
    type: 'MAIN' | 'LESSON'
    classArms: AdmissionClassArm[]
  }>
  classArms: PublicAdmissionSessionClassArm[]
}

export type PublicAdmissionSubmitResponse = {
  application: { id: string; status: AdmissionStatus; createdAt: string }
  message: string
}

export type AcceptAdmissionInput = {
  admissionNo?: string
  classArmId?: string | null
  initialPassword?: string
  passwordFields?: PasswordRecipeField[]
}

export type AcceptAdmissionResponse = {
  application: AdmissionApplication
  student: {
    id: string
    userId: string
    admissionNo: string
    fullName: string
    classArmId: string | null
    phone: string | null
    mustChangePassword: boolean
  }
  initialPassword: string
}

export type TimetableDay = { value: number; name: string }

export type TimetablePeriod = {
  id: string
  label: string
  startTime: string
  endTime: string
  order: number
}

export type TimetablePeriodInput = Omit<TimetablePeriod, 'id'>

export type TimetablePeriodsResponse = {
  days: TimetableDay[]
  periods: TimetablePeriod[]
}

export type TimetableSlot = {
  id: string
  classArmId?: string
  dayOfWeek: number
  periodId: string
  subjectId: string
  staffId: string | null
  period: TimetablePeriod
  subject: { id: string; name: string; code: string | null }
  staff: { id: string; name: string } | null
  classArm?: AdmissionClassArm | null
}

export type TimetableConflict = {
  dayOfWeek: number
  periodId: string
  staffId: string
  staffName: string
  classArmIds: string[]
}

export type TimetableView = {
  days: TimetableDay[]
  periods: TimetablePeriod[]
  classArm?: AdmissionClassArm | null
  slots: TimetableSlot[]
  conflicts?: TimetableConflict[]
}

export type TimetableSlotsResponse = {
  slots: TimetableSlot[]
  conflicts: TimetableConflict[]
}

export type AdmissionsStatusTransition = {
  status: AdmissionStatus
  label: string
}

export const ADMISSION_STATUS_LABELS: Record<AdmissionStatus, string> = {
  NEW: 'New',
  UNDER_REVIEW: 'Under review',
  ACCEPTED: 'Accepted',
  REJECTED: 'Rejected',
  WAITLISTED: 'Waitlisted',
}

export const ADMISSION_TRANSITIONS: Record<AdmissionStatus, AdmissionsStatusTransition[]> = {
  NEW: [
    { status: 'UNDER_REVIEW', label: 'Start review' },
    { status: 'ACCEPTED', label: 'Accept' },
    { status: 'REJECTED', label: 'Reject' },
    { status: 'WAITLISTED', label: 'Waitlist' },
  ],
  UNDER_REVIEW: [
    { status: 'ACCEPTED', label: 'Accept' },
    { status: 'REJECTED', label: 'Reject' },
    { status: 'WAITLISTED', label: 'Waitlist' },
  ],
  WAITLISTED: [
    { status: 'UNDER_REVIEW', label: 'Start review' },
    { status: 'ACCEPTED', label: 'Accept' },
    { status: 'REJECTED', label: 'Reject' },
  ],
  ACCEPTED: [],
  REJECTED: [],
}

export type PlanFeatures = {
  customDomain: boolean
  feePayments: boolean
  branding: boolean
  smsCreditsAllowance: number
  [key: string]: unknown
}

export type PlanPublic = {
  id: string
  code: string
  name: string
  description: string
  pricePerTerm: number
  pricePerYear: number
  studentMax: number | null
  features: PlanFeatures
  isCustomPricing: boolean
  sortOrder: number
}

export type ModulePricingPublic = {
  key: string
  name: string
  description: string
  highlights: string[]
  pricePerTerm: number
  pricePerYear: number
  isPlaceholder: boolean
  sortOrder: number
}

export type PublicPlansResponse = {
  corePlan: PlanPublic
  modules: ModulePricingPublic[]
  pricingPlaceholder: boolean
  pricingNote: string
}

export type SubscriptionStatus = 'ACTIVE' | 'PAST_DUE' | 'GRACE' | 'CANCELED'

export type BillingCycle = 'TERM' | 'ANNUAL'

export type BillingSubscription = {
  id: string
  status: SubscriptionStatus
  effectiveStatus: SubscriptionStatus
  readOnly: boolean
  billingCycle: BillingCycle
  currentPeriodStart: string
  currentPeriodEnd: string
  graceEndsAt: string | null
  cancelAtPeriodEnd: boolean
  discountPercent: number
  customPricePerTerm: number | null
  comped: boolean
  notes: string | null
}

export type BillingInvoiceStatus = 'OPEN' | 'PAID' | 'VOID' | 'UNCOLLECTIBLE'

export type BillingInvoice = {
  id: string
  invoiceNo: string
  schoolId: string
  subscriptionId: string
  status: BillingInvoiceStatus
  amount: number
  subtotal: number
  discountAmount: number
  currency: 'NGN'
  billingCycle: BillingCycle
  periodStart: string
  periodEnd: string
  issuedAt: string
  dueAt: string | null
  paidAt: string | null
  paymentMethod: 'PAYSTACK' | 'BANK_TRANSFER' | 'COMP' | null
  paymentReference: string | null
  notes: string | null
  plan: { code: string; name: string } | null
}

export type BillingPaymentMethod = 'PAYSTACK' | 'BANK_TRANSFER' | 'COMP'
export type BillingPaymentStatus = 'PENDING' | 'SUCCESS' | 'FAILED'

export type BillingPayment = {
  id: string
  invoiceId: string
  schoolId: string
  amount: number
  method: BillingPaymentMethod
  status: BillingPaymentStatus
  providerRef: string | null
  paidAt: string | null
  createdAt: string
}

export type BillingUsage = {
  activeStudents: number
  studentLimit: number | null
  studentUsagePercent: number | null
}

export type BillingSummary = {
  plan: PlanPublic
  pendingPlan: PlanPublic | null
  subscription: BillingSubscription
  usage: BillingUsage
  corePlan: PlanPublic
  modules: ModulePricingPublic[]
  invoices: BillingInvoice[]
  pricingNote: string
  renewalAmount: { TERM: number; ANNUAL: number }
  daysUntilRenewal: number
}

export type BillingPaymentInitializeResponse = {
  authorizationUrl: string
  reference: string
  amount: number
  invoiceId: string
  mock: boolean
}

export type BillingPaymentVerifyResponse = {
  status: 'SUCCESS' | 'FAILED' | 'PENDING'
  alreadyProcessed: boolean
  payment: BillingPayment
  invoice: BillingInvoice
  subscription: BillingSubscription
}

export type PlatformBillingSchool = {
  id: string
  name: string
  slug: string
  status: string
  plan: PlanPublic | null
}

export type PlatformBillingListResponse = {
  schools: PlatformBillingSchool[]
}

export type PlatformBillingDetailResponse = BillingSummary & {
  school: PlatformBillingSchool
}

export type PlatformSchoolStatus = 'ACTIVE' | 'SUSPENDED'

export type PlatformSchoolSummary = {
  id: string
  name: string
  slug: string
  status: PlatformSchoolStatus
  createdAt: string
  adminEmails: string[]
  plan: { code: string; name: string } | null
  subscriptionStatus: SubscriptionStatus | null
  effectiveSubscriptionStatus: SubscriptionStatus | null
  currentPeriodEnd: string | null
  activeStudents: number
  studentLimit: number | null
  domainCount: number
}

export type PlatformSchoolsResponse = {
  schools: PlatformSchoolSummary[]
  pagination: Pagination
}

export type PlatformDomainSummary = {
  id: string
  hostname: string
  type: string
  status: string
}

export type PlatformAuditActor = {
  id: string
  name: string
  email: string | null
}

export type PlatformAuditSchool = {
  id: string
  name: string
  slug: string
}

export type PlatformAuditLogEntry = {
  id: string
  action: string
  targetType: string | null
  targetId: string | null
  metadata: unknown
  createdAt: string
  actor: PlatformAuditActor | null
  school: PlatformAuditSchool | null
}

export type PlatformSchoolDetailResponse = {
  school: SchoolDetail & { moduleAccess: SchoolModulesOverview }
  subscription: BillingSubscription | null
  plan: PlanPublic | null
  pendingPlan: PlanPublic | null
  usage: {
    activeStudents: number
    studentLimit: number | null
  }
  domains: PlatformDomainSummary[]
  stats: {
    students: number
    staff: number
    studentFees: number
    feeSchedules: number
    announcements: number
  }
  recentAuditLogs: PlatformAuditLogEntry[]
}

export type PlatformCreateSchoolInput = {
  name: string
  slug?: string
  adminName: string
  adminEmail: string
  adminPassword?: string
}

export type PlatformCreateSchoolResponse = {
  school: {
    id: string
    name: string
    slug: string
    status: PlatformSchoolStatus
  }
  admin: {
    id: string
    email: string
    name: string
  }
  initialPassword?: string
}

export type PlatformAuditLogsResponse = {
  logs: PlatformAuditLogEntry[]
  pagination: Pagination
}

export type PlatformBillingOverviewSchool = {
  schoolId: string
  schoolName: string
  slug: string
  plan: { code: string; name: string } | null
  subscription: BillingSubscription | null
  activeStudents: number
  studentLimit: number | null
}

export type PlatformBillingOverviewResponse = {
  schools: PlatformBillingOverviewSchool[]
}

export type PlatformBillingInvoice = BillingInvoice & {
  school: { id: string; name: string; slug: string } | null
}

export type PlatformBillingInvoicesResponse = {
  invoices: PlatformBillingInvoice[]
  pagination: Pagination
}

export type PlatformMarkPaidInput = {
  amount?: number
  reference?: string
  note?: string
}

export type PlatformMarkPaidResponse = {
  invoice: BillingInvoice
  payment: BillingPayment
  subscription: BillingSubscription
}

export type PlatformSubscriptionResponse = {
  subscription: BillingSubscription
}
