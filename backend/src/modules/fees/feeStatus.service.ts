import { prisma } from '../../lib/prisma.js'

/**
 * Shared fee-status boundary used by results fee gating.
 *
 * Policy (owner decision): fee gating checks the outstanding balance for the
 * term of the result only. A balance from another term does not block access.
 * Outstanding balance = sum over invoices in that term of
 * max(0, invoice.total - sum of SUCCESS payments).
 */
export interface FeeStatusService {
  getOutstandingBalance(
    schoolId: string,
    studentProfileId: string,
    termId: string,
  ): Promise<number>
}

export const feeStatusService: FeeStatusService = {
  async getOutstandingBalance(schoolId, studentProfileId, termId) {
    const invoices = await prisma.invoice.findMany({
      where: { schoolId, studentId: studentProfileId, termId },
      select: {
        total: true,
        payments: {
          where: { status: 'SUCCESS' },
          select: { amount: true },
        },
      },
    })

    return invoices.reduce((outstanding, invoice) => {
      const paid = invoice.payments.reduce((sum, payment) => sum + payment.amount, 0)
      return outstanding + Math.max(0, invoice.total - paid)
    }, 0)
  },
}
