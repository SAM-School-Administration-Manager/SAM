export type InitializeTransactionInput = {
  email: string
  /** Amount in kobo (NGN minor units). Computed server-side. */
  amountKobo: number
  reference: string
  callbackUrl: string
  subaccount?: string
  metadata?: Record<string, unknown>
}

export type InitializeTransactionResult = {
  authorizationUrl: string
  accessCode?: string
  reference: string
}

export type PaystackVerifyStatus = 'success' | 'failed' | 'pending' | 'unknown'

export type VerifyTransactionResult = {
  status: PaystackVerifyStatus
  /** Amount in kobo as reported by the provider, when available. */
  amountKobo: number | null
  reference: string
  rawStatus?: string
}

export interface PaymentProvider {
  readonly name: string
  initializeTransaction(input: InitializeTransactionInput): Promise<InitializeTransactionResult>
  verifyTransaction(reference: string): Promise<VerifyTransactionResult>
}
