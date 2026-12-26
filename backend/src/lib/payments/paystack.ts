import { env } from '../../config/env.js'
import { AppError } from '../errors.js'
import type {
  InitializeTransactionInput,
  InitializeTransactionResult,
  PaymentProvider,
  PaystackVerifyStatus,
  VerifyTransactionResult,
} from './types.js'

type PaystackApiResponse<T> = {
  status?: boolean
  message?: string
  data?: T
}

function mapPaystackStatus(status: unknown): PaystackVerifyStatus {
  if (status === 'success') return 'success'
  if (status === 'failed' || status === 'reversed') return 'failed'
  if (status === 'abandoned') return 'failed'
  if (status === 'ongoing' || status === 'pending' || status === 'processing' || status === 'queued') {
    return 'pending'
  }
  return 'unknown'
}

async function paystackFetch<T>(path: string, init?: RequestInit): Promise<PaystackApiResponse<T>> {
  let response: Response
  try {
    response = await fetch(`${env.PAYSTACK_BASE_URL.replace(/\/+$/, '')}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}`,
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
      signal: AbortSignal.timeout(20_000),
    })
  } catch (error) {
    throw new AppError(
      502,
      'PAYMENT_PROVIDER_ERROR',
      `Could not reach Paystack${error instanceof Error ? `: ${error.message}` : ''}`,
    )
  }

  let body: PaystackApiResponse<T> = {}
  try {
    body = (await response.json()) as PaystackApiResponse<T>
  } catch {
    // Non-JSON response from the provider.
  }

  if (!response.ok || body.status === false) {
    throw new AppError(
      502,
      'PAYMENT_PROVIDER_ERROR',
      body.message || `Paystack request failed (${response.status})`,
    )
  }
  return body
}

export function createPaystackProvider(): PaymentProvider {
  return {
    name: 'paystack',
    async initializeTransaction(
      input: InitializeTransactionInput,
    ): Promise<InitializeTransactionResult> {
      const payload: Record<string, unknown> = {
        email: input.email,
        amount: input.amountKobo,
        reference: input.reference,
        callback_url: input.callbackUrl,
      }
      if (input.subaccount) payload.subaccount = input.subaccount
      if (input.metadata) payload.metadata = input.metadata

      const body = await paystackFetch<{
        authorization_url?: string
        access_code?: string
        reference?: string
      }>('/transaction/initialize', {
        method: 'POST',
        body: JSON.stringify(payload),
      })

      const authorizationUrl = body.data?.authorization_url
      if (!authorizationUrl) {
        throw new AppError(502, 'PAYMENT_PROVIDER_ERROR', 'Paystack did not return an authorization URL')
      }
      return {
        authorizationUrl,
        accessCode: body.data?.access_code,
        reference: body.data?.reference ?? input.reference,
      }
    },
    async verifyTransaction(reference: string): Promise<VerifyTransactionResult> {
      const body = await paystackFetch<{
        status?: string
        amount?: number
        reference?: string
      }>(`/transaction/verify/${encodeURIComponent(reference)}`, { method: 'GET' })

      return {
        status: mapPaystackStatus(body.data?.status),
        amountKobo: typeof body.data?.amount === 'number' ? body.data.amount : null,
        reference: body.data?.reference ?? reference,
        rawStatus: body.data?.status,
      }
    },
  }
}
