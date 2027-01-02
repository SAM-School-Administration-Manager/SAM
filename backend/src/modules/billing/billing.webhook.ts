import { createHmac, timingSafeEqual } from 'node:crypto'
import { env } from '../../config/env.js'
import { recordAudit } from '../../lib/audit.js'
import { AppError } from '../../lib/errors.js'
import { prisma } from '../../lib/prisma.js'
import { markInvoicePaid } from './billing.service.js'

export function verifyPaystackSignature(
  rawBody: Buffer,
  signature: string | undefined,
): boolean {
  if (!signature) return false
  const expected = createHmac('sha512', env.PAYSTACK_SECRET_KEY).update(rawBody).digest('hex')
  const expectedBuffer = Buffer.from(expected, 'utf8')
  const providedBuffer = Buffer.from(signature.trim().toLowerCase(), 'utf8')
  if (expectedBuffer.length !== providedBuffer.length) return false
  return timingSafeEqual(expectedBuffer, providedBuffer)
}

async function handleBillingPaymentWebhook(reference: string, amountKobo: number) {
  const billingPayment = await prisma.billingPayment.findUnique({
    where: { providerRef: reference },
    include: { invoice: { select: { status: true } } },
  })
  if (!billingPayment || billingPayment.method !== 'PAYSTACK') {
    return { received: true, ignored: true }
  }
  if (billingPayment.status === 'SUCCESS') {
    return {
      received: true,
      duplicate: true,
      billingPaymentId: billingPayment.id,
    }
  }
  if (billingPayment.status !== 'PENDING') {
    return { received: true, ignored: true }
  }
  if (billingPayment.invoice.status !== 'OPEN') {
    return { received: true, ignored: true }
  }

  const expectedKobo = billingPayment.amount * 100
  if (amountKobo !== expectedKobo) {
    await prisma.$transaction(async (tx) => {
      await tx.billingPayment.updateMany({
        where: { id: billingPayment.id, status: 'PENDING' },
        data: {
          status: 'FAILED',
          note: `Webhook amount mismatch: expected ${expectedKobo} kobo, got ${amountKobo} kobo`,
        },
      })
      await recordAudit(tx, {
        schoolId: billingPayment.schoolId,
        actorUserId: null,
        action: 'billing.payment_failed',
        targetType: 'BillingPayment',
        targetId: billingPayment.id,
        metadata: {
          invoiceId: billingPayment.invoiceId,
          reference,
          expectedKobo,
          webhookAmountKobo: amountKobo,
          source: 'webhook',
        },
      })
    })
    return { received: true, failed: true, billingPaymentId: billingPayment.id }
  }

  try {
    const settled = await markInvoicePaid(billingPayment.invoiceId, {
      method: 'PAYSTACK',
      reference,
      amount: billingPayment.amount,
      paidAt: new Date(),
      recordedByUserId: null,
      source: 'webhook',
    })
    return {
      received: true,
      settled: !settled.alreadyProcessed,
      duplicate: settled.alreadyProcessed,
      billingPaymentId: billingPayment.id,
      invoiceId: settled.invoice.id,
    }
  } catch (error) {
    if (error instanceof AppError && error.code === 'INVOICE_NOT_OPEN') {
      return { received: true, ignored: true }
    }
    throw error
  }
}

/** Handles Paystack webhooks for platform billing only (school fees use Remita). */
export async function handlePaystackWebhook(rawBody: Buffer, signature: string | undefined) {
  if (!verifyPaystackSignature(rawBody, signature)) {
    throw new AppError(401, 'INVALID_SIGNATURE', 'Invalid Paystack webhook signature')
  }

  let payload: {
    event?: unknown
    data?: { reference?: unknown; amount?: unknown; status?: unknown }
  }
  try {
    payload = JSON.parse(rawBody.toString('utf8')) as typeof payload
  } catch {
    throw new AppError(400, 'INVALID_PAYLOAD', 'Webhook body must be valid JSON')
  }

  if (typeof payload.event !== 'string') {
    throw new AppError(400, 'INVALID_PAYLOAD', 'Webhook event is required')
  }
  if (payload.event !== 'charge.success') {
    return { received: true, ignored: true }
  }

  const data = payload.data ?? {}
  const reference = typeof data.reference === 'string' ? data.reference : null
  const amount =
    typeof data.amount === 'number'
      ? data.amount
      : typeof data.amount === 'string' && data.amount.trim() !== ''
        ? Number(data.amount)
        : null
  if (!reference || amount === null || !Number.isFinite(amount)) {
    return { received: true, ignored: true }
  }
  if (typeof data.status === 'string' && data.status !== 'success') {
    return { received: true, ignored: true }
  }

  return handleBillingPaymentWebhook(reference, amount)
}
