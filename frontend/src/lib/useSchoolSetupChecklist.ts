import { useQuery } from '@tanstack/react-query'
import { apiFetch } from './api'
import { useAuth } from './useAuth'

export type SetupChecklistStep = {
  title: string
  detail: string
  done: boolean
  to?: string
  action?: string
}

type SchoolResponse = {
  settings?: Record<string, unknown>
}

type BillingSummary = {
  plan?: { name?: string } | null
  subscription?: { status?: string } | null
  usage?: { activeStudents?: number } | null
}

type SessionItem = { id: string; terms?: unknown[] }
type ClassItem = { id: string; arms?: unknown[] }

export function useSchoolSetupChecklist() {
  const { activeSchool, user } = useAuth()
  const schoolId = activeSchool?.id ?? null
  const enabled = Boolean(schoolId) && !user?.mustChangePassword
  const base = `/schools/${schoolId}`

  const schoolQuery = useQuery<SchoolResponse>({
    queryKey: ['school', schoolId],
    queryFn: () => apiFetch<SchoolResponse>(base),
    enabled,
    retry: false,
  })
  const billingQuery = useQuery<BillingSummary>({
    queryKey: ['billing-overview', schoolId],
    queryFn: () => apiFetch<BillingSummary>(`${base}/billing`),
    enabled,
    retry: false,
  })
  const sessionsQuery = useQuery<{ sessions: SessionItem[] }>({
    queryKey: ['academic-sessions', schoolId],
    queryFn: () => apiFetch<{ sessions: SessionItem[] }>(`${base}/academic/sessions`),
    enabled,
    retry: false,
  })
  const classesQuery = useQuery<{ classes: ClassItem[] }>({
    queryKey: ['academic-classes', schoolId],
    queryFn: () => apiFetch<{ classes: ClassItem[] }>(`${base}/academic/classes`),
    enabled,
    retry: false,
  })
  const subjectsQuery = useQuery<{ subjects: unknown[] }>({
    queryKey: ['academic-subjects', schoolId],
    queryFn: () => apiFetch<{ subjects: unknown[] }>(`${base}/academic/subjects`),
    enabled,
    retry: false,
  })
  const staffQuery = useQuery<{ staff: unknown[] }>({
    queryKey: ['staff-list', schoolId],
    queryFn: () => apiFetch<{ staff: unknown[] }>(`${base}/staff`),
    enabled,
    retry: false,
  })
  const sitePagesQuery = useQuery<{ pages: Array<{ status?: string }> }>({
    queryKey: ['site-pages', schoolId],
    queryFn: () => apiFetch<{ pages: Array<{ status?: string }> }>(`${base}/site/pages`),
    enabled,
    retry: false,
  })

  const settings = schoolQuery.data?.settings ?? {}
  const textSet = (key: string) => typeof settings[key] === 'string' && (settings[key] as string).trim() !== ''
  const mgtEmails = Array.isArray(settings.mgtEmails) ? settings.mgtEmails.length > 0 : false
  const profileDone = textSet('logoUrl') || textSet('motto') || textSet('contactPhone') || textSet('address') || mgtEmails

  const sessions = sessionsQuery.data?.sessions ?? []
  const sessionCount = sessions.length
  const termCount = sessions.reduce((sum, s) => sum + (Array.isArray(s.terms) ? s.terms.length : 0), 0)
  const classes = classesQuery.data?.classes ?? []
  const armCount = classes.reduce((sum, c) => sum + (Array.isArray(c.arms) ? c.arms.length : 1), 0)
  const subjectCount = (subjectsQuery.data?.subjects ?? []).length
  const activeStudents = billingQuery.data?.usage?.activeStudents ?? 0
  const staffCount = (staffQuery.data?.staff ?? []).length
  const publishedPages = (sitePagesQuery.data?.pages ?? []).filter((p) => p.status === 'PUBLISHED').length

  const steps: SetupChecklistStep[] = [
    {
      title: 'Create account & school',
      detail: 'Your admin account, school record and school web address are ready.',
      done: true,
    },
    {
      title: 'Configure school profile & modules',
      detail: 'Add your motto, logo or contact details, and choose which modules are active.',
      done: Boolean(profileDone),
      to: '/admin/settings',
      action: 'School settings',
    },
    {
      title: 'Set up sessions, terms, classes & subjects',
      detail: 'Create an academic session with terms, classes and subjects.',
      done: sessionCount > 0 && termCount > 0 && armCount > 0 && subjectCount > 0,
      to: '/admin/academics',
      action: 'Academic setup',
    },
    {
      title: 'Import students & print credentials',
      detail: 'Add students individually or by Excel import, then print their credential slips.',
      done: activeStudents > 0,
      to: '/admin/students',
      action: 'Students',
    },
    {
      title: 'Invite staff & assign classes',
      detail: 'Invite teachers by email and assign them classes and subjects.',
      done: staffCount > 0,
      to: '/admin/staff',
      action: 'Staff',
    },
    {
      title: 'Publish your school website',
      detail: 'Build your public pages and publish at least one page for families to visit.',
      done: publishedPages > 0,
      to: '/admin/website',
      action: 'School site',
    },
  ]

  const completedCount = steps.filter((s) => s.done).length
  const isLoading =
    enabled &&
    (schoolQuery.isPending ||
      billingQuery.isPending ||
      sessionsQuery.isPending ||
      classesQuery.isPending ||
      subjectsQuery.isPending ||
      staffQuery.isPending ||
      sitePagesQuery.isPending)

  return {
    steps,
    completedCount,
    totalCount: steps.length,
    isLoading,
    billing: billingQuery.data ?? null,
  }
}
