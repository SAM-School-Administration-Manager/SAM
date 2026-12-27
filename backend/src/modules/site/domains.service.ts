import type { Domain } from '@prisma/client'
import { env } from '../../config/env.js'
import { recordAudit } from '../../lib/audit.js'
import { lookupA, lookupCname, lookupSystemA } from '../../lib/dns.js'
import { AppError } from '../../lib/errors.js'
import { prisma } from '../../lib/prisma.js'
import { assertPlanFeature } from '../billing/limits.service.js'
import { normalizeHost } from './site.service.js'
import type { AddDomainInput } from './site.schemas.js'

export type DomainInstructions = {
  hostname: string
  cnameTarget: string
  aTarget: string | null
  records: Array<{ type: 'CNAME' | 'A'; name: string; value: string }>
  instructions: string[]
}

export type DomainVerification = {
  verified: boolean
  method: 'CNAME' | 'A' | null
  checkedAt: string
  cnameRecords: string[]
  aRecords: string[]
  expected: { cnameTarget: string; aTarget: string | null }
}

function baseDomain(): string {
  return normalizeHost(env.APP_BASE_DOMAIN) || 'localhost'
}

function cnameTargetFor(schoolSlug: string): string {
  return normalizeHost(`${schoolSlug}.${baseDomain()}`)
}

function configuredATarget(): string | null {
  const target = normalizeHost(env.CUSTOM_DOMAIN_A_TARGET)
  return target || null
}

export function buildDomainInstructions(
  hostname: string,
  schoolSlug: string,
): DomainInstructions {
  const cnameTarget = cnameTargetFor(schoolSlug)
  const aTarget = configuredATarget()

  if (baseDomain() === 'localhost') {
    return {
      hostname,
      cnameTarget,
      aTarget,
      records: [{ type: 'A', name: hostname, value: '127.0.0.1' }],
      instructions: [
        `Local development: ${hostname} does not need to exist on public DNS.`,
        `Add this line to /etc/hosts (Windows: C:\\Windows\\System32\\drivers\\etc\\hosts): 127.0.0.1 ${hostname}`,
        'Click Verify — in development, SAM also checks your computer\'s local hosts file (production checks public DNS only).',
        `Once verified, open http://${hostname}:5173 (or your frontend dev server port).`,
      ],
    }
  }

  const records: DomainInstructions['records'] = [
    { type: 'CNAME', name: hostname, value: cnameTarget },
  ]
  if (aTarget) {
    records.push({ type: 'A', name: hostname, value: aTarget })
  }
  const instructions = [
    `Create a CNAME record for ${hostname} pointing to ${cnameTarget}.`,
    ...(aTarget
      ? [`If you need an apex/A record instead, point ${hostname} to ${aTarget}.`]
      : []),
    'Wait for DNS changes to propagate, then run verification again.',
  ]
  return { hostname, cnameTarget, aTarget, records, instructions }
}

function serializeDomain(domain: Domain) {
  return {
    id: domain.id,
    schoolId: domain.schoolId,
    hostname: domain.hostname,
    type: domain.type,
    status: domain.status,
    createdAt: domain.createdAt,
    updatedAt: domain.updatedAt,
  }
}

function normalizeDnsValues(values: string[]): string[] {
  return values
    .map((value) => value.trim().toLowerCase().replace(/\.+$/g, ''))
    .filter(Boolean)
}

async function safeDnsLookup(
  lookup: (hostname: string) => Promise<string[]>,
  hostname: string,
): Promise<string[]> {
  try {
    return normalizeDnsValues(await lookup(hostname))
  } catch {
    return []
  }
}

async function checkDomainDns(
  hostname: string,
  cnameTarget: string,
  aTarget: string | null,
): Promise<DomainVerification> {
  const checkedAt = new Date().toISOString()
  const cnameRecords = await safeDnsLookup(lookupCname, hostname)
  let aRecords = await safeDnsLookup(lookupA, hostname)
  const expectedCname = cnameTarget.toLowerCase().replace(/\.+$/g, '')

  if (cnameRecords.includes(expectedCname)) {
    return {
      verified: true,
      method: 'CNAME',
      checkedAt,
      cnameRecords,
      aRecords,
      expected: { cnameTarget, aTarget },
    }
  }

  if (env.NODE_ENV === 'development') {
    const systemARecords = await safeDnsLookup(lookupSystemA, hostname)
    aRecords = Array.from(new Set([...aRecords, ...systemARecords]))
  }

  if (aRecords.length > 0) {
    let expectedIps = aTarget
      ? [aTarget]
      : await safeDnsLookup(lookupA, baseDomain())
    if (!aTarget && expectedIps.length === 0 && env.NODE_ENV === 'development') {
      expectedIps = await safeDnsLookup(lookupSystemA, baseDomain())
    }
    if (expectedIps.length > 0 && aRecords.some((ip) => expectedIps.includes(ip))) {
      return {
        verified: true,
        method: 'A',
        checkedAt,
        cnameRecords,
        aRecords,
        expected: { cnameTarget, aTarget },
      }
    }
  }

  return {
    verified: false,
    method: null,
    checkedAt,
    cnameRecords,
    aRecords,
    expected: { cnameTarget, aTarget },
  }
}

export async function listDomains(schoolId: string) {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { id: true, slug: true },
  })
  if (!school) {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
  }

  const domains = await prisma.domain.findMany({
    where: { schoolId },
    orderBy: { createdAt: 'asc' },
  })

  const subdomainHost = cnameTargetFor(school.slug)
  return {
    baseDomain: baseDomain(),
    subdomain: {
      hostname: subdomainHost,
      type: 'SUBDOMAIN' as const,
      status: 'VERIFIED' as const,
      instructions: buildDomainInstructions(subdomainHost, school.slug),
    },
    domains: domains.map((domain) => ({
      ...serializeDomain(domain),
      instructions: buildDomainInstructions(domain.hostname, school.slug),
    })),
  }
}

export async function addCustomDomain(
  schoolId: string,
  actorUserId: string,
  input: AddDomainInput,
) {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { id: true, slug: true },
  })
  if (!school) {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
  }

  const hostname = normalizeHost(input.hostname)
  const base = baseDomain()
  if (hostname === base || hostname.endsWith(`.${base}`)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
      {
        path: 'hostname',
        message: 'Use your built-in school address instead of the platform domain',
      },
    ])
  }

  const existing = await prisma.domain.findUnique({
    where: { hostname },
    select: { id: true, schoolId: true },
  })
  if (existing) {
    throw new AppError(
      409,
      existing.schoolId === schoolId ? 'DOMAIN_EXISTS' : 'DOMAIN_TAKEN',
      existing.schoolId === schoolId
        ? 'That domain is already linked to your school'
        : 'That domain is already linked to another school',
    )
  }

  await assertPlanFeature(schoolId, 'customDomain')

  const created = await prisma.$transaction(async (tx) => {
    const domain = await tx.domain.create({
      data: {
        schoolId,
        hostname,
        type: 'CUSTOM',
        status: 'PENDING',
      },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'site.domain_added',
      targetType: 'Domain',
      targetId: domain.id,
      metadata: { hostname: domain.hostname },
    })
    return domain
  })

  return {
    domain: serializeDomain(created),
    instructions: buildDomainInstructions(created.hostname, school.slug),
  }
}

export async function verifyDomain(
  schoolId: string,
  actorUserId: string,
  domainId: string,
) {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { id: true, slug: true },
  })
  if (!school) {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
  }

  const domain = await prisma.domain.findFirst({
    where: { id: domainId, schoolId },
  })
  if (!domain) {
    throw new AppError(404, 'DOMAIN_NOT_FOUND', 'Domain not found')
  }

  const instructions = buildDomainInstructions(domain.hostname, school.slug)
  const verification = await checkDomainDns(
    domain.hostname,
    instructions.cnameTarget,
    instructions.aTarget,
  )

  const updated = await prisma.$transaction(async (tx) => {
    const next = await tx.domain.update({
      where: { id: domain.id },
      data: { status: verification.verified ? 'VERIFIED' : 'FAILED' },
    })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: verification.verified ? 'site.domain_verified' : 'site.domain_verification_failed',
      targetType: 'Domain',
      targetId: domain.id,
      metadata: {
        hostname: domain.hostname,
        method: verification.method,
        status: next.status,
      },
    })
    return next
  })

  return {
    domain: serializeDomain(updated),
    instructions,
    verification,
  }
}

export async function deleteDomain(
  schoolId: string,
  actorUserId: string,
  domainId: string,
) {
  const domain = await prisma.domain.findFirst({
    where: { id: domainId, schoolId },
  })
  if (!domain) {
    throw new AppError(404, 'DOMAIN_NOT_FOUND', 'Domain not found')
  }

  await prisma.$transaction(async (tx) => {
    await tx.domain.delete({ where: { id: domain.id } })
    await recordAudit(tx, {
      schoolId,
      actorUserId,
      action: 'site.domain_removed',
      targetType: 'Domain',
      targetId: domain.id,
      metadata: { hostname: domain.hostname },
    })
  })
}
