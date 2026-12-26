import { createContext } from 'react'
import type {
  AuthUser,
  InviteAcceptResult,
  LoginInput,
  OnboardingState,
  SchoolSummary,
  SessionPayload,
  SignupInput,
  StudentLoginInput,
} from './types'

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated'

export type AuthContextValue = {
  status: AuthStatus
  user: AuthUser | null
  schools: SchoolSummary[]
  activeSchool: SchoolSummary | null
  onboarding: OnboardingState | null
  login: (input: LoginInput) => Promise<SessionPayload>
  studentLogin: (input: StudentLoginInput) => Promise<SessionPayload>
  acceptInvite: (
    token: string,
    input: { name: string; password: string },
  ) => Promise<InviteAcceptResult>
  signup: (input: SignupInput) => Promise<SessionPayload>
  logout: () => Promise<void>
  reloadMe: () => Promise<void>
  changePassword: (input: { currentPassword: string; newPassword: string }) => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
