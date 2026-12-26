import { useState } from 'react'
import { useAuth } from '../../lib/useAuth'
import { BroadsheetPanel } from './results/BroadsheetPanel'
import { ComponentsPanel } from './results/ComponentsPanel'
import { GradingPanel } from './results/GradingPanel'

type TabKey = 'broadsheet' | 'grading' | 'components'

const TABS: Array<{ key: TabKey; label: string; hint: string }> = [
  { key: 'broadsheet', label: 'Broadsheet & review', hint: 'Scores, processing, publishing' },
  { key: 'grading', label: 'Grading scheme', hint: 'Grade bands' },
  { key: 'components', label: 'Assessment components', hint: 'Max scores total 100' },
]

export function AdminResultsPage() {
  const { activeSchool } = useAuth()
  const [activeTab, setActiveTab] = useState<TabKey>('broadsheet')

  if (!activeSchool) return null

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Module</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Results
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          Configure grading, enter or override scores, process and publish results, and prepare
          printable report cards.
        </p>
      </div>

      <div
        role="tablist"
        aria-label="Results sections"
        className="flex flex-wrap gap-sm rounded-2xl border border-outline-variant/70 bg-surface p-sm shadow-sm shadow-primary/5"
      >
        {TABS.map((tab) => {
          const selected = activeTab === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              id={`results-tab-${tab.key}`}
              aria-selected={selected}
              aria-controls={`results-panel-${tab.key}`}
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

      <div
        role="tabpanel"
        id={`results-panel-${activeTab}`}
        aria-labelledby={`results-tab-${activeTab}`}
      >
        {activeTab === 'broadsheet' && <BroadsheetPanel schoolId={activeSchool.id} />}
        {activeTab === 'grading' && <GradingPanel schoolId={activeSchool.id} />}
        {activeTab === 'components' && <ComponentsPanel schoolId={activeSchool.id} />}
      </div>
    </div>
  )
}
