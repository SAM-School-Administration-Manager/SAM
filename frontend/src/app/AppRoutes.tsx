import { Route, Routes } from 'react-router-dom'
import { AdminLayout } from '../layouts/AdminLayout'
import { DashboardPage } from '../pages/admin/DashboardPage'
import { LandingPage } from '../pages/marketing/LandingPage'
import { LoginPage } from '../pages/marketing/LoginPage'
import { SignupPage } from '../pages/marketing/SignupPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { OnboardingPage } from '../pages/onboarding/OnboardingPage'
import { RedirectIfAuthenticated, RequireAuth, RequireOnboardingComplete, RequireRole } from './guards'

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
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
