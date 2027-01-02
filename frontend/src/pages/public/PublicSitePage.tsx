import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { SchoolSiteUnavailable, usePublicSite } from '../../components/site/PublicSiteLayout'
import { SiteBlockRenderer } from '../../components/site/SiteBlockRenderer'
import { apiFetch } from '../../lib/api'
import type { PublicPageResponse } from '../../lib/types'
import { NotFoundPage } from '../NotFoundPage'

const RESERVED_APP_SLUGS = new Set([
  'login',
  'signup',
  'forgot-password',
  'reset-password',
  'accept-invite',
  'onboarding',
  'admin',
  'staff',
  'student',
  'fees',
])

export function PublicSitePage() {
  const { pageSlug } = useParams<{ pageSlug?: string }>()
  const { profile } = usePublicSite()

  const isReserved = Boolean(pageSlug && RESERVED_APP_SLUGS.has(pageSlug.toLowerCase()))
  const targetSlug = pageSlug ?? profile.homePageSlug
  const schoolSlug = profile.school.slug

  const query = useQuery<PublicPageResponse>({
    queryKey: ['public-page', schoolSlug, targetSlug],
    queryFn: () =>
      apiFetch<PublicPageResponse>(
        `/public/sites/${encodeURIComponent(schoolSlug)}/pages/${encodeURIComponent(targetSlug ?? '')}`,
        { auth: false },
      ),
    enabled: !isReserved && Boolean(targetSlug),
    retry: false,
  })

  useEffect(() => {
    const data = query.data
    const title = data?.page.seoTitle || data?.page.title
    if (data && title) {
      document.title = `${title} — ${data.school.name}`
    }
  }, [query.data])

  if (isReserved) return <NotFoundPage />

  if (!targetSlug || query.isError) {
    return <SchoolSiteUnavailable />
  }

  if (query.isPending || !query.data) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="font-body text-body-md text-on-surface-variant">Loading page…</p>
      </div>
    )
  }

  const { page, school } = query.data
  const blocks = [...page.blocks].sort((a, b) => a.order - b.order)

  return (
    <div>
      {blocks.length === 0 ? (
        <div className="mx-auto max-w-5xl px-md py-3xl text-center md:px-xl">
          <h1 className="font-headline text-headline-md text-on-surface">{page.title}</h1>
          <p className="mt-md font-body text-body-md text-on-surface-variant">
            This page does not have any published content yet.
          </p>
        </div>
      ) : (
        blocks.map((block) => (
          <SiteBlockRenderer
            key={block.id}
            block={block}
            schoolSlug={school.slug}
            schoolName={school.name}
            settings={school.settings}
          />
        ))
      )}
    </div>
  )
}
