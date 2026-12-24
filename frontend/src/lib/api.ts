import { clearTokens, getAccessToken, getRefreshToken, setTokens } from './tokenStore'

export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(
  /\/$/,
  '',
)

export type ValidationDetail = {
  path: string
  message: string
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details?: ValidationDetail[]

  constructor(status: number, code: string, message: string, details?: ValidationDetail[]) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export function fieldErrorsFrom(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError) || !error.details) return {}
  const errors: Record<string, string> = {}
  for (const detail of error.details) {
    if (detail.path && !errors[detail.path]) {
      errors[detail.path] = detail.message
    }
  }
  return errors
}

let sessionExpiredHandler: (() => void) | null = null

export function setSessionExpiredHandler(handler: (() => void) | null): void {
  sessionExpiredHandler = handler
}

function expireSession(): void {
  clearTokens()
  sessionExpiredHandler?.()
}

let refreshInFlight: Promise<boolean> | null = null

async function requestRefresh(): Promise<boolean> {
  const refreshToken = getRefreshToken()
  if (!refreshToken) {
    expireSession()
    return false
  }

  try {
    const response = await fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    })
    if (!response.ok) {
      expireSession()
      return false
    }
    const data = (await response.json()) as { accessToken: string; refreshToken: string }
    setTokens(data)
    return true
  } catch {
    expireSession()
    return false
  }
}

function refreshTokens(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = requestRefresh().finally(() => {
      refreshInFlight = null
    })
  }
  return refreshInFlight
}

type RequestOptions = {
  method?: string
  body?: unknown
  auth?: boolean
}

async function send(path: string, options: RequestOptions): Promise<Response> {
  const { method = 'GET', body, auth = true } = options
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined && !isFormData) {
    headers['Content-Type'] = 'application/json'
  }
  if (auth) {
    const token = getAccessToken()
    if (token) {
      headers.Authorization = `Bearer ${token}`
    }
  }
  return fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : isFormData ? (body as FormData) : JSON.stringify(body),
  })
}

async function parseError(response: Response): Promise<ApiError> {
  try {
    const data = (await response.json()) as {
      error?: { code?: string; message?: string; details?: ValidationDetail[] }
    }
    if (data.error) {
      return new ApiError(
        response.status,
        data.error.code ?? 'HTTP_ERROR',
        data.error.message ?? 'Something went wrong',
        data.error.details,
      )
    }
  } catch {
    // Non-JSON error body.
  }
  return new ApiError(response.status, 'HTTP_ERROR', `Request failed (${response.status})`)
}

export async function apiFetch<T>(
  path: string,
  options: RequestOptions = {},
  retried = false,
): Promise<T> {
  const { auth = true } = options

  if (auth && !getAccessToken() && getRefreshToken()) {
    const refreshed = await refreshTokens()
    if (!refreshed) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Session expired')
    }
  }

  const response = await send(path, options)

  if (response.status === 401 && auth && !retried && getRefreshToken()) {
    const refreshed = await refreshTokens()
    if (refreshed) {
      return apiFetch<T>(path, options, true)
    }
  }

  if (!response.ok) {
    throw await parseError(response)
  }

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}

export type DownloadResult = {
  blob: Blob
  filename: string
}

function filenameFromDisposition(value: string | null): string {
  if (!value) return 'download'
  const match = /filename\*?=(?:UTF-8''|")?([^";]+)/i.exec(value)
  if (!match?.[1]) return 'download'
  try {
    return decodeURIComponent(match[1].replace(/"$/, ''))
  } catch {
    return match[1].replace(/"$/, '')
  }
}

export async function apiDownload(path: string, retried = false): Promise<DownloadResult> {
  if (!getAccessToken() && getRefreshToken()) {
    const refreshed = await refreshTokens()
    if (!refreshed) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Session expired')
    }
  }

  const headers: Record<string, string> = { Accept: 'application/octet-stream' }
  const token = getAccessToken()
  if (token) headers.Authorization = `Bearer ${token}`

  const response = await fetch(`${API_URL}${path}`, { headers })

  if (response.status === 401 && !retried && getRefreshToken()) {
    const refreshed = await refreshTokens()
    if (refreshed) return apiDownload(path, true)
  }

  if (!response.ok) {
    throw await parseError(response)
  }

  return {
    blob: await response.blob(),
    filename: filenameFromDisposition(response.headers.get('Content-Disposition')),
  }
}

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
