import { prisma } from './prisma.js'

export type OnboardingState = {
  required: boolean
  mustChangePassword: boolean
  requiresChannel: boolean
  hasVerifiedChannel: boolean
}

export async function getOnboardingState(
  userId: string,
  mustChangePassword: boolean,
): Promise<OnboardingState> {
  const studentMembership = await prisma.membership.findFirst({
    where: {
      userId,
      role: 'STUDENT',
      status: 'ACTIVE',
      school: { status: 'ACTIVE' },
    },
    select: { schoolId: true },
  })

  if (!studentMembership) {
    return {
      required: mustChangePassword,
      mustChangePassword,
      requiresChannel: false,
      hasVerifiedChannel: false,
    }
  }

  const verifiedLink = await prisma.channelLink.findFirst({
    where: {
      userId,
      verifiedAt: { not: null },
      channel: {
        schoolId: studentMembership.schoolId,
        verifiedAt: { not: null },
      },
    },
    select: { id: true },
  })
  const hasVerifiedChannel = Boolean(verifiedLink)

  return {
    required: mustChangePassword || !hasVerifiedChannel,
    mustChangePassword,
    requiresChannel: true,
    hasVerifiedChannel,
  }
}
