import { formatDateOnly } from '../../lib/dates'
import { formatNaira } from '../../lib/money'
import type { PaymentReceipt } from '../../lib/types'
import { secondaryButtonClass } from '../../pages/admin/academics/styles'

export function ReceiptView({
  receipt,
  onClose,
}: {
  receipt: PaymentReceipt
  onClose?: () => void
}) {
  const { payment, school, student, term, classArm } = receipt
  return (
    <section
      aria-label={`Receipt ${receipt.receiptNo}`}
      className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5 print:border-0 print:p-0 print:shadow-none"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-outline-variant/70 pb-md">
        <div>
          <p className="font-label text-label-sm uppercase text-accent">Payment receipt</p>
          <h2 className="mt-xs font-title text-title-lg text-on-surface">{school.name}</h2>
          {school.address && (
            <p className="mt-[2px] font-body text-body-sm text-on-surface-variant">
              {school.address}
            </p>
          )}
          {school.motto && (
            <p className="font-body text-body-sm text-on-surface-variant">{school.motto}</p>
          )}
        </div>
        <div className="text-right">
          <p className="font-mono text-mono-sm text-on-surface-variant">Receipt number</p>
          <p className="font-mono text-mono-md text-on-surface">{receipt.receiptNo}</p>
          <p className="mt-xs font-body text-body-sm text-on-surface-variant">
            Issued {formatDateOnly(receipt.issuedAt)}
          </p>
        </div>
      </div>

      <div className="mt-md grid grid-cols-1 gap-sm sm:grid-cols-2">
        <div>
          <p className="font-label text-label-sm uppercase text-on-surface-variant">Student</p>
          <p className="font-label text-label-md text-on-surface">{student.fullName}</p>
          <p className="font-body text-body-sm text-on-surface-variant">
            {student.admissionNo} · {classArm.label}
          </p>
        </div>
        <div className="sm:text-right">
          <p className="font-label text-label-sm uppercase text-on-surface-variant">Term</p>
          <p className="font-label text-label-md text-on-surface">
            {term.sessionName} — {term.name}
          </p>
          <p className="font-body text-body-sm text-on-surface-variant">
            Paid {formatDateOnly(payment.paidAt)}
          </p>
        </div>
      </div>

      <dl className="mt-lg grid grid-cols-1 gap-sm rounded-xl border border-outline-variant/60 bg-surface-container-low/50 p-md sm:grid-cols-2">
        <div>
          <dt className="font-label text-label-sm uppercase text-on-surface-variant">Amount</dt>
          <dd className="font-title text-title-md text-on-surface">{formatNaira(payment.amount)}</dd>
        </div>
        <div>
          <dt className="font-label text-label-sm uppercase text-on-surface-variant">Payment provider</dt>
          <dd className="font-body text-body-md text-on-surface">{payment.provider}</dd>
        </div>
        <div>
          <dt className="font-label text-label-sm uppercase text-on-surface-variant">Remita RRR</dt>
          <dd className="font-mono text-mono-md text-on-surface">{payment.rrr}</dd>
        </div>
        <div>
          <dt className="font-label text-label-sm uppercase text-on-surface-variant">Status</dt>
          <dd className="font-body text-body-md text-success">{payment.status}</dd>
        </div>
      </dl>

      <p className="mt-md font-body text-body-sm text-on-surface-variant">
        School fees are collected through the school&apos;s Remita merchant account. This receipt
        confirms the payment recorded against the RRR above.
      </p>

      <div className="mt-lg flex flex-wrap justify-end gap-sm print:hidden">
        <button type="button" onClick={() => window.print()} className={secondaryButtonClass}>
          Print receipt
        </button>
        {onClose && (
          <button type="button" onClick={onClose} className={secondaryButtonClass}>
            Close receipt
          </button>
        )}
      </div>
    </section>
  )
}
