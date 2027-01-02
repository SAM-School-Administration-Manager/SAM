import { createHash, randomInt } from 'node:crypto'
import { env } from '../../config/env.js'
import { AppError } from '../../lib/errors.js'

export type RemitaMode = 'MOCK' | 'LIVE'

export type RemitaCredentials = {
  merchantId: string
  serviceTypeId: string
  apiKey: string
}

export type RemitaRrrStatus = 'PENDING' | 'PAID' | 'FAILED' | 'UNKNOWN'

export type CreateRemitaRrrInput = {
  orderId: string
  amount: number
  payerName: string
  payerEmail: string
  payerPhone: string
  description: string
}

export type RemitaRrrStatusResult = {
  status: RemitaRrrStatus
  rawStatus: string | null
  paidAt: Date | null
}

export interface RemitaAdapter {
  mode: RemitaMode
  createRrr(input: CreateRemitaRrrInput): Promise<{ rrr: string }>
  checkRrrStatus(rrr: string): Promise<RemitaRrrStatusResult>
  cancelRrr(rrr: string): Promise<void>
}

function sha512(value: string): string {
  return createHash('sha512').update(value).digest('hex')
}

function timeoutSignal(): AbortSignal {
  return AbortSignal.timeout(env.PROVIDER_TIMEOUT_MS)
}

function parseRemitaStatus(raw: Record<string, unknown>): RemitaRrrStatusResult {
  const rawStatus = raw.status ?? raw.statusCode ?? raw.statuscode ?? raw.code ?? null
  const code = rawStatus === null || rawStatus === undefined ? '' : String(rawStatus).trim()
  const lowered = code.toLowerCase()
  let status: RemitaRrrStatus = 'UNKNOWN'
  if (['00', '0', 'success', 'successful', 'paid'].includes(lowered)) {
    status = 'PAID'
  } else if (['01', '1', 'pending', 'processing'].includes(lowered)) {
    status = 'PENDING'
  } else if (['02', '2', 'failed', 'cancelled', 'canceled'].includes(lowered)) {
    status = 'FAILED'
  }
  const paidAtValue =
    typeof raw.paymentDate === 'string'
      ? raw.paymentDate
      : typeof raw.transactiontime === 'string'
        ? raw.transactiontime
        : null
  const paidAt = paidAtValue ? new Date(paidAtValue) : null
  return {
    status,
    rawStatus: code || null,
    paidAt: paidAt && !Number.isNaN(paidAt.getTime()) ? paidAt : null,
  }
}

export function createMockRemitaAdapter(): RemitaAdapter {
  return {
    mode: 'MOCK',
    async createRrr() {
      const rrr = String(randomInt(100_000_000_000, 1_000_000_000_000))
      return { rrr }
    },
    async checkRrrStatus() {
      return { status: 'PENDING', rawStatus: '01', paidAt: null }
    },
    async cancelRrr() {
      // Mock RRRs have no remote state.
    },
  }
}

export function createLiveRemitaAdapter(credentials: RemitaCredentials): RemitaAdapter {
  const base = env.REMITA_BASE_URL.replace(/\/+$/, '')
  const { merchantId, serviceTypeId, apiKey } = credentials

  return {
    mode: 'LIVE',
    async createRrr(input) {
      const hash = sha512(
        `${merchantId}${serviceTypeId}${input.orderId}${input.amount}${apiKey}`,
      )
      let response: Response
      try {
        response = await fetch(
          `${base}/remita/exapp/api/v1/send/api/echannelsvc/merchant/api/paymentinit`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `remitaConsumerKey=${merchantId},remitaConsumerToken=${hash}`,
            },
            body: JSON.stringify({
              serviceTypeId,
              amount: String(input.amount),
              orderId: input.orderId,
              payerName: input.payerName,
              payerEmail: input.payerEmail,
              payerPhone: input.payerPhone,
              description: input.description,
            }),
            signal: timeoutSignal(),
          },
        )
      } catch {
        throw new AppError(
          502,
          'REMITA_UNAVAILABLE',
          'Could not reach Remita to generate the RRR. Please try again.',
        )
      }
      const text = await response.text()
      let parsed: Record<string, unknown> = {}
      try {
        const json = JSON.parse(text) as unknown
        if (json && typeof json === 'object' && !Array.isArray(json)) {
          parsed = json as Record<string, unknown>
        }
      } catch {
        parsed = {}
      }
      const rrr = typeof parsed.RRR === 'string' ? parsed.RRR.trim() : ''
      if (!response.ok || !rrr) {
        const message =
          typeof parsed.status === 'string' && parsed.status.trim() !== ''
            ? parsed.status.trim()
            : 'Remita did not return an RRR'
        throw new AppError(502, 'REMITA_RRR_FAILED', `Could not generate RRR: ${message}`)
      }
      return { rrr }
    },
    async checkRrrStatus(rrr) {
      const hash = sha512(`${rrr}${apiKey}${merchantId}`)
      let response: Response
      try {
        response = await fetch(
          `${base}/remita/exapp/api/v1/send/api/echannelsvc/${encodeURIComponent(
            merchantId,
          )}/${encodeURIComponent(rrr)}/${hash}/status.reg`,
          {
            method: 'GET',
            headers: {
              Authorization: `remitaConsumerKey=${merchantId},remitaConsumerToken=${hash}`,
            },
            signal: timeoutSignal(),
          },
        )
      } catch {
        throw new AppError(
          502,
          'REMITA_UNAVAILABLE',
          'Could not reach Remita to check the RRR status. Please try again.',
        )
      }
      const text = await response.text()
      let parsed: Record<string, unknown> = {}
      try {
        const json = JSON.parse(text) as unknown
        if (json && typeof json === 'object' && !Array.isArray(json)) {
          parsed = json as Record<string, unknown>
        }
      } catch {
        parsed = {}
      }
      if (!response.ok) {
        throw new AppError(502, 'REMITA_STATUS_FAILED', 'Could not check the RRR status with Remita')
      }
      return parseRemitaStatus(parsed)
    },
    async cancelRrr(rrr) {
      const hash = sha512(`${rrr}${apiKey}${merchantId}`)
      let response: Response
      try {
        response = await fetch(
          `${base}/remita/exapp/api/v1/send/api/echannelsvc/v2/api/deactivate.json`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `remitaConsumerKey=${merchantId},remitaConsumerToken=${hash}`,
            },
            body: JSON.stringify({ rrr, hash, merchantId }),
            signal: timeoutSignal(),
          },
        )
      } catch {
        throw new AppError(
          502,
          'REMITA_UNAVAILABLE',
          'Could not reach Remita to cancel the RRR. Please try again.',
        )
      }
      if (!response.ok) {
        throw new AppError(502, 'REMITA_CANCEL_FAILED', 'Could not cancel the RRR with Remita')
      }
    },
  }
}
