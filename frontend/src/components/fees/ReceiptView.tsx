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
  const { invoice, payment, school } = receipt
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
          <p className="font-label text-label-md text-on-surface">{invoice.student.fullName}</p>
          <p className="font-body text-body-sm text-on-surface-variant">
            {invoice.student.admissionNo}
            {invoice.student.classLabel ? ` · ${invoice.student.classLabel}` : ''}
          </p>
        </div>
        <div className="sm:text-right">
          <p className="font-label text-label-sm uppercase text-on-surface-variant">Term</p>
          <p className="font-label text-label-md text-on-surface">
            {invoice.term.sessionName} — {invoice.term.name}
          </p>
          <p className="font-body text-body-sm text-on-surface-variant">
            Paid {formatDateOnly(payment.paidAt ?? payment.createdAt)}
          </p>
        </div>
      </div>

      <table className="mt-md w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-outline-variant/70 font-label text-label-sm uppercase text-on-surface-variant">
            <th className="py-sm pr-sm">Fee item</th>
            <th className="py-sm text-right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {invoice.lines.map((line) => (
            <tr key={line.id} className="border-b border-outline-variant/40">
              <td className="py-sm pr-sm font-body text-body-md text-on-surface">
                {line.description}
              </td>
              <td className="py-sm text-right font-body text-body-md text-on-surface">
                {formatNaira(line.amount)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-md flex flex-col items-end gap-xs">
        <p className="font-body text-body-sm text-on-surface-variant">
          Invoice total: <span className="text-on-surface">{formatNaira(invoice.total)}</span>
        </p>
        <p className="font-body text-body-sm text-on-surface-variant">
          Total paid: <span className="text-on-surface">{formatNaira(invoice.paid)}</span>
        </p>
        <p className="font-body text-body-sm text-on-surface-variant">
          Outstanding balance: <span className="text-on-surface">{formatNaira(invoice.balance)}</span>
        </p>
        <p className="mt-sm font-label text-label-md text-on-surface">
          Amount received: {formatNaira(payment.amount)}
        </p>
      </div>

      <div className="mt-md grid grid-cols-1 gap-sm border-t border-outline-variant/70 pt-md font-body text-body-sm text-on-surface-variant sm:grid-cols-2">
        <p>
          Payment method: <span className="text-on-surface">{payment.method}</span>
        </p>
        <p className="sm:text-right">
          Reference:{' '}
          <span className="text-on-surface">
            {payment.reference ?? payment.providerRef}
          </span>
        </p>
        {payment.recordedByName && (
          <p>
            Recorded by: <span className="text-on-surface">{payment.recordedByName}</span>
          </p>
        )}
        {payment.note && (
          <p className="sm:text-right">
            Note: <span className="text-on-surface">{payment.note}</span>
          </p>
        )}
      </div>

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
