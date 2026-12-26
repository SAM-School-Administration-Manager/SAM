import { env } from '../../config/env.js'
import { createMockPaystackProvider } from './mock.js'
import { createPaystackProvider } from './paystack.js'
import type { PaymentProvider } from './types.js'

export type {
  InitializeTransactionInput,
  InitializeTransactionResult,
  PaystackVerifyStatus,
  PaymentProvider,
  VerifyTransactionResult,
} from './types.js'
export { resetMockPaystackTransactions } from './mock.js'

export function getPaymentProvider(): PaymentProvider {
  if (env.PAYSTACK_MODE === 'live') {
    return createPaystackProvider()
  }
  return createMockPaystackProvider()
}
