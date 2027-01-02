import { prisma } from '../../lib/prisma.js'

/**
 * Shared fee-status boundary used by results fee gating.
 *
 * Policy: fee gating checks the outstanding amount for the term of the result
 * only. A balance from another term does not block access.
 * Outstanding balance = published term fee amount minus SUCCESS payments.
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
    const termFee = await prisma.studentTermFee.findFirst({
      where: { schoolId, studentId: studentProfileId, termId },
      select: {
        amount: true,
        payments: {
          where: { status: 'SUCCESS' },
          select: { amount: true },
        },
      },
    })
    if (!termFee) return 0
    const paid = termFee.payments.reduce((sum, payment) => sum + payment.amount, 0)
    return Math.max(0, termFee.amount - paid)
  },
}
