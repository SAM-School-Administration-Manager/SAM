import { Navigate, Route, Routes } from 'react-router-dom'
import { AdminLayout } from '../layouts/AdminLayout'
import { StaffLayout } from '../layouts/StaffLayout'
import { StudentLayout } from '../layouts/StudentLayout'
import { AcademicsPage } from '../pages/admin/AcademicsPage'
import { DashboardPage } from '../pages/admin/DashboardPage'
import { SettingsPage } from '../pages/admin/SettingsPage'
import { StaffPage } from '../pages/admin/StaffPage'
import { StudentsPage } from '../pages/admin/StudentsPage'
import { AcceptInvitePage } from '../pages/marketing/AcceptInvitePage'
import { LandingPage } from '../pages/marketing/LandingPage'
import { LoginPage } from '../pages/marketing/LoginPage'
import { SignupPage } from '../pages/marketing/SignupPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { OnboardingPage } from '../pages/onboarding/OnboardingPage'
import { StaffHomePage } from '../pages/staff/StaffHomePage'
import { StudentChannelsPage } from '../pages/student/StudentChannelsPage'
import { StudentHomePage } from '../pages/student/StudentHomePage'
import { StudentOnboardingChannelPage } from '../pages/student/StudentOnboardingChannelPage'
import { StudentOnboardingPasswordPage } from '../pages/student/StudentOnboardingPasswordPage'
import { currentSchoolSlug } from '../lib/slug'
import {
  RedirectIfAuthenticated,
  RequireAuth,
  RequireOnboardingComplete,
  RequireRole,
  RequireStudentOnboardingStep,
} from './guards'

export function AppRoutes() {
  const schoolSlug = currentSchoolSlug()

  return (
    <Routes>
      <Route path="/" element={schoolSlug ? <Navigate to="/login" replace /> : <LandingPage />} />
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
        <Route path="academics" element={<AcademicsPage />} />
        <Route path="students" element={<StudentsPage />} />
        <Route path="staff" element={<StaffPage />} />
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
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
