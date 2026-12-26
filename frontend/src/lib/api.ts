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
  readonly details?: unknown

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export function errorDetails(error: unknown): ValidationDetail[] {
  if (!(error instanceof ApiError) || !Array.isArray(error.details)) return []
  return error.details.filter(
    (detail): detail is ValidationDetail =>
      typeof detail === 'object' &&
      detail !== null &&
      typeof (detail as ValidationDetail).path === 'string' &&
      typeof (detail as ValidationDetail).message === 'string',
  )
}

export function feeGatingBalance(error: unknown): number | null {
  if (!(error instanceof ApiError) || error.code !== 'FEE_GATING') return null
  const details = error.details
  if (
    typeof details === 'object' &&
    details !== null &&
    'balance' in details &&
    typeof (details as { balance?: unknown }).balance === 'number'
  ) {
    return (details as { balance: number }).balance
  }
  return null
}

export function fieldErrorsFrom(error: unknown): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const detail of errorDetails(error)) {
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
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined) {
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
    body: body !== undefined ? JSON.stringify(body) : undefined,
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

function authHeaders(auth: boolean): Record<string, string> {
  if (!auth) return {}
  const token = getAccessToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

async function ensureFreshAccessToken(auth: boolean): Promise<void> {
  if (auth && !getAccessToken() && getRefreshToken()) {
    const refreshed = await refreshTokens()
    if (!refreshed) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Session expired')
    }
  }
}

export async function apiUpload<T>(
  path: string,
  formData: FormData,
  options: { method?: string; auth?: boolean } = {},
): Promise<T> {
  const { method = 'POST', auth = true } = options
  const sendRequest = () =>
    fetch(`${API_URL}${path}`, {
      method,
      headers: { Accept: 'application/json', ...authHeaders(auth) },
      body: formData,
    })

  await ensureFreshAccessToken(auth)
  let response = await sendRequest()
  if (response.status === 401 && auth && getRefreshToken()) {
    const refreshed = await refreshTokens()
    if (refreshed) {
      response = await sendRequest()
    }
  }
  if (!response.ok) {
    throw await parseError(response)
  }
  return (await response.json()) as T
}

export type BlobDownload = {
  blob: Blob
  fileName: string | null
}

function fileNameFromDisposition(header: string | null): string | null {
  if (!header) return null
  const starMatch = /filename\*=(?:UTF-8''|")?([^";]+)/i.exec(header)
  if (starMatch?.[1]) {
    try {
      return decodeURIComponent(starMatch[1].trim().replace(/"$/, ''))
    } catch {
      return starMatch[1]
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header)
  return plain?.[1] ?? null
}

export async function apiFetchBlob(
  path: string,
  options: { auth?: boolean } = {},
): Promise<BlobDownload> {
  const { auth = true } = options
  const sendRequest = () => fetch(`${API_URL}${path}`, { headers: authHeaders(auth) })

  await ensureFreshAccessToken(auth)
  let response = await sendRequest()
  if (response.status === 401 && auth && getRefreshToken()) {
    const refreshed = await refreshTokens()
    if (refreshed) {
      response = await sendRequest()
    }
  }
  if (!response.ok) {
    throw await parseError(response)
  }
  return {
    blob: await response.blob(),
    fileName: fileNameFromDisposition(response.headers.get('content-disposition')),
  }
}

export function saveBlob(download: BlobDownload, fallbackName: string): void {
  if (typeof document === 'undefined') return
  const canCreateObjectUrl =
    typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
  const url = canCreateObjectUrl ? URL.createObjectURL(download.blob) : ''
  const link = document.createElement('a')
  link.href = url
  link.download = download.fileName ?? fallbackName
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  if (canCreateObjectUrl && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url)
  }
}

/**
 * Download an authenticated endpoint as a file. Uses the filename from the
 * Content-Disposition header when present, otherwise `fallbackName`.
 */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  const download = await apiFetchBlob(path)
  saveBlob(download, fallbackName)
}

export const apiDownload = downloadFile
