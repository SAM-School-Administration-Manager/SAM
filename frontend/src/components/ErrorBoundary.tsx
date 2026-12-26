import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Logo } from './Brand'

type ErrorBoundaryProps = {
  children: ReactNode
  fallback?: ReactNode
}

type ErrorBoundaryState = {
  hasError: boolean
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Unhandled UI error', error, info)
  }

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children
    if (this.props.fallback) return this.props.fallback

    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-md bg-surface-container-low px-lg py-xl text-center">
        <div className="rounded-3xl border border-outline-variant/70 bg-surface px-lg py-xl shadow-xl shadow-primary/10 sm:px-2xl">
          <div className="flex justify-center">
            <Logo />
          </div>
          <p className="mt-xl font-label text-label-sm uppercase text-accent">Unexpected error</p>
          <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
            Something went wrong
          </h1>
          <p className="mx-auto mt-sm max-w-md text-pretty font-body text-body-md text-on-surface-variant">
            An unexpected error interrupted this page. Your data is safe — reload the page or
            return to the home screen to continue.
          </p>
          <div className="mt-lg flex flex-wrap items-center justify-center gap-sm">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-xl font-label text-label-md text-on-primary transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              Reload
            </button>
            <a
              href="/"
              className="inline-flex h-11 items-center justify-center rounded-full border border-outline-variant bg-surface px-xl font-label text-label-md text-primary transition-colors duration-150 hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              Go home
            </a>
          </div>
        </div>
      </div>
    )
  }
}
