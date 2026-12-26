import { useState } from 'react'
import { useAuth } from '../../lib/useAuth'
import { ClassesPanel } from './academics/ClassesPanel'
import { SessionsPanel } from './academics/SessionsPanel'
import { SubjectsPanel } from './academics/SubjectsPanel'

type TabKey = 'sessions' | 'classes' | 'subjects'

const TABS: Array<{ key: TabKey; label: string; hint: string }> = [
  { key: 'sessions', label: 'Sessions & terms', hint: 'Academic calendar' },
  { key: 'classes', label: 'Classes & arms', hint: 'Class groups' },
  { key: 'subjects', label: 'Subjects', hint: 'Subject catalogue' },
]

export function AcademicsPage() {
  const { activeSchool } = useAuth()
  const [activeTab, setActiveTab] = useState<TabKey>('sessions')

  if (!activeSchool) return null

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Setup</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Academic setup
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          Define your sessions and terms, classes and arms, and the subjects your school offers.
        </p>
      </div>

      <div
        role="tablist"
        aria-label="Academic setup sections"
        className="flex flex-wrap gap-sm rounded-2xl border border-outline-variant/70 bg-surface p-sm shadow-sm shadow-primary/5"
      >
        {TABS.map((tab) => {
          const selected = activeTab === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              id={`tab-${tab.key}`}
              aria-selected={selected}
              aria-controls={`panel-${tab.key}`}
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

      <div role="tabpanel" id={`panel-${activeTab}`} aria-labelledby={`tab-${activeTab}`}>
        {activeTab === 'sessions' && <SessionsPanel schoolId={activeSchool.id} />}
        {activeTab === 'classes' && <ClassesPanel schoolId={activeSchool.id} />}
        {activeTab === 'subjects' && <SubjectsPanel schoolId={activeSchool.id} />}
      </div>
    </div>
  )
}
