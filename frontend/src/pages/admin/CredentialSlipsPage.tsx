import { Link } from 'react-router-dom'
import { CredentialsPanel } from './CredentialsPanel'

export function CredentialSlipsPage() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-lg">
      <Link
        to="/admin/students"
        className="no-print inline-flex w-fit items-center gap-xs font-label text-label-md text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        ← Back to students
      </Link>
      <CredentialsPanel />
    </div>
  )
}
