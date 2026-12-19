import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  API_URL,
  ApiError,
  apiFetch,
  fieldErrorsFrom,
  setSessionExpiredHandler,
} from './api'
import { clearTokens, getAccessToken, getRefreshToken, setTokens } from './tokenStore'

function jsonResponse(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  } as Response
}

describe('apiFetch', () => {
  beforeEach(() => {
    clearTokens()
    setSessionExpiredHandler(null)
  })

  it('sends the bearer token for authenticated requests', async () => {
    setTokens({ accessToken: 'access-1', refreshToken: 'refresh-1' })
    const fetchMock = vi.fn(async () => jsonResponse({ ok: true }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await apiFetch<{ ok: boolean }>('/schools/school-1')

    expect(result).toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/schools/school-1`,
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ Authorization: 'Bearer access-1' }),
      }),
    )
  })

  it('refreshes once on 401 and retries with the new access token', async () => {
    setTokens({ accessToken: 'expired-access', refreshToken: 'refresh-1' })
    const calls: Array<{ url: string; method: string; auth?: string }> = []
    let schoolAttempts = 0
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const headers = (init?.headers ?? {}) as Record<string, string>
      calls.push({ url, method, auth: headers.Authorization })

      if (url === `${API_URL}/schools/school-1`) {
        schoolAttempts += 1
        if (schoolAttempts === 1) {
          return jsonResponse({ error: { code: 'TOKEN_EXPIRED', message: 'expired' } }, 401)
        }
        if (headers.Authorization === 'Bearer fresh-access') {
          return jsonResponse({ id: 'school-1' })
        }
      }
      if (url === `${API_URL}/auth/refresh`) {
        return jsonResponse({ accessToken: 'fresh-access', refreshToken: 'refresh-2' })
      }
      throw new Error(`Unexpected request ${method} ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const result = await apiFetch<{ id: string }>('/schools/school-1')

    expect(result).toEqual({ id: 'school-1' })
    expect(calls).toEqual([
      { url: `${API_URL}/schools/school-1`, method: 'GET', auth: 'Bearer expired-access' },
      { url: `${API_URL}/auth/refresh`, method: 'POST', auth: undefined },
      { url: `${API_URL}/schools/school-1`, method: 'GET', auth: 'Bearer fresh-access' },
    ])
    expect(getAccessToken()).toBe('fresh-access')
    expect(getRefreshToken()).toBe('refresh-2')
  })

  it('clears tokens and notifies when refresh fails', async () => {
    setTokens({ accessToken: 'expired-access', refreshToken: 'refresh-1' })
    const onExpired = vi.fn()
    setSessionExpiredHandler(onExpired)
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse({ error: { code: 'INVALID_REFRESH_TOKEN', message: 'nope' } }, 401)
      }
      return jsonResponse({ error: { code: 'TOKEN_EXPIRED', message: 'expired' } }, 401)
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiFetch('/schools/school-1')).rejects.toMatchObject({
      status: 401,
      code: 'TOKEN_EXPIRED',
    })
    expect(onExpired).toHaveBeenCalledTimes(1)
    expect(getAccessToken()).toBeNull()
    expect(getRefreshToken()).toBeNull()
  })

  it('parses validation errors into field errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(
          {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Validation failed',
              details: [{ path: 'email', message: 'Enter a valid email address' }],
            },
          },
          400,
        ),
      ),
    )

    try {
      await apiFetch('/auth/login', {
        method: 'POST',
        body: { email: 'nope', password: '' },
        auth: false,
      })
      expect.unreachable('expected apiFetch to throw')
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError)
      expect((error as ApiError).status).toBe(400)
      expect((error as ApiError).code).toBe('VALIDATION_ERROR')
      expect(fieldErrorsFrom(error)).toEqual({ email: 'Enter a valid email address' })
    }
  })
})
