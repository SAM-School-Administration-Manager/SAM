import type { Prisma } from '@prisma/client'

type Db = Prisma.TransactionClient

export type AuditEntry = {
  schoolId?: string | null
  actorUserId?: string | null
  action: string
  targetType?: string | null
  targetId?: string | null
  metadata?: Prisma.InputJsonValue
}

export async function recordAudit(db: Db, entry: AuditEntry): Promise<void> {
  await db.auditLog.create({
    data: {
      schoolId: entry.schoolId ?? null,
      actorUserId: entry.actorUserId ?? null,
      action: entry.action,
      targetType: entry.targetType ?? null,
      targetId: entry.targetId ?? null,
      ...(entry.metadata !== undefined ? { metadata: entry.metadata } : {}),
    },
  })
}
