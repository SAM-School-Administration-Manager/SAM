import { createContext } from 'react'
import type {
  AcceptInviteInput,
  AuthUser,
  LoginInput,
  SchoolSummary,
  SessionPayload,
  SignupInput,
} from './types'

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated'

export type AuthContextValue = {
  status: AuthStatus
  user: AuthUser | null
  schools: SchoolSummary[]
  activeSchool: SchoolSummary | null
  onboardingRequired: boolean
  login: (input: LoginInput) => Promise<SessionPayload>
  signup: (input: SignupInput) => Promise<SessionPayload>
  acceptInvite: (input: AcceptInviteInput) => Promise<SessionPayload>
  logout: () => Promise<void>
  reloadMe: () => Promise<void>
  changePassword: (input: { currentPassword: string; newPassword: string }) => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
