import { formatDateOnly } from '../../lib/dates'
import type { ReportCard as ReportCardData } from '../../lib/types'

function scoreText(value: number | null, maxScore: number): string {
  if (value === null || value === undefined) return `—/${maxScore}`
  return `${value}/${maxScore}`
}

export function ReportCard({ reportCard }: { reportCard: ReportCardData }) {
  const { school, student, classArm, term, summary } = reportCard
  const attendanceText =
    summary.attendancePresent !== null && summary.attendanceTotal !== null
      ? `${summary.attendancePresent} / ${summary.attendanceTotal} days`
      : summary.attendancePresent !== null
        ? `${summary.attendancePresent} days`
        : '—'

  return (
    <article
      aria-label={`Report card for ${student.fullName}`}
      className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5 print:rounded-none print:border-0 print:shadow-none"
    >
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-outline-variant/70 pb-4">
        <div className="flex items-start gap-3">
          {school.logoUrl ? (
            <img
              src={school.logoUrl}
              alt={`${school.name} logo`}
              className="h-14 w-14 rounded-lg object-contain"
            />
          ) : null}
          <div>
            <h2 className="font-title text-title-lg text-on-surface">{school.name}</h2>
            {school.motto ? (
              <p className="font-body text-body-sm italic text-on-surface-variant">{school.motto}</p>
            ) : null}
            {school.address ? (
              <p className="font-body text-body-sm text-on-surface-variant">{school.address}</p>
            ) : null}
          </div>
        </div>
        <div className="text-right">
          <p className="font-label text-label-sm uppercase text-accent">Report card</p>
          <p className="font-label text-label-md text-on-surface">
            {term.sessionName} · {term.name}
          </p>
        </div>
      </header>

      <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <dt className="font-label text-label-sm uppercase text-on-surface-variant">Student</dt>
          <dd className="font-body text-body-md text-on-surface">{student.fullName}</dd>
        </div>
        <div>
          <dt className="font-label text-label-sm uppercase text-on-surface-variant">Admission no</dt>
          <dd className="font-body text-body-md text-on-surface">{student.admissionNo}</dd>
        </div>
        <div>
          <dt className="font-label text-label-sm uppercase text-on-surface-variant">Class</dt>
          <dd className="font-body text-body-md text-on-surface">{classArm.label}</dd>
        </div>
      </dl>

      <div className="mt-5 overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-outline-variant/70 font-label text-label-sm uppercase text-on-surface-variant">
              <th className="py-2 pr-3">Subject</th>
              <th className="py-2 pr-3">Assessment breakdown</th>
              <th className="py-2 pr-3 text-right">Total</th>
              <th className="py-2 pr-3 text-center">Grade</th>
              <th className="py-2">Remark</th>
            </tr>
          </thead>
          <tbody>
            {summary.subjects.map((subject) => (
              <tr key={subject.subjectId} className="border-b border-outline-variant/40 align-top">
                <td className="py-2 pr-3 font-label text-label-md text-on-surface">
                  {subject.subjectName}
                </td>
                <td className="py-2 pr-3 font-body text-body-sm text-on-surface-variant">
                  {subject.components.length === 0
                    ? '—'
                    : subject.components
                        .map(
                          (component) =>
                            `${component.name}: ${scoreText(component.value, component.maxScore)}`,
                        )
                        .join(' · ')}
                </td>
                <td className="py-2 pr-3 text-right font-mono text-mono-sm text-on-surface">
                  {subject.total}
                </td>
                <td className="py-2 pr-3 text-center font-label text-label-md text-primary">
                  {subject.grade ?? '—'}
                </td>
                <td className="py-2 font-body text-body-sm text-on-surface-variant">
                  {subject.remark ?? '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <section className="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-surface-container-low p-4 sm:grid-cols-4">
        <div>
          <p className="font-label text-label-sm uppercase text-on-surface-variant">Overall total</p>
          <p className="font-title text-title-lg text-on-surface">{summary.total}</p>
        </div>
        <div>
          <p className="font-label text-label-sm uppercase text-on-surface-variant">Average</p>
          <p className="font-title text-title-lg text-on-surface">{summary.average}</p>
        </div>
        <div>
          <p className="font-label text-label-sm uppercase text-on-surface-variant">Grade</p>
          <p className="font-title text-title-lg text-primary">{summary.grade ?? '—'}</p>
        </div>
        <div>
          <p className="font-label text-label-sm uppercase text-on-surface-variant">Class position</p>
          <p className="font-title text-title-lg text-on-surface">{summary.position}</p>
        </div>
      </section>

      <dl className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <dt className="font-label text-label-sm uppercase text-on-surface-variant">Attendance</dt>
          <dd className="mt-1 font-body text-body-md text-on-surface">{attendanceText}</dd>
        </div>
        <div>
          <dt className="font-label text-label-sm uppercase text-on-surface-variant">
            Next term begins
          </dt>
          <dd className="mt-1 font-body text-body-md text-on-surface">
            {formatDateOnly(summary.nextTermStartsAt)}
          </dd>
        </div>
        <div>
          <dt className="font-label text-label-sm uppercase text-on-surface-variant">
            Class teacher remark
          </dt>
          <dd className="mt-1 font-body text-body-md text-on-surface">
            {summary.classTeacherRemark || '—'}
          </dd>
        </div>
        <div>
          <dt className="font-label text-label-sm uppercase text-on-surface-variant">
            Principal remark
          </dt>
          <dd className="mt-1 font-body text-body-md text-on-surface">
            {summary.principalRemark || '—'}
          </dd>
        </div>
      </dl>
    </article>
  )
}
