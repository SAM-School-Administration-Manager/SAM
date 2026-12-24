import { Route, Routes } from 'react-router-dom'
import { AdminLayout } from '../layouts/AdminLayout'
import { AcademicsPage } from '../pages/admin/AcademicsPage'
import { CredentialSlipsPage } from '../pages/admin/CredentialSlipsPage'
import { DashboardPage } from '../pages/admin/DashboardPage'
import { SchoolSettingsPage } from '../pages/admin/SchoolSettingsPage'
import { StaffPage } from '../pages/admin/StaffPage'
import { StudentsPage } from '../pages/admin/StudentsPage'
import { LandingPage } from '../pages/marketing/LandingPage'
import { LoginPage } from '../pages/marketing/LoginPage'
import { SignupPage } from '../pages/marketing/SignupPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { OnboardingPage } from '../pages/onboarding/OnboardingPage'
import { AcceptInvitePage } from '../pages/staff/AcceptInvitePage'
import { StaffHomePage } from '../pages/staff/StaffHomePage'
import { StudentChannelPage } from '../pages/student/StudentChannelPage'
import { StudentHomePage } from '../pages/student/StudentHomePage'
import { StudentPasswordPage } from '../pages/student/StudentPasswordPage'
import {
  RedirectIfAuthenticated,
  RequireAuth,
  RequireOnboardingComplete,
  RequireRole,
  RequireStudentOnboardingStep,
} from './guards'

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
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
        path="/student/onboarding/password"
        element={
          <RequireAuth>
            <RequireStudentOnboardingStep step="password">
              <StudentPasswordPage />
            </RequireStudentOnboardingStep>
          </RequireAuth>
        }
      />
      <Route
        path="/student/onboarding/channel"
        element={
          <RequireAuth>
            <RequireStudentOnboardingStep step="channel">
              <StudentChannelPage />
            </RequireStudentOnboardingStep>
          </RequireAuth>
        }
      />
      <Route
        path="/student"
        element={
          <RequireAuth>
            <RequireOnboardingComplete>
              <RequireRole roles={['STUDENT']}>
                <StudentHomePage />
              </RequireRole>
            </RequireOnboardingComplete>
          </RequireAuth>
        }
      />
      <Route
        path="/staff"
        element={
          <RequireAuth>
            <RequireOnboardingComplete>
              <RequireRole roles={['STAFF']}>
                <StaffHomePage />
              </RequireRole>
            </RequireOnboardingComplete>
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
        <Route path="settings" element={<SchoolSettingsPage />} />
        <Route path="academics" element={<AcademicsPage />} />
        <Route path="students" element={<StudentsPage />} />
        <Route path="students/credentials" element={<CredentialSlipsPage />} />
        <Route path="staff" element={<StaffPage />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
