import { ChannelManager } from '../../components/channels/ChannelManager'

export function AdminChannelsPage() {
  return (
    <div className="flex flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Account</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Recovery & announcement channels
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          Verify at least one email, SMS or WhatsApp channel here. Password reset links and school
          notifications are only sent to verified channels.
        </p>
      </div>

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <ChannelManager onVerified={undefined} />
      </section>
    </div>
  )
}
