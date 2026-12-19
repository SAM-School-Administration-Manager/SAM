import { Link } from 'react-router-dom'
import { Logo } from '../components/Brand'

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-lg bg-surface px-lg py-3xl text-center">
      <Link
        to="/"
        className="inline-flex items-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        aria-label="SAM — School Administration Manager"
      >
        <Logo />
      </Link>
      <div className="max-w-md">
        <p className="font-label text-label-sm uppercase text-accent">404</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          We couldn&apos;t find that page
        </h1>
        <p className="mt-sm font-body text-body-md text-on-surface-variant">
          The link may be out of date, or the page may belong to a school site that hasn&apos;t been
          published yet.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-md">
        <Link
          to="/"
          className="inline-flex h-12 items-center justify-center rounded-full border border-primary/80 bg-surface px-xl font-label text-label-md text-primary transition-colors duration-150 hover:bg-primary hover:text-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          Back to home
        </Link>
        <Link
          to="/signup"
          className="inline-flex h-12 items-center justify-center rounded-full bg-secondary px-xl font-label text-label-lg text-on-secondary shadow-lg shadow-secondary/25 transition-colors duration-150 hover:bg-secondary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        >
          Get started
        </Link>
      </div>
    </div>
  )
}
