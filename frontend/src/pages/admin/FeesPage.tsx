import { useState } from 'react'
import { useAuth } from '../../lib/useAuth'
import { FeeSchedulesPanel } from './fees/FeeSchedulesPanel'
import { FeesOverviewPanel } from './fees/FeesOverviewPanel'
import { PaymentsPanel } from './fees/PaymentsPanel'
import { RemitaSettingsPanel } from './fees/RemitaSettingsPanel'
import { StudentFeesPanel } from './fees/StudentFeesPanel'

type TabKey = 'overview' | 'schedules' | 'student-fees' | 'payments' | 'remita'

const TABS: Array<{ key: TabKey; label: string; hint: string }> = [
  { key: 'overview', label: 'Overview', hint: 'Billed, collected & outstanding' },
  { key: 'schedules', label: 'Fee schedules', hint: 'Per term & class, publish lock' },
  { key: 'student-fees', label: 'Student fees', hint: 'RRRs, sync & receipts' },
  { key: 'payments', label: 'Payments', hint: 'Remita receipts & export' },
  { key: 'remita', label: 'Remita settings', hint: 'School-owned merchant account' },
]

export function FeesPage() {
  const { activeSchool } = useAuth()
  const [activeTab, setActiveTab] = useState<TabKey>('overview')

  if (!activeSchool) return null

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Module</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Sessions &amp; School Fees
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          Manage session-scoped term fee schedules, publish fees per term, collect school-owned
          Remita RRR payments and issue receipts.
        </p>
      </div>

      <div
        role="tablist"
        aria-label="Sessions and school fees sections"
        className="flex flex-wrap gap-sm rounded-2xl border border-outline-variant/70 bg-surface p-sm shadow-sm shadow-primary/5"
      >
        {TABS.map((tab) => {
          const selected = activeTab === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              id={`fees-tab-${tab.key}`}
              aria-selected={selected}
              aria-controls={`fees-panel-${tab.key}`}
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
        id={`fees-panel-${activeTab}`}
        aria-labelledby={`fees-tab-${activeTab}`}
      >
        {activeTab === 'overview' && <FeesOverviewPanel schoolId={activeSchool.id} />}
        {activeTab === 'schedules' && <FeeSchedulesPanel schoolId={activeSchool.id} />}
        {activeTab === 'student-fees' && <StudentFeesPanel schoolId={activeSchool.id} />}
        {activeTab === 'payments' && <PaymentsPanel schoolId={activeSchool.id} />}
        {activeTab === 'remita' && <RemitaSettingsPanel schoolId={activeSchool.id} />}
      </div>
    </div>
  )
}
