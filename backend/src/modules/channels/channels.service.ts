import type { ChannelType } from '@prisma/client'
import { recordAudit } from '../../lib/audit.js'
import { AppError } from '../../lib/errors.js'
import { logger } from '../../lib/logger.js'
import { deliverOtp, devOtpsEnabled, generateOtp, OTP_MAX_ATTEMPTS, otpExpiry } from '../../lib/otp.js'
import { hashPassword, verifyPassword } from '../../lib/password.js'
import { normalizePhone } from '../../lib/phone.js'
import { prisma } from '../../lib/prisma.js'
import type { AddChannelInput, VerifyChannelInput } from './channels.schemas.js'

async function resolveUserSchoolId(userId: string): Promise<string> {
  const membership = await prisma.membership.findFirst({
    where: { userId, status: 'ACTIVE', school: { status: 'ACTIVE' } },
    orderBy: { createdAt: 'asc' },
    select: { schoolId: true },
  })
  if (!membership) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to a school')
  }
  return membership.schoolId
}

function validationError(message: string) {
  return new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [{ path: 'value', message }])
}

function normalizeChannelValue(type: AddChannelInput['type'], raw: string): string {
  if (type === 'EMAIL') {
    const value = raw.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      throw validationError('Enter a valid email address')
    }
    return value
  }
  const phone = normalizePhone(raw)
  if (!phone) {
    throw validationError('Enter a valid phone number (e.g. 08012345678 or +2348012345678)')
  }
  return phone
}

function serialize(channel: {
  id: string
  type: string
  value: string
  verifiedAt: Date | null
  createdAt: Date
  links?: Array<{ verifiedAt: Date | null; relationship: string }>
}) {
  const link = channel.links?.[0]
  const verified = Boolean(channel.verifiedAt && link?.verifiedAt)
  return {
    id: channel.id,
    type: channel.type,
    value: channel.value,
    relationship: link?.relationship ?? 'SELF',
    verified,
    verifiedAt: verified ? link?.verifiedAt ?? channel.verifiedAt : null,
    createdAt: channel.createdAt,
  }
}

export async function listMyChannels(userId: string) {
  const schoolId = await resolveUserSchoolId(userId)
  const links = await prisma.channelLink.findMany({
    where: { userId, channel: { schoolId } },
    include: { channel: true },
    orderBy: { createdAt: 'asc' },
  })
  return links.map((link) => serialize({ ...link.channel, links: [link] }))
}

async function issueOtp(channel: { id: string; type: ChannelType; value: string }) {
  const otp = generateOtp()
  try {
    await deliverOtp(channel.type, channel.value, otp)
  } catch (error) {
    logger.error('otp.delivery_failed', {
      channelType: channel.type,
      channelId: channel.id,
      errorMessage: error instanceof Error ? error.message : String(error),
    })
    throw new AppError(
      502,
      'OTP_DELIVERY_FAILED',
      'Could not send your verification code right now. Check the address or number and try again.',
    )
  }
  const otpHash = await hashPassword(otp)
  await prisma.announcementChannel.update({
    where: { id: channel.id },
    data: {
      verificationOtpHash: otpHash,
      verificationExpiresAt: otpExpiry(),
      verificationAttempts: 0,
    },
  })
  return otp
}

export async function addChannel(userId: string, input: AddChannelInput) {
  const schoolId = await resolveUserSchoolId(userId)
  const value = normalizeChannelValue(input.type, input.value)

  const channel = await prisma.announcementChannel.upsert({
    where: { schoolId_type_value: { schoolId, type: input.type, value } },
    create: { schoolId, type: input.type, value },
    update: {},
  })

  const link = await prisma.channelLink.upsert({
    where: { channelId_userId: { channelId: channel.id, userId } },
    create: {
      channelId: channel.id,
      userId,
      relationship: input.relationship ?? 'SELF',
    },
    update: input.relationship ? { relationship: input.relationship } : {},
  })

  if (channel.verifiedAt && link.verifiedAt) {
    return {
      channel: serialize({ ...channel, links: [link] }),
      verified: true,
      otpSent: false,
    }
  }

  const otp = await issueOtp(channel)
  return {
    channel: serialize({ ...channel, links: [link] }),
    verified: false,
    otpSent: true,
    ...(devOtpsEnabled() ? { devOtp: otp } : {}),
  }
}

export async function resendChannelOtp(userId: string, channelId: string) {
  const link = await prisma.channelLink.findUnique({
    where: { channelId_userId: { channelId, userId } },
    include: { channel: true },
  })
  if (!link) {
    throw new AppError(404, 'CHANNEL_NOT_FOUND', 'Channel not found')
  }
  if (link.verifiedAt && link.channel.verifiedAt) {
    throw new AppError(400, 'CHANNEL_ALREADY_VERIFIED', 'This channel is already verified')
  }

  const otp = await issueOtp(link.channel)
  return {
    channel: serialize({ ...link.channel, links: [link] }),
    otpSent: true,
    ...(devOtpsEnabled() ? { devOtp: otp } : {}),
  }
}

export async function verifyChannel(userId: string, channelId: string, input: VerifyChannelInput) {
  const link = await prisma.channelLink.findUnique({
    where: { channelId_userId: { channelId, userId } },
    include: { channel: true },
  })
  if (!link) {
    throw new AppError(404, 'CHANNEL_NOT_FOUND', 'Channel not found')
  }

  const channel = link.channel
  if (link.verifiedAt && channel.verifiedAt) {
    return serialize({ ...channel, links: [link] })
  }

  if (!channel.verificationOtpHash || !channel.verificationExpiresAt) {
    throw new AppError(400, 'OTP_EXPIRED', 'Request a new verification code')
  }
  if (channel.verificationExpiresAt <= new Date()) {
    throw new AppError(400, 'OTP_EXPIRED', 'That code has expired. Request a new one.')
  }
  if (channel.verificationAttempts >= OTP_MAX_ATTEMPTS) {
    throw new AppError(400, 'OTP_ATTEMPTS_EXCEEDED', 'Too many attempts. Request a new code.')
  }

  const valid = await verifyPassword(channel.verificationOtpHash, input.otp)
  if (!valid) {
    const attempts = channel.verificationAttempts + 1
    await prisma.announcementChannel.update({
      where: { id: channel.id },
      data: {
        verificationAttempts: attempts,
        ...(attempts >= OTP_MAX_ATTEMPTS
          ? { verificationOtpHash: null, verificationExpiresAt: null }
          : {}),
      },
    })
    throw new AppError(400, 'INVALID_OTP', 'The verification code is incorrect')
  }

  const verifiedAt = new Date()
  const updated = await prisma.$transaction(async (tx) => {
    const nextChannel = await tx.announcementChannel.update({
      where: { id: channel.id },
      data: {
        verifiedAt: channel.verifiedAt ?? verifiedAt,
        verificationOtpHash: null,
        verificationExpiresAt: null,
        verificationAttempts: 0,
      },
    })
    const nextLink = await tx.channelLink.update({
      where: { id: link.id },
      data: { verifiedAt },
    })
    await recordAudit(tx, {
      schoolId: channel.schoolId,
      actorUserId: userId,
      action: 'channel.verified',
      targetType: 'AnnouncementChannel',
      targetId: channel.id,
      metadata: { type: channel.type },
    })
    return { ...nextChannel, links: [nextLink] }
  })

  return serialize(updated)
}

export async function removeChannel(userId: string, channelId: string) {
  const schoolId = await resolveUserSchoolId(userId)
  const link = await prisma.channelLink.findFirst({
    where: { channelId, userId, channel: { schoolId } },
    include: { channel: true },
  })
  if (!link) {
    throw new AppError(404, 'CHANNEL_NOT_FOUND', 'Channel not found')
  }

  const membership = await prisma.membership.findUnique({
    where: { userId_schoolId: { userId, schoolId } },
    select: { role: true },
  })

  const verified = Boolean(link.verifiedAt && link.channel.verifiedAt)
  if (membership?.role === 'STUDENT' && verified) {
    const otherVerified = await prisma.channelLink.findFirst({
      where: {
        userId,
        id: { not: link.id },
        verifiedAt: { not: null },
        channel: { schoolId, verifiedAt: { not: null } },
      },
      select: { id: true },
    })
    if (!otherVerified) {
      throw new AppError(
        403,
        'LAST_VERIFIED_CHANNEL',
        'You must keep at least one verified recovery channel. Add and verify another channel before removing this one.',
      )
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.channelLink.delete({ where: { id: link.id } })
    const remainingLinks = await tx.channelLink.count({
      where: { channelId: link.channelId },
    })
    if (remainingLinks === 0) {
      await tx.announcementChannel.delete({ where: { id: link.channelId } })
    }
    await recordAudit(tx, {
      schoolId,
      actorUserId: userId,
      action: 'channel.removed',
      targetType: 'AnnouncementChannel',
      targetId: link.channelId,
      metadata: { type: link.channel.type },
    })
  })

  return { message: 'Channel removed' }
}
