import type { OutboxMessage } from '@prisma/client'
import { env } from '../config/env.js'
import { prisma } from '../lib/prisma.js'
import { sendOutboxMessageToProvider } from '../lib/providers/index.js'

export type OutboxSendFn = (message: OutboxMessage) => Promise<void>

export type ProcessOutboxOptions = {
  now?: Date
  batchSize?: number
  send?: OutboxSendFn
  schoolId?: string
}

export type ProcessOutboxResult = {
  processed: number
  sent: number
  retried: number
  failed: number
}

const BASE_BACKOFF_MS = 1_000
const MAX_BACKOFF_MS = 60 * 60 * 1_000

export function outboxBackoffMs(attempts: number): number {
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** Math.max(0, attempts))
}

async function defaultSend(message: OutboxMessage): Promise<void> {
  await sendOutboxMessageToProvider({
    provider: message.provider,
    recipient: message.recipient,
    subject: message.subject,
    body: message.body,
    kind: message.kind,
    messageId: message.id,
  })
}

/**
 * Claims a batch of due queued outbox messages, sends them through the
 * configured provider drivers, and records SENT / retry-with-backoff / FAILED.
 */
export async function processOutboxBatch(
  options: ProcessOutboxOptions = {},
): Promise<ProcessOutboxResult> {
  const now = options.now ?? new Date()
  const batchSize = options.batchSize ?? 25
  const send = options.send ?? defaultSend

  const due = await prisma.outboxMessage.findMany({
    where: {
      status: 'QUEUED',
      ...(options.schoolId ? { schoolId: options.schoolId } : {}),
      OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
    },
    orderBy: [{ createdAt: 'asc' }],
    take: batchSize,
  })

  let sent = 0
  let retried = 0
  let failed = 0

  for (const message of due) {
    const claimed = await prisma.outboxMessage.updateMany({
      where: { id: message.id, status: 'QUEUED', attempts: message.attempts },
      data: { attempts: { increment: 1 } },
    })
    if (claimed.count === 0) continue

    const attempts = message.attempts + 1

    try {
      await send(message)
      const sentAt = new Date()
      await prisma.outboxMessage.update({
        where: { id: message.id },
        data: {
          status: 'SENT',
          sentAt,
          lastError: null,
          nextAttemptAt: null,
        },
      })
      sent += 1
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message.slice(0, 500) : 'Unknown delivery error'
      if (attempts >= message.maxAttempts) {
        await prisma.outboxMessage.update({
          where: { id: message.id },
          data: {
            status: 'FAILED',
            lastError: errorMessage,
            nextAttemptAt: null,
          },
        })
        failed += 1
      } else {
        await prisma.outboxMessage.update({
          where: { id: message.id },
          data: {
            lastError: errorMessage,
            nextAttemptAt: new Date(now.getTime() + outboxBackoffMs(attempts)),
          },
        })
        retried += 1
      }
    }
  }

  return { processed: due.length, sent, retried, failed }
}

let timer: NodeJS.Timeout | null = null
let ticking = false

export function startOutboxWorker(): void {
  if (env.NODE_ENV === 'test' || timer) return
  timer = setInterval(async () => {
    if (ticking) return
    ticking = true
    try {
      await processOutboxBatch()
    } catch (error) {
      console.error('[outbox] batch failed', error)
    } finally {
      ticking = false
    }
  }, env.OUTBOX_POLL_MS)
  timer.unref?.()
}

export function stopOutboxWorker(): void {
  if (!timer) return
  clearInterval(timer)
  timer = null
}
