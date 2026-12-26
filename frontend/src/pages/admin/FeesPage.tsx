import { useState } from 'react'
import { useAuth } from '../../lib/useAuth'
import { FeeItemsPanel } from './fees/FeeItemsPanel'
import { FeesOverviewPanel } from './fees/FeesOverviewPanel'
import { GenerateInvoicesPanel } from './fees/GenerateInvoicesPanel'
import { InvoicesPanel } from './fees/InvoicesPanel'

type TabKey = 'overview' | 'invoices' | 'items' | 'generate'

const TABS: Array<{ key: TabKey; label: string; hint: string }> = [
  { key: 'overview', label: 'Overview', hint: 'Totals & outstanding' },
  { key: 'invoices', label: 'Invoices', hint: 'Payments, receipts & export' },
  { key: 'items', label: 'Fee items', hint: 'Fee schedule per term/class' },
  { key: 'generate', label: 'Generate invoices', hint: 'Bulk billing for a term' },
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
          Fees
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          Set fee items, generate student invoices, record offline payments and collect online
          payments via Paystack.
        </p>
      </div>

      <div
        role="tablist"
        aria-label="Fees sections"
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
        {activeTab === 'invoices' && <InvoicesPanel schoolId={activeSchool.id} />}
        {activeTab === 'items' && <FeeItemsPanel schoolId={activeSchool.id} />}
        {activeTab === 'generate' && <GenerateInvoicesPanel schoolId={activeSchool.id} />}
      </div>
    </div>
  )
}
