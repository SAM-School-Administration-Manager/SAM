import { useEffect } from 'react'
import { LandingCapabilities } from '../../components/landing/LandingCapabilities'
import { LandingFooter } from '../../components/landing/LandingFooter'
import { LandingHero } from '../../components/landing/LandingHero'
import { LandingHowItWorks } from '../../components/landing/LandingHowItWorks'
import { LandingNav } from '../../components/landing/LandingNav'
import { LandingSchoolSites } from '../../components/landing/LandingSchoolSites'
import { LandingWhySam } from '../../components/landing/LandingWhySam'

export function LandingPage() {
  useEffect(() => {
    if (window.location.hash === '' || window.location.hash === '#/') {
      window.scrollTo({ top: 0 })
    }
  }, [])

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip selection:bg-surface-container-high selection:text-primary">
      {/* Warm organic cream backdrop on top-right */}
      <div
        className="pointer-events-none absolute right-0 top-0 -z-10 h-[700px] w-full max-w-3xl overflow-hidden"
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 760 720"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-full w-full object-cover object-right-top"
        >
          <path
            d="M126.5 0H760V690.5C642 706 541 642 479 583C406 513.5 349 524 261 487.5C157.5 444.5 144 328 119 231C97.5 147.5 42 54 126.5 0Z"
            fill="#FFF1DA"
          />
        </svg>
      </div>

      <LandingNav />

      <main className="flex-1">
        <LandingHero />
        <LandingCapabilities />
        <LandingSchoolSites />
        <LandingHowItWorks />
        <LandingWhySam />
      </main>

      <LandingFooter />
    </div>
  )
}
