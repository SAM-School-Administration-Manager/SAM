export type TokenPair = {
  accessToken: string
  refreshToken: string
}

const REFRESH_KEY = 'sam.refreshToken'

let accessToken: string | null = null

export function getAccessToken(): string | null {
  return accessToken
}

export function getRefreshToken(): string | null {
  try {
    return window.localStorage.getItem(REFRESH_KEY)
  } catch {
    return null
  }
}

export function setTokens(pair: TokenPair): void {
  accessToken = pair.accessToken
  try {
    window.localStorage.setItem(REFRESH_KEY, pair.refreshToken)
  } catch {
    // Storage unavailable (private mode); the session still works until reload.
  }
}

export function clearTokens(): void {
  accessToken = null
  try {
    window.localStorage.removeItem(REFRESH_KEY)
  } catch {
    // Ignore storage errors.
  }
}
