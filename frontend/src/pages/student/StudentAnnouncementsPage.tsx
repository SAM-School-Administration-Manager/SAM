import { AnnouncementFeed } from '../../components/announcements/AnnouncementFeed'
import { NotificationsInbox } from '../../components/notifications/NotificationsInbox'

export function StudentAnnouncementsPage() {
  return (
    <div className="flex flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Student portal</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Announcements
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          School notices and announcements from your class, with read tracking and your notification
          inbox.
        </p>
      </div>

      <AnnouncementFeed />
      <NotificationsInbox title="Your notifications" />
    </div>
  )
}
