import { env } from '../../config/env.js'
import type {
  InitializeTransactionInput,
  InitializeTransactionResult,
  PaymentProvider,
  VerifyTransactionResult,
} from './types.js'

type MockTransaction = {
  amountKobo: number
  email: string
  reference: string
  subaccount?: string
}

const transactions = new Map<string, MockTransaction>()

export function resetMockPaystackTransactions(): void {
  transactions.clear()
}

export function getMockPaystackTransaction(reference: string): MockTransaction | undefined {
  return transactions.get(reference)
}

export function createMockPaystackProvider(): PaymentProvider {
  return {
    name: 'mock',
    async initializeTransaction(
      input: InitializeTransactionInput,
    ): Promise<InitializeTransactionResult> {
      transactions.set(input.reference, {
        amountKobo: input.amountKobo,
        email: input.email,
        reference: input.reference,
        subaccount: input.subaccount,
      })
      let callbackPath = '/student/fees/callback'
      try {
        callbackPath = new URL(input.callbackUrl).pathname || callbackPath
      } catch {
        // Fall back to the legacy fees callback path.
      }
      const baseUrl = env.APP_URL.replace(/\/+$/, '')
      const params = new URLSearchParams({ reference: input.reference, mock: '1' })
      return {
        authorizationUrl: `${baseUrl}${callbackPath}?${params.toString()}`,
        accessCode: `mock_${input.reference}`,
        reference: input.reference,
      }
    },
    async verifyTransaction(reference: string): Promise<VerifyTransactionResult> {
      const transaction = transactions.get(reference)
      if (transaction) {
        return {
          status: 'success',
          amountKobo: transaction.amountKobo,
          reference,
          rawStatus: 'success',
        }
      }
      // Reference shape from our own initialize endpoint. This keeps mock mode
      // functional across dev-server restarts; the service still checks the
      // amount recorded on the pending Payment row.
      if (reference.startsWith('SAM-') || reference.startsWith('SAMBILL-')) {
        return { status: 'success', amountKobo: null, reference, rawStatus: 'success' }
      }
      return { status: 'failed', amountKobo: null, reference, rawStatus: 'failed' }
    },
  }
}
