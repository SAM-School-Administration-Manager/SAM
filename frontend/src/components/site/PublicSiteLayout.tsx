import { useQuery } from '@tanstack/react-query'
import { useEffect, useState, type CSSProperties } from 'react'
import { Link, Outlet, useOutletContext } from 'react-router-dom'
import { apiFetch } from '../../lib/api'
import { currentHost, publicSiteHref } from '../../lib/host'
import type { PublicSchoolResponse } from '../../lib/types'

export type PublicSiteContext = {
  profile: PublicSchoolResponse
}

export function usePublicSite(): PublicSiteContext {
  return useOutletContext<PublicSiteContext>()
}

export function SchoolSiteUnavailable() {
  useEffect(() => {
    document.title = 'School site unavailable — SAM'
  }, [])

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-md bg-surface px-md text-center">
      <h1 className="font-headline text-headline-md text-on-surface">School site unavailable</h1>
      <p className="max-w-md font-body text-body-md text-on-surface-variant">
        We could not find an active published website for this address. Check the school address or
        sign in to the SAM portal.
      </p>
      <Link
        to="/login"
        className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-lg font-label text-label-md text-on-primary hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        Go to login
      </Link>
    </div>
  )
}

function SchoolLogo({ url, name }: { url: string | null; name: string }) {
  const [failed, setFailed] = useState(false)
  if (!url || failed) {
    return (
      <span className="font-display text-title-lg font-bold text-primary">{name}</span>
    )
  }
  return (
    <img
      src={url}
      alt={`${name} logo`}
      onError={() => setFailed(true)}
      className="h-12 w-auto max-w-[10rem] object-contain"
    />
  )
}

export function PublicSiteLayout() {
  const query = useQuery<PublicSchoolResponse>({
    queryKey: ['public-school', currentHost()],
    queryFn: () =>
      apiFetch<PublicSchoolResponse>(
        `/public/school?host=${encodeURIComponent(currentHost())}`,
        { auth: false },
      ),
    retry: false,
  })

  useEffect(() => {
    if (query.data) document.title = query.data.school.name
  }, [query.data])

  if (query.isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface">
        <p className="font-body text-body-md text-on-surface-variant">Loading school site…</p>
      </div>
    )
  }

  if (query.isError || !query.data) {
    return <SchoolSiteUnavailable />
  }

  const { school, navigation, homePageSlug } = query.data
  const themeStyle = {
    '--color-primary': school.theme.primaryColor,
    '--color-secondary': school.theme.secondaryColor,
  } as CSSProperties

  return (
    <div style={themeStyle} className="flex min-h-screen flex-col bg-surface text-on-surface">
      <header className="sticky top-0 z-30 border-b border-outline-variant/70 bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-md px-md py-md md:px-xl">
          <Link
            to={publicSiteHref('/')}
            className="inline-flex items-center gap-sm rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label={`${school.name} — home`}
          >
            <SchoolLogo url={school.theme.logoUrl} name={school.name} />
          </Link>
          <nav aria-label="School site navigation" className="flex flex-wrap items-center gap-sm md:gap-md">
            {navigation.map((item) => (
              <Link
                key={item.id}
                to={publicSiteHref(item.isHome || item.slug === homePageSlug ? '/' : `/${item.slug}`)}
                className="rounded-full px-sm py-xs font-label text-label-md text-on-surface-variant transition-colors duration-150 hover:bg-surface-container-low hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {item.title}
              </Link>
            ))}
            {school.modules.sessionsFees && (
              <Link
                to={publicSiteHref('/fees/request')}
                className="rounded-full px-sm py-xs font-label text-label-md text-on-surface-variant transition-colors duration-150 hover:bg-surface-container-low hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Request fee RRR
              </Link>
            )}
            <Link
              to="/login"
              className="inline-flex h-10 items-center justify-center rounded-full bg-primary px-md font-label text-label-md text-on-primary transition-colors duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Portal login
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <Outlet context={{ profile: query.data } satisfies PublicSiteContext} />
      </main>

      <footer className="border-t border-outline-variant/70 bg-primary text-on-primary">
        <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-lg px-md py-2xl md:grid-cols-3 md:px-xl">
          <div>
            <p className="font-display text-title-lg">{school.name}</p>
            {school.settings.motto && (
              <p className="mt-xs font-body text-body-sm opacity-85">{school.settings.motto}</p>
            )}
          </div>
          <div className="font-body text-body-sm opacity-90">
            {school.settings.address && <p>{school.settings.address}</p>}
            {school.settings.contactEmail && (
              <p className="mt-xs">
                <a href={`mailto:${school.settings.contactEmail}`} className="hover:underline">
                  {school.settings.contactEmail}
                </a>
              </p>
            )}
            {school.settings.contactPhone && (
              <p className="mt-xs">
                <a href={`tel:${school.settings.contactPhone}`} className="hover:underline">
                  {school.settings.contactPhone}
                </a>
              </p>
            )}
          </div>
          <div className="flex flex-col items-start gap-xs md:items-end">
            <Link to="/login" className="font-label text-label-md hover:underline">
              Staff & student login
            </Link>
            <p className="font-body text-body-sm opacity-75">Powered by SAM</p>
          </div>
        </div>
      </footer>
    </div>
  )
}
