export type HttpPostOptions = {
  fetchImpl?: typeof fetch
  timeoutMs?: number
  providerLabel: string
}

export async function postJson(
  url: string,
  init: { headers: Record<string, string>; body: unknown },
  options: HttpPostOptions,
): Promise<Response> {
  const fetchImpl = options.fetchImpl ?? fetch
  const timeoutMs = options.timeoutMs ?? 10_000
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetchImpl(url, {
      method: 'POST',
      headers: init.headers,
      body: JSON.stringify(init.body),
      signal: controller.signal,
    })
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(`${options.providerLabel} request timed out after ${timeoutMs}ms`)
    }
    const message = error instanceof Error ? error.message : 'network error'
    throw new Error(`${options.providerLabel} request failed: ${message}`)
  } finally {
    clearTimeout(timer)
  }
}

export async function readErrorDetail(response: Response): Promise<string> {
  try {
    const text = await response.text()
    return text.slice(0, 300)
  } catch {
    return ''
  }
}
