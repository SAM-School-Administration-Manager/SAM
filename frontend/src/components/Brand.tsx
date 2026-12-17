import brandLogo from '../assets/logos/brand-logo.svg'

export function BrandMark({ className = 'h-10 w-10' }: { className?: string }) {
  return (
    <img
      src={brandLogo}
      alt=""
      aria-hidden="true"
      className={`shrink-0 select-none drop-shadow-[0_4px_8px_rgba(24,30,75,0.18)] ${className}`}
    />
  )
}

type LogoProps = {
  /** Hide the divider and tagline on small screens (used in navigation headers). */
  compact?: boolean
  className?: string
}

export function Logo({ compact = false, className = '' }: LogoProps) {
  return (
    <span className={`inline-flex items-center gap-3 ${className}`}>
      <span className="inline-flex items-baseline">
        <span className="font-brand text-[30px] leading-none font-extrabold tracking-[-0.02em] text-primary">
          SAM
        </span>
        <span
          className="ml-[3px] inline-block h-[7px] w-[7px] rounded-full bg-secondary"
          aria-hidden="true"
        />
      </span>
      <span
        className={`${compact ? 'hidden sm:block' : ''} h-7 w-[1.5px] rounded-full bg-primary/75`}
        aria-hidden="true"
      />
      <span
        className={`${compact ? 'hidden sm:flex' : 'flex'} flex-col justify-center font-tagline text-[12.5px] font-semibold uppercase leading-[1.38] tracking-[0.16em] text-primary`}
      >
        <span>SCHOOL</span>
        <span>ADMINISTRATION</span>
        <span>MANAGER</span>
      </span>
    </span>
  )
}
