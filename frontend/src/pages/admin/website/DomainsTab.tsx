import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Alert } from '../../../components/ui/Alert'
import { TextField } from '../../../components/ui/TextField'
import { ApiError, apiFetch, errorDetails } from '../../../lib/api'
import type {
  DomainAddResponse,
  DomainInfo,
  DomainInstructions,
  DomainListResponse,
  DomainStatus,
  DomainVerifyResponse,
  DomainVerification,
} from '../../../lib/types'

const buttonClass =
  'inline-flex h-10 items-center justify-center gap-sm rounded-full bg-primary px-md font-label text-label-md text-on-primary transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60'

const secondaryButtonClass =
  'inline-flex h-10 items-center justify-center gap-sm rounded-full border border-outline-variant bg-surface px-md font-label text-label-md text-primary transition-colors duration-150 hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60'

function StatusBadge({ status }: { status: DomainStatus }) {
  const styles = {
    VERIFIED: 'bg-success/10 text-success border-success/30',
    PENDING: 'bg-secondary/15 text-on-surface border-secondary/40',
    FAILED: 'bg-error/10 text-error border-error/30',
  }[status]
  return (
    <span
      className={`inline-flex items-center rounded-full border px-sm py-[2px] font-mono text-[11px] ${styles}`}
    >
      {status}
    </span>
  )
}

function DnsInstructions({ instructions }: { instructions: DomainInstructions }) {
  return (
    <div className="mt-md rounded-xl border border-outline-variant/80 bg-surface-container-low p-md">
      <p className="font-label text-label-sm uppercase text-on-surface-variant">DNS records</p>
      <div className="mt-sm overflow-x-auto">
        <table className="w-full text-left font-mono text-mono-sm">
          <thead>
            <tr className="border-b border-outline-variant text-on-surface-variant">
              <th className="py-xs pr-md font-label text-label-sm uppercase">Type</th>
              <th className="py-xs pr-md font-label text-label-sm uppercase">Name</th>
              <th className="py-xs font-label text-label-sm uppercase">Value</th>
            </tr>
          </thead>
          <tbody>
            {instructions.records.map((record, index) => (
              <tr key={`${record.type}-${record.name}-${index}`} className="border-b border-outline-variant/50 last:border-0">
                <td className="py-xs pr-md text-primary">{record.type}</td>
                <td className="py-xs pr-md text-on-surface">{record.name}</td>
                <td className="py-xs text-on-surface">{record.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="mt-sm flex list-disc flex-col gap-xs pl-lg font-body text-body-sm text-on-surface-variant">
        {instructions.instructions.map((line, index) => (
          <li key={index}>{line}</li>
        ))}
      </ul>
    </div>
  )
}

function VerificationResult({ result }: { result: DomainVerification }) {
  return (
    <div className="mt-md rounded-xl border border-outline-variant/80 bg-surface p-md font-body text-body-sm">
      <p className={`font-label text-label-md ${result.verified ? 'text-success' : 'text-error'}`}>
        {result.verified
          ? `Verified via ${result.method ?? 'DNS'} record`
          : 'DNS verification did not find the expected records yet.'}
      </p>
      <p className="mt-xs text-on-surface-variant">
        Expected CNAME: <span className="font-mono">{result.expected.cnameTarget}</span>
        {result.expected.aTarget && (
          <>
            {' '}
            · A record: <span className="font-mono">{result.expected.aTarget}</span>
          </>
        )}
      </p>
      <p className="mt-xs text-on-surface-variant">
        CNAME records found:{' '}
        <span className="font-mono">{result.cnameRecords.join(', ') || 'none'}</span>
      </p>
      <p className="mt-xs text-on-surface-variant">
        A records found: <span className="font-mono">{result.aRecords.join(', ') || 'none'}</span>
      </p>
    </div>
  )
}

export function DomainsTab({ schoolId }: { schoolId: string }) {
  const queryClient = useQueryClient()
  const [hostname, setHostname] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [verifications, setVerifications] = useState<Record<string, DomainVerification>>({})

  const query = useQuery<DomainListResponse>({
    queryKey: ['domains', schoolId],
    queryFn: () => apiFetch<DomainListResponse>(`/schools/${schoolId}/domains`),
  })

  const addMutation = useMutation({
    mutationFn: (value: string) =>
      apiFetch<DomainAddResponse>(`/schools/${schoolId}/domains`, {
        method: 'POST',
        body: { hostname: value },
      }),
    onSuccess: (result) => {
      setHostname('')
      setError(null)
      setNotice(`Added ${result.domain.hostname}. Add the DNS records below, then verify.`)
      queryClient.invalidateQueries({ queryKey: ['domains', schoolId] })
    },
  })

  const verifyMutation = useMutation({
    mutationFn: (domainId: string) =>
      apiFetch<DomainVerifyResponse>(`/schools/${schoolId}/domains/${domainId}/verify`, {
        method: 'POST',
      }),
    onSuccess: (result) => {
      setError(null)
      setVerifications((current) => ({ ...current, [result.domain.id]: result.verification }))
      setNotice(
        result.verification.verified
          ? `${result.domain.hostname} is verified and live.`
          : `${result.domain.hostname} is not verified yet — check the DNS records below.`,
      )
      queryClient.invalidateQueries({ queryKey: ['domains', schoolId] })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (domainId: string) =>
      apiFetch<undefined>(`/schools/${schoolId}/domains/${domainId}`, { method: 'DELETE' }),
    onSuccess: () => {
      setError(null)
      setNotice('Custom domain removed.')
      queryClient.invalidateQueries({ queryKey: ['domains', schoolId] })
    },
  })

  function errorMessage(fallback: string): string {
    const details = errorDetails(addMutation.error)
    if (details.length > 0) return details.map((detail) => detail.message).join(' ')
    for (const mutation of [addMutation, verifyMutation, deleteMutation]) {
      if (mutation.error instanceof ApiError) return mutation.error.message
    }
    return fallback
  }

  if (query.isPending) {
    return <p className="font-body text-body-md text-on-surface-variant">Loading domains…</p>
  }

  if (query.isError || !query.data) {
    return <Alert>We could not load your domains. Try refreshing the page.</Alert>
  }

  const { baseDomain, subdomain, domains } = query.data
  const isLocalDev = baseDomain === 'localhost'
  const hostnameError = errorDetails(addMutation.error).find((d) => d.path === 'hostname')?.message

  return (
    <div className="flex flex-col gap-lg">
      {isLocalDev && (
        <Alert tone="info">
          Testing without a domain? Use a free local address ending in .test (for example{' '}
          <span className="font-mono">school.test</span>). Add{' '}
          <span className="font-mono">127.0.0.1 school.test</span> to your /etc/hosts file, add{' '}
          <span className="font-mono">school.test</span> below, then click Verify. Once verified, open{' '}
          <span className="font-mono">http://school.test:5173</span> in your browser.
        </Alert>
      )}
      {error && <Alert>{errorMessage('A domain action failed. Try again.')}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <div className="flex flex-wrap items-center justify-between gap-sm">
          <h2 className="font-title text-title-lg text-on-surface">Your built-in school address</h2>
          <StatusBadge status="VERIFIED" />
        </div>
        <p className="mt-sm font-headline text-headline-sm text-primary">{subdomain.hostname}</p>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Ready to use as soon as your public site has published pages.
        </p>
        <DnsInstructions instructions={subdomain.instructions} />
      </section>

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <h2 className="font-title text-title-lg text-on-surface">Custom domains</h2>
        <p className="mt-xs font-body text-body-sm text-on-surface-variant">
          Link a domain you own, such as <span className="font-mono">www.yourschool.edu.ng</span>.
        </p>

        <form
          onSubmit={(event) => {
            event.preventDefault()
            setError(null)
            setNotice(null)
            addMutation.mutate(hostname.trim())
          }}
          className="mt-lg flex flex-col gap-sm sm:flex-row sm:items-start"
          noValidate
        >
          <TextField
            id="custom-domain"
            label="Domain name"
            placeholder="www.yourschool.edu.ng"
            value={hostname}
            error={hostnameError}
            onChange={(event) => setHostname(event.target.value)}
            className="flex-1"
          />
          <button
            type="submit"
            disabled={addMutation.isPending}
            className={`${buttonClass} sm:mt-[26px]`}
          >
            {addMutation.isPending ? 'Adding…' : 'Add domain'}
          </button>
        </form>

        <div className="mt-xl flex flex-col gap-md">
          {domains.length === 0 ? (
            <p className="rounded-xl border border-dashed border-outline-variant bg-surface-container-low p-lg font-body text-body-md text-on-surface-variant">
              No custom domains linked yet.
            </p>
          ) : (
            domains.map((domain: DomainInfo) => (
              <article
                key={domain.id}
                className="rounded-2xl border border-outline-variant/80 bg-surface-container-low p-lg"
              >
                <div className="flex flex-wrap items-center justify-between gap-sm">
                  <div className="flex items-center gap-sm">
                    <h3 className="font-title text-title-md text-on-surface">{domain.hostname}</h3>
                    <StatusBadge status={domain.status} />
                  </div>
                  <div className="flex items-center gap-sm">
                    <button
                      type="button"
                      disabled={verifyMutation.isPending || deleteMutation.isPending}
                      onClick={() => {
                        setError(null)
                        setNotice(null)
                        verifyMutation.mutate(domain.id)
                      }}
                      className={secondaryButtonClass}
                    >
                      {verifyMutation.isPending && verifyMutation.variables === domain.id
                        ? 'Verifying…'
                        : 'Verify'}
                    </button>
                    <button
                      type="button"
                      disabled={deleteMutation.isPending}
                      onClick={() => {
                        if (!window.confirm(`Remove ${domain.hostname}?`)) return
                        setError(null)
                        setNotice(null)
                        deleteMutation.mutate(domain.id)
                      }}
                      className="inline-flex h-10 items-center justify-center rounded-full px-md font-label text-label-md text-error hover:bg-error/5 disabled:opacity-60"
                    >
                      Delete
                    </button>
                  </div>
                </div>
                {domain.instructions && <DnsInstructions instructions={domain.instructions} />}
                {verifications[domain.id] && (
                  <VerificationResult result={verifications[domain.id]!} />
                )}
              </article>
            ))
          )}
        </div>

        <p className="mt-lg font-body text-body-sm text-on-surface-variant">
          {isLocalDev
            ? 'Built-in addresses like demo.localhost work without any hosts-file entry because browsers resolve *.localhost automatically. Custom domains on local dev use /etc/hosts over HTTP.'
            : 'In production, point your custom domain with a CNAME to your school subdomain. HTTPS certificates for custom domains are handled at your reverse proxy or edge (for example Cloudflare for SaaS or Caddy) — see docs/DEPLOYMENT.md.'}
        </p>
      </section>
    </div>
  )
}
