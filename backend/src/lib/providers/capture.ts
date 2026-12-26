import type { CapturedProviderMessage, OutboxProviderMessage } from './types.js'

const captured: CapturedProviderMessage[] = []

export function recordProviderMessage(message: OutboxProviderMessage): void {
  captured.push({ ...message, sentAt: new Date() })
}

export function getCapturedProviderMessages(): CapturedProviderMessage[] {
  return captured.slice()
}

export function clearCapturedProviderMessages(): void {
  captured.length = 0
}
