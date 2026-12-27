import { Navigate, Route, Routes } from 'react-router-dom'
import { PublicSiteLayout } from '../components/site/PublicSiteLayout'
import { AdminLayout } from '../layouts/AdminLayout'
import { PlatformLayout } from '../layouts/PlatformLayout'
import { StaffLayout } from '../layouts/StaffLayout'
import { StudentLayout } from '../layouts/StudentLayout'
import { AcademicsPage } from '../pages/admin/AcademicsPage'
import { AdmissionsPage } from '../pages/admin/AdmissionsPage'
import { AdminAnnouncementsPage } from '../pages/admin/AnnouncementsPage'
import { DashboardPage } from '../pages/admin/DashboardPage'
import { BillingCallbackPage } from '../pages/admin/BillingCallbackPage'
import { BillingPage } from '../pages/admin/BillingPage'
import { FeesPage } from '../pages/admin/FeesPage'
import { AdminResultsPage } from '../pages/admin/ResultsPage'
import { AdminChannelsPage } from '../pages/admin/ChannelsPage'
import { SettingsPage } from '../pages/admin/SettingsPage'
import { StaffPage } from '../pages/admin/StaffPage'
import { StudentsPage } from '../pages/admin/StudentsPage'
import { AdminTimetablePage } from '../pages/admin/TimetablePage'
import { WebsitePage } from '../pages/admin/WebsitePage'
import { AcceptInvitePage } from '../pages/marketing/AcceptInvitePage'
import { ForgotPasswordPage } from '../pages/marketing/ForgotPasswordPage'
import { LandingPage } from '../pages/marketing/LandingPage'
import { LoginPage } from '../pages/marketing/LoginPage'
import { ResetPasswordPage } from '../pages/marketing/ResetPasswordPage'
import { PricingPage } from '../pages/marketing/PricingPage'
import { SignupPage } from '../pages/marketing/SignupPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { OnboardingPage } from '../pages/onboarding/OnboardingPage'
import { PlatformAuditLogsPage } from '../pages/platform/PlatformAuditLogsPage'
import { PlatformBillingPage } from '../pages/platform/PlatformBillingPage'
import { PlatformModuleDefaultsPage } from '../pages/platform/PlatformModuleDefaultsPage'
import { PlatformSchoolDetailPage } from '../pages/platform/PlatformSchoolDetailPage'
import { PlatformSchoolsPage } from '../pages/platform/PlatformSchoolsPage'
import { PublicSitePage } from '../pages/public/PublicSitePage'
import { StaffAnnouncementsPage } from '../pages/staff/StaffAnnouncementsPage'
import { StaffChannelsPage } from '../pages/staff/StaffChannelsPage'
import { StaffHomePage } from '../pages/staff/StaffHomePage'
import { StaffScoresPage } from '../pages/staff/StaffScoresPage'
import { StaffTimetablePage } from '../pages/staff/StaffTimetablePage'
import { StudentAnnouncementsPage } from '../pages/student/StudentAnnouncementsPage'
import { StudentChannelsPage } from '../pages/student/StudentChannelsPage'
import { StudentFeesCallbackPage } from '../pages/student/StudentFeesCallbackPage'
import { StudentFeesPage } from '../pages/student/StudentFeesPage'
import { StudentHomePage } from '../pages/student/StudentHomePage'
import { StudentResultsPage } from '../pages/student/StudentResultsPage'
import { StudentTimetablePage } from '../pages/student/StudentTimetablePage'
import { StudentOnboardingChannelPage } from '../pages/student/StudentOnboardingChannelPage'
import { StudentOnboardingPasswordPage } from '../pages/student/StudentOnboardingPasswordPage'
import { isCustomDomainHost } from '../lib/host'
import { currentSchoolSlug } from '../lib/slug'
import {
  RedirectIfAuthenticated,
  RequireAuth,
  RequireOnboardingComplete,
  RequirePlatformAdmin,
  RequireRole,
  RequireStudentOnboardingStep,
} from './guards'

export function AppRoutes() {
  const schoolSlug = currentSchoolSlug()
  const isSchoolSiteHost = Boolean(schoolSlug) || isCustomDomainHost()

  return (
    <Routes>
      {isSchoolSiteHost ? (
        <Route element={<PublicSiteLayout />}>
          <Route index element={<PublicSitePage />} />
          <Route path=":pageSlug" element={<PublicSitePage />} />
        </Route>
      ) : (
        <Route path="/" element={<LandingPage />} />
      )}
      <Route path="/pricing" element={<PricingPage />} />
      <Route
        path="/signup"
        element={
          <RedirectIfAuthenticated to="/onboarding">
            <SignupPage />
          </RedirectIfAuthenticated>
        }
      />
      <Route
        path="/login"
        element={
          <RedirectIfAuthenticated>
            <LoginPage />
          </RedirectIfAuthenticated>
        }
      />
      <Route path="/accept-invite" element={<AcceptInvitePage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route
        path="/onboarding"
        element={
          <RequireAuth>
            <OnboardingPage />
          </RequireAuth>
        }
      />
      <Route
        path="/admin"
        element={
          <RequireAuth>
            <RequireOnboardingComplete>
              <RequireRole roles={['SCHOOL_ADMIN']}>
                <AdminLayout />
              </RequireRole>
            </RequireOnboardingComplete>
          </RequireAuth>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="channels" element={<AdminChannelsPage />} />
        <Route path="academics" element={<AcademicsPage />} />
        <Route path="students" element={<StudentsPage />} />
        <Route path="staff" element={<StaffPage />} />
        <Route path="fees" element={<FeesPage />} />
        <Route path="announcements" element={<AdminAnnouncementsPage />} />
        <Route path="results" element={<AdminResultsPage />} />
        <Route path="admissions" element={<AdmissionsPage />} />
        <Route path="timetable" element={<AdminTimetablePage />} />
        <Route path="website" element={<WebsitePage />} />
        <Route path="billing" element={<BillingPage />} />
        <Route path="billing/callback" element={<BillingCallbackPage />} />
      </Route>
      <Route
        path="/staff"
        element={
          <RequireAuth>
            <RequireOnboardingComplete>
              <RequireRole roles={['STAFF']}>
                <StaffLayout />
              </RequireRole>
            </RequireOnboardingComplete>
          </RequireAuth>
        }
      >
        <Route index element={<StaffHomePage />} />
        <Route path="scores" element={<StaffScoresPage />} />
        <Route path="timetable" element={<StaffTimetablePage />} />
        <Route path="announcements" element={<StaffAnnouncementsPage />} />
        <Route path="channels" element={<StaffChannelsPage />} />
      </Route>
      <Route
        path="/student"
        element={
          <RequireAuth>
            <RequireOnboardingComplete>
              <RequireRole roles={['STUDENT']}>
                <StudentLayout />
              </RequireRole>
            </RequireOnboardingComplete>
          </RequireAuth>
        }
      >
        <Route index element={<StudentHomePage />} />
        <Route path="fees" element={<StudentFeesPage />} />
        <Route path="fees/callback" element={<StudentFeesCallbackPage />} />
        <Route path="results" element={<StudentResultsPage />} />
        <Route path="timetable" element={<StudentTimetablePage />} />
        <Route path="announcements" element={<StudentAnnouncementsPage />} />
        <Route path="channels" element={<StudentChannelsPage />} />
      </Route>
      <Route
        path="/student/onboarding/password"
        element={
          <RequireAuth>
            <RequireStudentOnboardingStep step="password">
              <StudentOnboardingPasswordPage />
            </RequireStudentOnboardingStep>
          </RequireAuth>
        }
      />
      <Route
        path="/student/onboarding/channel"
        element={
          <RequireAuth>
            <RequireStudentOnboardingStep step="channel">
              <StudentOnboardingChannelPage />
            </RequireStudentOnboardingStep>
          </RequireAuth>
        }
      />
      <Route
        path="/platform"
        element={
          <RequireAuth>
            <RequirePlatformAdmin>
              <PlatformLayout />
            </RequirePlatformAdmin>
          </RequireAuth>
        }
      >
        <Route index element={<Navigate to="/platform/schools" replace />} />
        <Route path="schools" element={<PlatformSchoolsPage />} />
        <Route path="schools/:schoolId" element={<PlatformSchoolDetailPage />} />
        <Route path="billing" element={<PlatformBillingPage />} />
        <Route path="audit-logs" element={<PlatformAuditLogsPage />} />
        <Route path="module-defaults" element={<PlatformModuleDefaultsPage />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
