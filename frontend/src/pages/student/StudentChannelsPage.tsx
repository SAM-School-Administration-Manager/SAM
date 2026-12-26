import { ChannelManager } from '../../components/channels/ChannelManager'

export function StudentChannelsPage() {
  return (
    <div className="flex flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Profile</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Announcement channels
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          Add and verify the email, SMS or WhatsApp channels that should receive school notices.
        </p>
      </div>

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <ChannelManager onVerified={undefined} />
      </section>
    </div>
  )
}
