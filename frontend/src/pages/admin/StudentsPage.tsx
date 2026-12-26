import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert } from '../../components/ui/Alert'
import { useToast } from '../../components/ui/Toast'
import { ApiError, apiDownload, apiFetch } from '../../lib/api'
import type { ClassArm } from '../../lib/types'
import { useAuth } from '../../lib/useAuth'
import { ImportPanel } from './students/ImportPanel'
import { RosterPanel } from './students/RosterPanel'

type TabKey = 'roster' | 'import'

const TABS: Array<{ key: TabKey; label: string; hint: string }> = [
  { key: 'roster', label: 'Roster', hint: 'Students, credentials & resets' },
  { key: 'import', label: 'Excel import', hint: 'Bulk import & credential slips' },
]

export function StudentsPage() {
  const { activeSchool } = useAuth()
  const toast = useToast()
  const [activeTab, setActiveTab] = useState<TabKey>('roster')
  const [exporting, setExporting] = useState(false)

  const classesQuery = useQuery({
    queryKey: ['academic', 'classes', activeSchool?.id],
    queryFn: () =>
      apiFetch<{ classes: ClassArm[] }>(
        `/schools/${activeSchool!.id}/academic/classes`,
      ),
    enabled: Boolean(activeSchool?.id),
  })

  if (!activeSchool) return null

  const classes = classesQuery.data?.classes ?? []
  const schoolId = activeSchool.id

  async function handleExportStudents() {
    setExporting(true)
    try {
      await apiDownload(`/schools/${schoolId}/students/export`, 'students.xlsx')
      toast.success('Student roster exported.')
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Could not export students.')
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-lg">
      <div className="flex flex-wrap items-start justify-between gap-md">
        <div>
          <p className="font-label text-label-sm uppercase text-accent">Records</p>
          <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
            Students
          </h1>
          <p className="mt-xs font-body text-body-md text-on-surface-variant">
            Manage your student roster, import from Excel, issue initial credentials and reset
            passwords.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleExportStudents()}
          disabled={exporting}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-sm rounded-full border border-outline-variant bg-surface px-md font-label text-label-md text-on-surface transition-colors duration-150 hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {exporting ? 'Exporting…' : 'Export Excel'}
        </button>
      </div>

      <div
        role="tablist"
        aria-label="Student sections"
        className="flex flex-wrap gap-sm rounded-2xl border border-outline-variant/70 bg-surface p-sm shadow-sm shadow-primary/5"
      >
        {TABS.map((tab) => {
          const selected = activeTab === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              id={`students-tab-${tab.key}`}
              aria-selected={selected}
              aria-controls={`students-panel-${tab.key}`}
              onClick={() => setActiveTab(tab.key)}
              className={`flex flex-1 flex-col items-start rounded-xl px-md py-sm text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                selected
                  ? 'bg-primary text-on-primary shadow-md shadow-primary/15'
                  : 'text-on-surface hover:bg-surface-container-low'
              }`}
            >
              <span className="font-label text-label-md">{tab.label}</span>
              <span
                className={`font-body text-body-sm ${
                  selected ? 'text-on-primary/80' : 'text-on-surface-variant'
                }`}
              >
                {tab.hint}
              </span>
            </button>
          )
        })}
      </div>

      {classesQuery.isError && (
        <Alert>
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <span>
              We couldn&apos;t load your classes. Filters and class assignment may be limited.
            </span>
            <button
              type="button"
              onClick={() => void classesQuery.refetch()}
              className="font-label text-label-md underline underline-offset-2"
            >
              Try again
            </button>
          </div>
        </Alert>
      )}

      <div
        role="tabpanel"
        id={`students-panel-${activeTab}`}
        aria-labelledby={`students-tab-${activeTab}`}
      >
        {activeTab === 'roster' ? (
          <RosterPanel schoolId={activeSchool.id} classes={classes} />
        ) : (
          <ImportPanel schoolId={activeSchool.id} />
        )}
      </div>
    </div>
  )
}
