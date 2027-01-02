import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { apiFetch } from '../../../lib/api'
import type { AcademicSession, ClassArm } from '../../../lib/types'

export type FeeTermOption = {
  id: string
  label: string
  isCurrent: boolean
  sessionId: string
  sessionName: string
  feesEnabled: boolean
}

export function useAcademicOptions(schoolId: string) {
  const sessionsQuery = useQuery({
    queryKey: ['academic', 'sessions', schoolId],
    queryFn: () =>
      apiFetch<{ sessions: AcademicSession[] }>(`/schools/${schoolId}/academic/sessions`),
  })
  const classesQuery = useQuery({
    queryKey: ['academic', 'classes', schoolId],
    queryFn: () => apiFetch<{ classes: ClassArm[] }>(`/schools/${schoolId}/academic/classes`),
  })

  const sessions = sessionsQuery.data?.sessions ?? []
  const terms = useMemo<FeeTermOption[]>(
    () =>
      sessions.flatMap((session) =>
        session.terms.map((term) => ({
          id: term.id,
          label: `${session.name} — ${term.name}`,
          isCurrent: term.isCurrent,
          sessionId: session.id,
          sessionName: session.name,
          feesEnabled: session.feesEnabled,
        })),
      ),
    [sessions],
  )

  const classes = classesQuery.data?.classes ?? []

  return {
    sessions,
    terms,
    classes,
    sessionsQuery,
    classesQuery,
    isLoading: sessionsQuery.isPending || classesQuery.isPending,
  }
}
