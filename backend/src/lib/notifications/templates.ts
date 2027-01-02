import type { ChannelType, Prisma } from '@prisma/client'

function truncate(value: string, max: number): string {
  if (value.length <= max) return value
  return `${value.slice(0, Math.max(0, max - 1))}…`
}

export type RenderedTemplate = {
  subject: string | null
  text: string
  payload: Prisma.InputJsonObject
}

export type InviteTemplateInput = {
  schoolName: string
  link: string
  expiresAt: string
}

export function buildInviteTemplate(input: InviteTemplateInput): RenderedTemplate {
  return {
    subject: `You're invited to ${input.schoolName} on SAM`,
    text: `You have been invited to join ${input.schoolName} as staff. Accept your invite (expires ${input.expiresAt}): ${input.link}`,
    payload: { schoolName: input.schoolName, expiresAt: input.expiresAt },
  }
}

export type PasswordResetTemplateInput = {
  schoolName: string
  name: string
  resetUrl: string
  expiresInMinutes: number
  provider: ChannelType
  schoolSlug: string
  expiresAt: string
}

export function buildPasswordResetTemplate(
  input: PasswordResetTemplateInput,
): RenderedTemplate {
  const subject =
    input.provider === 'EMAIL' ? `Reset your ${input.schoolName} SAM password` : null
  const text =
    input.provider === 'EMAIL'
      ? `Hi ${input.name},\n\nUse this link to reset your password (expires in ${input.expiresInMinutes} minutes):\n${input.resetUrl}\n\nIf you did not request this, you can ignore this message.`
      : `${input.schoolName} password reset (expires in ${input.expiresInMinutes} min): ${input.resetUrl}`
  return {
    subject,
    text,
    payload: { schoolSlug: input.schoolSlug, expiresAt: input.expiresAt },
  }
}

export type AnnouncementTemplateInput = {
  schoolName: string
  title: string
  body: string
  provider: ChannelType
  portalUrl: string
  payload: Prisma.InputJsonObject
}

export function buildAnnouncementTemplate(
  input: AnnouncementTemplateInput,
): RenderedTemplate {
  const subject = input.provider === 'EMAIL' ? `${input.schoolName}: ${input.title}` : null
  const text =
    input.provider === 'EMAIL'
      ? `${input.title}\n\n${input.body}\n\n— ${input.schoolName}\nView in the portal: ${input.portalUrl}`
      : `${input.schoolName} — ${input.title}: ${truncate(input.body, 600)}`
  return { subject, text, payload: input.payload }
}

export type MgtCopyTemplateInput = {
  schoolName: string
  title: string
  body: string
  scope: string
  classLabel: string | null
  authorName: string
  portalUrl: string
  payload: Prisma.InputJsonObject
}

export function buildMgtCopyTemplate(input: MgtCopyTemplateInput): RenderedTemplate {
  return {
    subject: `[MGT copy] ${input.schoolName}: ${input.title}`,
    text: `School management copy\n\nScope: ${input.scope}${input.classLabel ? ` (${input.classLabel})` : ''}\nAuthor: ${input.authorName}\nTitle: ${input.title}\n\n${input.body}\n\nThe school portal: ${input.portalUrl}`,
    payload: input.payload,
  }
}

export type FeeReceiptTemplateInput = {
  schoolName: string
  studentName: string
  amountText: string
  termName: string
  sessionName: string
  receiptNo: string
  method: string
  paidAtText: string
  invoiceTotalText: string
  balanceText: string
  provider: ChannelType
  portalUrl: string
  payload: Prisma.InputJsonObject
}

export function buildFeeReceiptTemplate(input: FeeReceiptTemplateInput): RenderedTemplate {
  const subject =
    input.provider === 'EMAIL' ? `${input.schoolName}: Fee receipt ${input.receiptNo}` : null
  const text =
    input.provider === 'EMAIL'
      ? [
          `Dear ${input.studentName},`,
          '',
          `Your payment of ${input.amountText} for ${input.termName} (${input.sessionName}) fees has been received.`,
          `Receipt number: ${input.receiptNo}`,
          `Payment method: ${input.method}`,
          `Payment date: ${input.paidAtText}`,
          `Invoice total: ${input.invoiceTotalText}`,
          `Outstanding balance: ${input.balanceText}`,
          '',
          `— ${input.schoolName}`,
          `View your fees in the portal: ${input.portalUrl}`,
        ].join('\n')
      : `${input.schoolName}: Payment of ${input.amountText} received for ${input.termName} fees. Receipt ${input.receiptNo}. Balance ${input.balanceText}.`
  return { subject, text, payload: input.payload }
}

export type FeeRrrTemplateInput = {
  schoolName: string
  studentName: string
  amountText: string
  termName: string
  sessionName: string
  rrr: string
  expiresAtText: string
  slipUrl: string
  provider: ChannelType
  payload: Prisma.InputJsonObject
}

export function buildFeeRrrTemplate(input: FeeRrrTemplateInput): RenderedTemplate {
  const subject =
    input.provider === 'EMAIL'
      ? `${input.schoolName}: School fee RRR for ${input.termName} (${input.sessionName})`
      : null
  const text =
    input.provider === 'EMAIL'
      ? [
          `Dear ${input.studentName},`,
          '',
          `A Remita Retrieval Reference (RRR) has been generated for your school fees.`,
          `Session: ${input.sessionName}`,
          `Term: ${input.termName}`,
          `Amount: ${input.amountText}`,
          `RRR: ${input.rrr}`,
          `Valid until: ${input.expiresAtText}`,
          '',
          `View and print your invoice/slip: ${input.slipUrl}`,
          '',
          `— ${input.schoolName}`,
        ].join('\n')
      : `${input.schoolName}: ${input.termName} (${input.sessionName}) school fees ${input.amountText}. RRR ${input.rrr}. View slip: ${input.slipUrl}`
  return { subject, text, payload: input.payload }
}

export type BillingReminderTemplateInput = {
  schoolName: string
  planName: string
  daysLabel: string
  renewalDate: string
  amountText: string
  cycle: 'TERM' | 'ANNUAL'
  billingUrl: string
  schoolId: string
  bucket: number
  periodEnd: string
}

export function buildBillingReminderTemplate(
  input: BillingReminderTemplateInput,
): RenderedTemplate {
  return {
    subject: `[Billing] ${input.schoolName}: your ${input.planName} plan renews ${input.daysLabel}`,
    text: [
      `Hello,`,
      ``,
      `${input.schoolName}'s ${input.planName} plan renews ${input.daysLabel} (${input.renewalDate}).`,
      `Amount due: ${input.amountText} (${input.cycle === 'ANNUAL' ? 'annual' : 'per term'}).`,
      ``,
      `Review and renew billing: ${input.billingUrl}`,
      ``,
      `Your school site and data stay safe. If payment is not received, the account enters a 7-day grace period and then read-only mode until billing is settled.`,
    ].join('\n'),
    payload: {
      schoolId: input.schoolId,
      bucket: input.bucket,
      periodEnd: input.periodEnd,
    },
  }
}
