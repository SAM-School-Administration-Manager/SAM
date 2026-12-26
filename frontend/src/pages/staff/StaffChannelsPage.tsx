import { ChannelManager } from '../../components/channels/ChannelManager'

export function StaffChannelsPage() {
  return (
    <div className="flex flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Staff portal</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Announcement channels
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          Manage the verified email, SMS and WhatsApp channels that deliver staff notices and recovery
          messages.
        </p>
      </div>

      <section className="rounded-2xl border border-outline-variant/70 bg-surface p-lg shadow-sm shadow-primary/5">
        <ChannelManager />
      </section>
    </div>
  )
}
