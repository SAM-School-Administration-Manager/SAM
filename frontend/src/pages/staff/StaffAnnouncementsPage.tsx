import { AnnouncementComposer } from '../../components/announcements/AnnouncementComposer'
import { AnnouncementFeed } from '../../components/announcements/AnnouncementFeed'
import { MyAnnouncementsPanel } from '../../components/announcements/MyAnnouncementsPanel'
import { NotificationsInbox } from '../../components/notifications/NotificationsInbox'

export function StaffAnnouncementsPage() {
  return (
    <div className="flex flex-col gap-lg">
      <div>
        <p className="font-label text-label-sm uppercase text-accent">Staff portal</p>
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
          Announcements
        </h1>
        <p className="mt-xs font-body text-body-md text-on-surface-variant">
          Post notices to your assigned classes, read school announcements and manage your inbox.
        </p>
      </div>

      <AnnouncementComposer mode="staff" />
      <MyAnnouncementsPanel />
      <AnnouncementFeed />
      <NotificationsInbox title="Your notifications" />
    </div>
  )
}
