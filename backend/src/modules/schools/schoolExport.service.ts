import { recordAudit } from '../../lib/audit.js'
import { AppError } from '../../lib/errors.js'
import { prisma } from '../../lib/prisma.js'
import { resolveModules } from '../../lib/schoolModules.js'
import { serializePlan } from '../billing/billing.plans.js'
import { serializeInvoice, serializeSubscription } from '../billing/billing.service.js'

export async function exportSchoolData(schoolId: string, actorUserId: string) {
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: {
      id: true,
      name: true,
      slug: true,
      status: true,
      settings: true,
      modules: true,
      createdAt: true,
      updatedAt: true,
    },
  })
  if (!school) {
    throw new AppError(404, 'SCHOOL_NOT_FOUND', 'School not found')
  }

  const [
    sessions,
    classArms,
    subjects,
    classSubjects,
    assignments,
    students,
    staffMemberships,
    feeItems,
    invoices,
    payments,
    gradingSchemes,
    assessmentComponents,
    scores,
    resultSummaries,
    resultPublications,
    announcements,
    sitePages,
    timetablePeriods,
    timetableSlots,
    admissionApplications,
    domains,
    subscription,
    billingInvoices,
    billingPayments,
  ] = await Promise.all([
    prisma.academicSession.findMany({
      where: { schoolId },
      include: { terms: { orderBy: [{ startsAt: 'asc' }] } },
      orderBy: [{ createdAt: 'asc' }],
    }),
    prisma.classArm.findMany({ where: { schoolId }, orderBy: [{ level: 'asc' }, { arm: 'asc' }] }),
    prisma.subject.findMany({ where: { schoolId }, orderBy: [{ name: 'asc' }] }),
    prisma.classSubject.findMany({ where: { schoolId } }),
    prisma.teachingAssignment.findMany({
      where: { schoolId },
      include: { staffUser: { select: { id: true, name: true, email: true } } },
      orderBy: [{ createdAt: 'asc' }],
    }),
    prisma.studentProfile.findMany({
      where: { schoolId },
      include: {
        user: { select: { name: true, email: true } },
        classArm: { select: { id: true, level: true, arm: true } },
      },
      orderBy: [{ admissionNo: 'asc' }],
    }),
    prisma.membership.findMany({
      where: { schoolId, role: 'STAFF' },
      include: { user: { select: { name: true, email: true, phone: true } } },
      orderBy: [{ createdAt: 'asc' }],
    }),
    prisma.feeItem.findMany({
      where: { schoolId },
      include: {
        term: { select: { id: true, name: true } },
        classArm: { select: { id: true, level: true, arm: true } },
      },
      orderBy: [{ createdAt: 'asc' }],
    }),
    prisma.invoice.findMany({
      where: { schoolId },
      include: {
        student: { include: { user: { select: { name: true } } } },
        term: { include: { session: { select: { id: true, name: true } } } },
        lines: true,
        payments: true,
      },
      orderBy: [{ createdAt: 'asc' }],
    }),
    prisma.payment.findMany({
      where: { schoolId },
      orderBy: [{ createdAt: 'asc' }],
    }),
    prisma.gradingScheme.findMany({
      where: { schoolId },
      include: { bands: { orderBy: [{ order: 'asc' }, { min: 'asc' }] } },
      orderBy: [{ createdAt: 'asc' }],
    }),
    prisma.assessmentComponent.findMany({
      where: { schoolId },
      orderBy: [{ order: 'asc' }],
    }),
    prisma.score.findMany({
      where: { schoolId },
      orderBy: [{ createdAt: 'asc' }],
    }),
    prisma.resultSummary.findMany({
      where: { schoolId },
      orderBy: [{ createdAt: 'asc' }],
    }),
    prisma.resultPublication.findMany({
      where: { schoolId },
      orderBy: [{ createdAt: 'asc' }],
    }),
    prisma.announcement.findMany({
      where: { schoolId },
      include: { author: { select: { name: true, email: true } } },
      orderBy: [{ createdAt: 'asc' }],
    }),
    prisma.sitePage.findMany({
      where: { schoolId },
      include: { blocks: { orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] } },
      orderBy: [{ isHome: 'desc' }, { createdAt: 'asc' }],
    }),
    prisma.timetablePeriod.findMany({ where: { schoolId }, orderBy: [{ order: 'asc' }] }),
    prisma.timetableSlot.findMany({
      where: { schoolId },
      orderBy: [{ dayOfWeek: 'asc' }, { periodId: 'asc' }],
    }),
    prisma.admissionApplication.findMany({
      where: { schoolId },
      include: { classApplied: { select: { id: true, level: true, arm: true } } },
      orderBy: [{ createdAt: 'asc' }],
    }),
    prisma.domain.findMany({
      where: { schoolId },
      select: { id: true, hostname: true, type: true, status: true, createdAt: true },
      orderBy: [{ createdAt: 'asc' }],
    }),
    prisma.subscription.findUnique({
      where: { schoolId },
      include: { plan: true, pendingPlan: true },
    }),
    prisma.billingInvoice.findMany({
      where: { schoolId },
      include: { plan: true },
      orderBy: [{ issuedAt: 'asc' }],
    }),
    prisma.billingPayment.findMany({
      where: { schoolId },
      orderBy: [{ createdAt: 'asc' }],
    }),
  ])

  const payload = {
    exportedAt: new Date().toISOString(),
    school: {
      id: school.id,
      name: school.name,
      slug: school.slug,
      status: school.status,
      settings: school.settings,
      modules: resolveModules(school.modules),
      createdAt: school.createdAt,
      updatedAt: school.updatedAt,
    },
    domains,
    academic: {
      sessions,
      classArms,
      subjects,
      classSubjects,
      teachingAssignments: assignments.map((assignment) => ({
        id: assignment.id,
        staffUserId: assignment.staffUserId,
        staffName: assignment.staffUser.name,
        staffEmail: assignment.staffUser.email,
        classArmId: assignment.classArmId,
        subjectId: assignment.subjectId,
      })),
    },
    students: students.map((student) => ({
      id: student.id,
      admissionNo: student.admissionNo,
      fullName: student.user.name,
      email: student.user.email,
      phone: student.phone,
      gender: student.gender,
      dateOfBirth: student.dateOfBirth ? student.dateOfBirth.toISOString().slice(0, 10) : null,
      guardianName: student.guardianName,
      guardianPhone: student.guardianPhone,
      status: student.status,
      classArmId: student.classArmId,
      classArm: student.classArm
        ? {
            id: student.classArm.id,
            level: student.classArm.level,
            arm: student.classArm.arm,
          }
        : null,
      createdAt: student.createdAt,
    })),
    staff: staffMemberships.map((membership) => ({
      id: membership.id,
      name: membership.user.name,
      email: membership.user.email,
      phone: membership.user.phone,
      status: membership.status,
      joinedAt: membership.createdAt,
    })),
    fees: {
      feeItems: feeItems.map((item) => ({
        id: item.id,
        name: item.name,
        amount: item.amount,
        termId: item.termId,
        termName: item.term?.name ?? null,
        classArmId: item.classArmId,
        dueDate: item.dueDate,
        createdAt: item.createdAt,
      })),
      invoices: invoices.map((invoice) => ({
        id: invoice.id,
        studentId: invoice.studentId,
        admissionNo: invoice.student.admissionNo,
        studentName: invoice.student.user.name,
        termId: invoice.termId,
        termName: invoice.term.name,
        sessionName: invoice.term.session.name,
        total: invoice.total,
        status: invoice.status,
        dueDate: invoice.dueDate,
        createdAt: invoice.createdAt,
        lines: invoice.lines.map((line) => ({
          id: line.id,
          feeItemId: line.feeItemId,
          description: line.description,
          amount: line.amount,
        })),
        payments: invoice.payments.map((payment) => ({
          id: payment.id,
          amount: payment.amount,
          method: payment.method,
          status: payment.status,
          receiptNo: payment.receiptNo,
          reference: payment.reference,
          paidAt: payment.paidAt,
          createdAt: payment.createdAt,
        })),
      })),
      payments: payments.map((payment) => ({
        id: payment.id,
        invoiceId: payment.invoiceId,
        studentId: payment.studentId,
        amount: payment.amount,
        method: payment.method,
        providerRef: payment.providerRef,
        reference: payment.reference,
        status: payment.status,
        paidAt: payment.paidAt,
        receiptNo: payment.receiptNo,
        note: payment.note,
        createdAt: payment.createdAt,
      })),
    },
    results: {
      gradingSchemes,
      assessmentComponents,
      scores,
      resultSummaries,
      resultPublications,
    },
    announcements: announcements.map((announcement) => ({
      id: announcement.id,
      scope: announcement.scope,
      classArmId: announcement.classArmId,
      subject: announcement.subject,
      title: announcement.title,
      body: announcement.body,
      attachments: announcement.attachments,
      status: announcement.status,
      publishedAt: announcement.publishedAt,
      isPublic: announcement.isPublic,
      authorName: announcement.author.name,
      authorEmail: announcement.author.email,
      createdAt: announcement.createdAt,
      updatedAt: announcement.updatedAt,
    })),
    site: {
      pages: sitePages.map((page) => ({
        id: page.id,
        slug: page.slug,
        title: page.title,
        status: page.status,
        isHome: page.isHome,
        seoTitle: page.seoTitle,
        seoDescription: page.seoDescription,
        createdAt: page.createdAt,
        updatedAt: page.updatedAt,
        blocks: page.blocks.map((block) => ({
          id: block.id,
          type: block.type,
          order: block.order,
          config: block.config,
          visible: block.visible,
          createdAt: block.createdAt,
          updatedAt: block.updatedAt,
        })),
      })),
    },
    timetable: {
      periods: timetablePeriods,
      slots: timetableSlots,
    },
    admissions: admissionApplications.map((application) => ({
      id: application.id,
      applicantName: application.applicantName,
      applicantEmail: application.applicantEmail,
      applicantPhone: application.applicantPhone,
      guardianName: application.guardianName,
      guardianPhone: application.guardianPhone,
      dateOfBirth: application.dateOfBirth,
      gender: application.gender,
      address: application.address,
      classAppliedId: application.classAppliedId,
      classApplied: application.classApplied,
      answers: application.answers,
      status: application.status,
      notes: application.notes,
      reviewedAt: application.reviewedAt,
      convertedStudentId: application.convertedStudentId,
      createdAt: application.createdAt,
      updatedAt: application.updatedAt,
    })),
    billing: {
      subscription: subscription
        ? {
            ...serializeSubscription(subscription),
            plan: serializePlan(subscription.plan),
            pendingPlan: subscription.pendingPlan
              ? serializePlan(subscription.pendingPlan)
              : null,
          }
        : null,
      invoices: billingInvoices.map((invoice) => serializeInvoice(invoice)),
      payments: billingPayments.map((payment) => ({
        id: payment.id,
        invoiceId: payment.invoiceId,
        amount: payment.amount,
        method: payment.method,
        status: payment.status,
        providerRef: payment.providerRef,
        paidAt: payment.paidAt,
        note: payment.note,
        createdAt: payment.createdAt,
      })),
    },
  }

  await recordAudit(prisma, {
    schoolId,
    actorUserId,
    action: 'school.data_exported',
    targetType: 'School',
    targetId: schoolId,
    metadata: {
      students: payload.students.length,
      staff: payload.staff.length,
      invoices: payload.fees.invoices.length,
      announcements: payload.announcements.length,
      sitePages: payload.site.pages.length,
    },
  })

  return { payload, fileName: `school-${school.slug}-export.json` }
}
