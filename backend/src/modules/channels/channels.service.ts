import type { ChannelType } from '@prisma/client'
import { env } from '../../config/env.js'
import { recordAudit } from '../../lib/audit.js'
import { AppError } from '../../lib/errors.js'
import { isValidEmail, normalizePhone } from '../../lib/phone.js'
import { prisma } from '../../lib/prisma.js'
import { generateOtp, sendChannelMessage, sendEmail } from '../../lib/providers.js'
import { hashToken } from '../../lib/tokens.js'
import type { AddChannelInput, VerifyChannelInput } from './channels.schemas.js'

const OTP_TTL_MS = 10 * 60 * 1000

function normalizeChannelValue(type: ChannelType, raw: string): string {
  if (type === 'EMAIL') {
    const value = raw.trim().toLowerCase()
    if (!isValidEmail(value)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
        { path: 'value', message: 'Enter a valid email address' },
      ])
    }
    return value
  }
  const phone = normalizePhone(raw)
  if (!phone) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
      { path: 'value', message: 'Enter a valid phone number' },
    ])
  }
  return phone
}

async function sendVerificationCode(type: ChannelType, value: string, code: string): Promise<void> {
  const body = `Your SAM verification code is ${code}. It expires in 10 minutes.`
  if (type === 'EMAIL') {
    await sendEmail({ to: value, subject: 'Your SAM verification code', body })
  } else {
    await sendChannelMessage(type === 'SMS' ? 'sms' : 'whatsapp', { to: value, body })
  }
}

function serializeLink(link: {
  id: string
  channelId: string
  relationship: string
  verifiedAt: Date | null
  createdAt: Date
  channel: { id: string; type: ChannelType; value: string; verifiedAt: Date | null }
}) {
  return {
    id: link.channelId,
    linkId: link.id,
    channelId: link.channelId,
    type: link.channel.type,
    value: link.channel.value,
    relationship: link.relationship,
    verifiedAt: link.verifiedAt,
    createdAt: link.createdAt,
  }
}

const linkInclude = {
  channel: { select: { id: true, type: true, value: true, verifiedAt: true } },
} as const

export async function listChannels(schoolId: string, userId: string) {
  const links = await prisma.channelLink.findMany({
    where: { schoolId, userId },
    orderBy: { createdAt: 'asc' },
    include: linkInclude,
  })
  return links.map(serializeLink)
}

export async function addChannel(schoolId: string, userId: string, input: AddChannelInput) {
  const value = normalizeChannelValue(input.type, input.value)
  const code = generateOtp()
  const tokenHash = hashToken(code)
  const expiresAt = new Date(Date.now() + OTP_TTL_MS)

  const result = await prisma.$transaction(async (tx) => {
    const channel = await tx.announcementChannel.upsert({
      where: { schoolId_type_value: { schoolId, type: input.type, value } },
      create: { schoolId, type: input.type, value },
      update: {},
      select: { id: true, type: true, value: true, verifiedAt: true },
    })

    const existing = await tx.channelLink.findUnique({
      where: { channelId_userId: { channelId: channel.id, userId } },
      include: linkInclude,
    })
    if (existing?.verifiedAt) {
      return { link: existing, alreadyVerified: true, code: null }
    }

    const link = existing
      ? await tx.channelLink.update({
          where: { id: existing.id },
          data: { verificationTokenHash: tokenHash, verificationExpiresAt: expiresAt },
          include: linkInclude,
        })
      : await tx.channelLink.create({
          data: {
            schoolId,
            channelId: channel.id,
            userId,
            relationship: 'SELF',
            verificationTokenHash: tokenHash,
            verificationExpiresAt: expiresAt,
          },
          include: linkInclude,
        })
    return { link, alreadyVerified: false, code }
  })

  if (result.code) {
    await sendVerificationCode(input.type, value, result.code)
  }

  return {
    channel: serializeLink(result.link),
    alreadyVerified: result.alreadyVerified,
    verified: Boolean(result.link.verifiedAt),
    ...(result.code && env.NODE_ENV !== 'production' ? { devOtp: result.code } : {}),
  }
}

export async function verifyChannel(
  schoolId: string,
  userId: string,
  channelId: string,
  input: VerifyChannelInput,
) {
  const link = await prisma.channelLink.findUnique({
    where: { channelId_userId: { channelId, userId } },
    include: linkInclude,
  })
  if (!link || link.schoolId !== schoolId) {
    throw new AppError(404, 'CHANNEL_NOT_FOUND', 'Channel not found')
  }
  if (link.verifiedAt) {
    return { channel: serializeLink(link), verified: true }
  }
  if (!link.verificationTokenHash || !link.verificationExpiresAt || link.verificationExpiresAt <= new Date()) {
    throw new AppError(400, 'OTP_EXPIRED', 'Verification code has expired. Request a new one.')
  }
  if (hashToken(input.code) !== link.verificationTokenHash) {
    throw new AppError(400, 'INVALID_OTP', 'That verification code is incorrect')
  }

  const now = new Date()
  const updated = await prisma.$transaction(async (tx) => {
    const consumed = await tx.channelLink.updateMany({
      where: { id: link.id, verifiedAt: null },
      data: { verifiedAt: now, verificationTokenHash: null, verificationExpiresAt: null },
    })
    if (consumed.count === 0) {
      throw new AppError(400, 'INVALID_OTP', 'This channel has already been verified')
    }
    await tx.announcementChannel.updateMany({
      where: { id: link.channelId, verifiedAt: null },
      data: { verifiedAt: now },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId: userId,
      action: 'channel.verified',
      targetType: 'ChannelLink',
      targetId: link.id,
      metadata: { type: link.channel.type },
    })
    return tx.channelLink.findUniqueOrThrow({ where: { id: link.id }, include: linkInclude })
  })

  return { channel: serializeLink(updated), verified: true }
}

export async function resendChannelCode(schoolId: string, userId: string, channelId: string) {
  const link = await prisma.channelLink.findUnique({
    where: { channelId_userId: { channelId, userId } },
    include: linkInclude,
  })
  if (!link || link.schoolId !== schoolId) {
    throw new AppError(404, 'CHANNEL_NOT_FOUND', 'Channel not found')
  }
  if (link.verifiedAt) {
    return { channel: serializeLink(link), alreadyVerified: true, verified: true }
  }

  const code = generateOtp()
  const updated = await prisma.channelLink.update({
    where: { id: link.id },
    data: {
      verificationTokenHash: hashToken(code),
      verificationExpiresAt: new Date(Date.now() + OTP_TTL_MS),
    },
    include: linkInclude,
  })
  await sendVerificationCode(link.channel.type, link.channel.value, code)

  return {
    channel: serializeLink(updated),
    alreadyVerified: false,
    verified: false,
    ...(env.NODE_ENV !== 'production' ? { devOtp: code } : {}),
  }
}
