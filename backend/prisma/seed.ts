import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import argon2 from 'argon2'
import { createDefaultSitePages } from '../src/modules/site/site.defaults.js'
import { ensureSchoolSubscription } from '../src/modules/billing/billing.service.js'
import { ensureDefaultPlans } from '../src/modules/billing/billing.plans.js'
import { processResults, publishResults } from '../src/modules/results/results.service.js'

const prisma = new PrismaClient()

const PLATFORM_EMAIL = process.env.SEED_PLATFORM_EMAIL ?? 'platform@sam.local'
const PLATFORM_PASSWORD = process.env.SEED_PLATFORM_PASSWORD ?? 'ChangeMe123!'
const DEMO_ADMIN_EMAIL = process.env.SEED_DEMO_ADMIN_EMAIL ?? 'admin@demo.sam.local'
const DEMO_ADMIN_PASSWORD = process.env.SEED_DEMO_ADMIN_PASSWORD ?? 'ChangeMe123!'
const GREENFIELD_ADMIN_EMAIL =
  process.env.SEED_GREENFIELD_ADMIN_EMAIL ?? 'admin@greenfield.sam.local'
const GREENFIELD_ADMIN_PASSWORD =
  process.env.SEED_GREENFIELD_ADMIN_PASSWORD ?? 'ChangeMe123!'
const DEMO_PASSWORD = 'ChangeMe123!'

async function upsertUser(input: {
  email: string
  name: string
  password: string
  platformRole?: 'PLATFORM_ADMIN'
  mustChangePassword?: boolean
}) {
  const passwordHash = await argon2.hash(input.password)
  return prisma.user.upsert({
    where: { email: input.email },
    create: {
      email: input.email,
      name: input.name,
      passwordHash,
      platformRole: input.platformRole,
      mustChangePassword: input.mustChangePassword ?? false,
    },
    update: {
      name: input.name,
      passwordHash,
      platformRole: input.platformRole ?? null,
      mustChangePassword: input.mustChangePassword ?? false,
    },
  })
}

async function seedBasicDemo() {
  const demoAdmin = await upsertUser({
    email: DEMO_ADMIN_EMAIL,
    name: 'Demo Admin',
    password: DEMO_ADMIN_PASSWORD,
  })

  const school = await prisma.school.upsert({
    where: { slug: 'demo' },
    create: {
      name: 'Demo Academy',
      slug: 'demo',
      settings: { contactEmail: DEMO_ADMIN_EMAIL },
    },
    update: {},
  })

  await prisma.membership.upsert({
    where: { userId_schoolId: { userId: demoAdmin.id, schoolId: school.id } },
    create: { userId: demoAdmin.id, schoolId: school.id, role: 'SCHOOL_ADMIN' },
    update: { role: 'SCHOOL_ADMIN', status: 'ACTIVE' },
  })

  await createDefaultSitePages(prisma, school.id, school.name)
  await ensureSchoolSubscription(school.id)
}

async function seedGreenfieldSchool() {
  const now = new Date()
  const admin = await upsertUser({
    email: GREENFIELD_ADMIN_EMAIL,
    name: 'Mrs. Ngozi Adeyemi',
    password: GREENFIELD_ADMIN_PASSWORD,
  })

  const school = await prisma.school.upsert({
    where: { slug: 'greenfield' },
    create: {
      name: 'Greenfield Academy',
      slug: 'greenfield',
      settings: {
        contactEmail: GREENFIELD_ADMIN_EMAIL,
        contactPhone: '+2348030000000',
        address: '12 Learning Way, Lekki, Lagos',
        motto: 'Knowledge, Character, Service',
        primaryColor: '#0F766E',
        secondaryColor: '#F59E0B',
      },
    },
    update: {},
  })

  await prisma.membership.upsert({
    where: { userId_schoolId: { userId: admin.id, schoolId: school.id } },
    create: { userId: admin.id, schoolId: school.id, role: 'SCHOOL_ADMIN', status: 'ACTIVE' },
    update: { role: 'SCHOOL_ADMIN', status: 'ACTIVE' },
  })
  await createDefaultSitePages(prisma, school.id, school.name)

  const plans = await ensureDefaultPlans()
  const growth = plans.growth ?? plans.starter!
  const existingSub = await prisma.subscription.findUnique({ where: { schoolId: school.id } })
  if (!existingSub) {
    const periodEnd = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000)
    await prisma.subscription.create({
      data: {
        schoolId: school.id,
        planId: growth.id,
        status: 'ACTIVE',
        billingCycle: 'TERM',
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        comped: true,
        notes: 'Seeded demo school subscription (complimentary).',
      },
    })
  }
  const subscription = await prisma.subscription.findUniqueOrThrow({
    where: { schoolId: school.id },
  })
  const seedBillingInvoice = await prisma.billingInvoice.upsert({
    where: { invoiceNo: 'BILL-SEED-GREENFIELD-001' },
    create: {
      schoolId: school.id,
      subscriptionId: subscription.id,
      invoiceNo: 'BILL-SEED-GREENFIELD-001',
      planId: growth.id,
      status: 'PAID',
      amount: growth.pricePerTerm || 120000,
      subtotal: growth.pricePerTerm || 120000,
      discountAmount: 0,
      billingCycle: 'TERM',
      periodStart: subscription.currentPeriodStart,
      periodEnd: subscription.currentPeriodEnd,
      issuedAt: subscription.currentPeriodStart,
      paidAt: subscription.currentPeriodStart,
      paymentMethod: 'BANK_TRANSFER',
      paymentReference: 'SEED-BANK-TRANSFER-001',
      notes: 'Seeded paid subscription invoice for demo.',
    },
    update: {},
  })
  const existingBillingPayment = await prisma.billingPayment.findFirst({
    where: { invoiceId: seedBillingInvoice.id },
    select: { id: true },
  })
  if (!existingBillingPayment) {
    await prisma.billingPayment.create({
      data: {
        schoolId: school.id,
        invoiceId: seedBillingInvoice.id,
        amount: seedBillingInvoice.amount,
        method: 'BANK_TRANSFER',
        status: 'SUCCESS',
        providerRef: 'SEED-GREENFIELD-PAY-001',
        paidAt: seedBillingInvoice.paidAt,
        note: 'Seeded bank transfer payment.',
      },
    })
  }

  // Staff
  const staff1 = await upsertUser({
    email: 'staff1@greenfield.sam.local',
    name: 'Mr. Tunde Bakare',
    password: DEMO_PASSWORD,
  })
  const staff2 = await upsertUser({
    email: 'staff2@greenfield.sam.local',
    name: 'Ms. Amaka Nwosu',
    password: DEMO_PASSWORD,
  })
  for (const [staff, phone] of [
    [staff1, '+2348031000001'],
    [staff2, '+2348031000002'],
  ] as const) {
    await prisma.membership.upsert({
      where: { userId_schoolId: { userId: staff.id, schoolId: school.id } },
      create: { userId: staff.id, schoolId: school.id, role: 'STAFF', status: 'ACTIVE' },
      update: { role: 'STAFF', status: 'ACTIVE' },
    })
    await prisma.staffProfile.upsert({
      where: { userId: staff.id },
      create: { schoolId: school.id, userId: staff.id, phone },
      update: { phone },
    })
  }

  // Classes and subjects
  const classA = await prisma.classArm.upsert({
    where: { schoolId_level_arm: { schoolId: school.id, level: 'JSS 1', arm: 'A' } },
    create: { schoolId: school.id, level: 'JSS 1', arm: 'A' },
    update: {},
  })
  const classB = await prisma.classArm.upsert({
    where: { schoolId_level_arm: { schoolId: school.id, level: 'JSS 1', arm: 'B' } },
    create: { schoolId: school.id, level: 'JSS 1', arm: 'B' },
    update: {},
  })

  const subjectSeeds = [
    { name: 'Mathematics', code: 'MTH' },
    { name: 'English Language', code: 'ENG' },
    { name: 'Basic Science', code: 'BSC' },
    { name: 'Civic Education', code: 'CIV' },
  ]
  const subjects: Array<{ id: string; name: string }> = []
  for (const seed of subjectSeeds) {
    const subject = await prisma.subject.upsert({
      where: { schoolId_name: { schoolId: school.id, name: seed.name } },
      create: { schoolId: school.id, name: seed.name, code: seed.code },
      update: {},
    })
    subjects.push(subject)
  }
  for (const classArm of [classA, classB]) {
    for (const subject of subjects) {
      await prisma.classSubject.upsert({
        where: { classArmId_subjectId: { classArmId: classArm.id, subjectId: subject.id } },
        create: { schoolId: school.id, classArmId: classArm.id, subjectId: subject.id },
        update: {},
      })
    }
  }

  // Session with 3 terms
  const session = await prisma.academicSession.upsert({
    where: { schoolId_name: { schoolId: school.id, name: '2025/2026' } },
    create: {
      schoolId: school.id,
      name: '2025/2026',
      startsAt: new Date('2025-09-01T00:00:00.000Z'),
      endsAt: new Date('2026-07-31T00:00:00.000Z'),
    },
    update: {},
  })
  const termSeeds = [
    {
      name: 'First Term',
      startsAt: new Date('2025-09-08T00:00:00.000Z'),
      endsAt: new Date('2025-12-12T00:00:00.000Z'),
      isCurrent: true,
    },
    {
      name: 'Second Term',
      startsAt: new Date('2026-01-05T00:00:00.000Z'),
      endsAt: new Date('2026-04-03T00:00:00.000Z'),
      isCurrent: false,
    },
    {
      name: 'Third Term',
      startsAt: new Date('2026-04-20T00:00:00.000Z'),
      endsAt: new Date('2026-07-17T00:00:00.000Z'),
      isCurrent: false,
    },
  ]
  const terms: Array<{ id: string; name: string; startsAt: Date | null }> = []
  for (const seed of termSeeds) {
    const term = await prisma.term.upsert({
      where: { sessionId_name: { sessionId: session.id, name: seed.name } },
      create: {
        schoolId: school.id,
        sessionId: session.id,
        name: seed.name,
        startsAt: seed.startsAt,
        endsAt: seed.endsAt,
        isCurrent: seed.isCurrent,
      },
      update: {},
    })
    terms.push(term)
  }
  const firstTerm = terms[0]!
  const secondTerm = terms[1]!

  // Teaching assignments
  const subjectByName = new Map(subjects.map((subject) => [subject.name, subject]))
  const teachingPairs = [
    { subject: subjectByName.get('Mathematics')!, staffId: staff1.id },
    { subject: subjectByName.get('Basic Science')!, staffId: staff1.id },
    { subject: subjectByName.get('English Language')!, staffId: staff2.id },
    { subject: subjectByName.get('Civic Education')!, staffId: staff2.id },
  ]
  for (const classArm of [classA, classB]) {
    for (const pair of teachingPairs) {
      await prisma.teachingAssignment.upsert({
        where: {
          staffUserId_classArmId_subjectId: {
            staffUserId: pair.staffId,
            classArmId: classArm.id,
            subjectId: pair.subject.id,
          },
        },
        create: {
          schoolId: school.id,
          staffUserId: pair.staffId,
          classArmId: classArm.id,
          subjectId: pair.subject.id,
        },
        update: {},
      })
    }
  }

  // Grading scheme + bands
  let scheme = await prisma.gradingScheme.findFirst({
    where: { schoolId: school.id, isActive: true },
    include: { bands: true },
    orderBy: [{ updatedAt: 'desc' }],
  })
  if (!scheme) {
    scheme = await prisma.gradingScheme.create({
      data: {
        schoolId: school.id,
        name: 'Standard Grading',
        isActive: true,
        bands: {
          create: [
            { min: 70, max: 100, letter: 'A', remark: 'Excellent', order: 0 },
            { min: 60, max: 69, letter: 'B', remark: 'Very Good', order: 1 },
            { min: 50, max: 59, letter: 'C', remark: 'Good', order: 2 },
            { min: 40, max: 49, letter: 'D', remark: 'Fair', order: 3 },
            { min: 0, max: 39, letter: 'F', remark: 'Needs Improvement', order: 4 },
          ],
        },
      },
      include: { bands: true },
    })
  }

  // Assessment components sum to 100
  const ca = await prisma.assessmentComponent.upsert({
    where: { schoolId_name: { schoolId: school.id, name: 'Continuous Assessment' } },
    create: { schoolId: school.id, name: 'Continuous Assessment', maxScore: 40, order: 0 },
    update: {},
  })
  const exam = await prisma.assessmentComponent.upsert({
    where: { schoolId_name: { schoolId: school.id, name: 'Examination' } },
    create: { schoolId: school.id, name: 'Examination', maxScore: 60, order: 1 },
    update: {},
  })

  // Students with verified channels
  const studentSeeds = [
    {
      admissionNo: 'GRN-2025-001',
      fullName: 'Ada Okonkwo',
      classArmId: classA.id,
      gender: 'Female',
      dateOfBirth: '2013-05-14',
      phone: '+2348033000001',
      guardianName: 'Chinedu Okonkwo',
      guardianPhone: '+2348034000001',
      email: 'ada.okonkwo@greenfield.sam.local',
    },
    {
      admissionNo: 'GRN-2025-002',
      fullName: 'Tobi Adebayo',
      classArmId: classA.id,
      gender: 'Male',
      dateOfBirth: '2013-08-22',
      phone: '+2348033000002',
      guardianName: 'Funke Adebayo',
      guardianPhone: '+2348034000002',
      email: 'tobi.adebayo@greenfield.sam.local',
    },
    {
      admissionNo: 'GRN-2025-003',
      fullName: 'Zainab Bello',
      classArmId: classA.id,
      gender: 'Female',
      dateOfBirth: '2013-02-09',
      phone: '+2348033000003',
      guardianName: 'Musa Bello',
      guardianPhone: '+2348034000003',
      email: 'zainab.bello@greenfield.sam.local',
    },
    {
      admissionNo: 'GRN-2025-004',
      fullName: 'Emeka Nnamdi',
      classArmId: classB.id,
      gender: 'Male',
      dateOfBirth: '2013-11-03',
      phone: '+2348033000004',
      guardianName: 'Chika Nnamdi',
      guardianPhone: '+2348034000004',
      email: 'emeka.nnamdi@greenfield.sam.local',
    },
    {
      admissionNo: 'GRN-2025-005',
      fullName: 'Aisha Sani',
      classArmId: classB.id,
      gender: 'Female',
      dateOfBirth: '2013-06-27',
      phone: '+2348033000005',
      guardianName: 'Ibrahim Sani',
      guardianPhone: '+2348034000005',
      email: 'aisha.sani@greenfield.sam.local',
    },
    {
      admissionNo: 'GRN-2025-006',
      fullName: 'Daniel Osei',
      classArmId: classB.id,
      gender: 'Male',
      dateOfBirth: '2013-01-19',
      phone: '+2348033000006',
      guardianName: 'Grace Osei',
      guardianPhone: '+2348034000006',
      email: 'daniel.osei@greenfield.sam.local',
    },
  ]

  const students: Array<{
    profileId: string
    userId: string
    admissionNo: string
    fullName: string
    classArmId: string
    email: string
    phone: string
  }> = []

  for (const [index, seed] of studentSeeds.entries()) {
    const user = await upsertUser({
      email: seed.email,
      name: seed.fullName,
      password: DEMO_PASSWORD,
    })
    await prisma.membership.upsert({
      where: { userId_schoolId: { userId: user.id, schoolId: school.id } },
      create: { userId: user.id, schoolId: school.id, role: 'STUDENT', status: 'ACTIVE' },
      update: { role: 'STUDENT', status: 'ACTIVE' },
    })
    const profile = await prisma.studentProfile.upsert({
      where: { userId: user.id },
      create: {
        schoolId: school.id,
        userId: user.id,
        admissionNo: seed.admissionNo,
        classArmId: seed.classArmId,
        phone: seed.phone,
        gender: seed.gender,
        dateOfBirth: new Date(seed.dateOfBirth),
        guardianName: seed.guardianName,
        guardianPhone: seed.guardianPhone,
        status: 'ACTIVE',
      },
      update: {
        admissionNo: seed.admissionNo,
        classArmId: seed.classArmId,
        phone: seed.phone,
        gender: seed.gender,
        dateOfBirth: new Date(seed.dateOfBirth),
        guardianName: seed.guardianName,
        guardianPhone: seed.guardianPhone,
        status: 'ACTIVE',
      },
    })
    const verifiedAt = new Date()
    const emailChannel = await prisma.announcementChannel.upsert({
      where: {
        schoolId_type_value: { schoolId: school.id, type: 'EMAIL', value: seed.email },
      },
      create: { schoolId: school.id, type: 'EMAIL', value: seed.email, verifiedAt },
      update: { verifiedAt },
    })
    await prisma.channelLink.upsert({
      where: { channelId_userId: { channelId: emailChannel.id, userId: user.id } },
      create: { channelId: emailChannel.id, userId: user.id, relationship: 'SELF', verifiedAt },
      update: { verifiedAt },
    })
    if (index < 2) {
      const smsChannel = await prisma.announcementChannel.upsert({
        where: {
          schoolId_type_value: { schoolId: school.id, type: 'SMS', value: seed.phone },
        },
        create: { schoolId: school.id, type: 'SMS', value: seed.phone, verifiedAt },
        update: { verifiedAt },
      })
      await prisma.channelLink.upsert({
        where: { channelId_userId: { channelId: smsChannel.id, userId: user.id } },
        create: { channelId: smsChannel.id, userId: user.id, relationship: 'SELF', verifiedAt },
        update: { verifiedAt },
      })
    }
    students.push({
      profileId: profile.id,
      userId: user.id,
      admissionNo: seed.admissionNo,
      fullName: seed.fullName,
      classArmId: seed.classArmId,
      email: seed.email,
      phone: seed.phone,
    })
  }

  // Scores for First Term across all subjects/components
  const subjectList = subjects.map((subject) => subjectByName.get(subject.name)!)
  for (const [studentIndex, student] of students.entries()) {
    for (const [subjectIndex, subject] of subjectList.entries()) {
      const caValue = 24 + ((studentIndex * 5 + subjectIndex * 3) % 16)
      const examValue = 28 + ((studentIndex * 9 + subjectIndex * 7) % 30)
      const enteredBy = teachingPairs.find((pair) => pair.subject.id === subject.id)!.staffId
      for (const [component, value] of [
        [ca, caValue],
        [exam, examValue],
      ] as const) {
        await prisma.score.upsert({
          where: {
            studentId_subjectId_classArmId_termId_componentId: {
              studentId: student.profileId,
              subjectId: subject.id,
              classArmId: student.classArmId,
              termId: firstTerm.id,
              componentId: component.id,
            },
          },
          create: {
            schoolId: school.id,
            studentId: student.profileId,
            subjectId: subject.id,
            classArmId: student.classArmId,
            termId: firstTerm.id,
            componentId: component.id,
            value,
            enteredBy,
          },
          update: {},
        })
      }
    }
  }

  // Process and publish First Term results per class
  for (const classArm of [classA, classB]) {
    const existingPublication = await prisma.resultPublication.findUnique({
      where: {
        classArmId_termId: { classArmId: classArm.id, termId: firstTerm.id },
      },
    })
    if (!existingPublication || existingPublication.status !== 'PUBLISHED') {
      if (!existingPublication) {
        await processResults(school.id, admin.id, {
          classArmId: classArm.id,
          termId: firstTerm.id,
        })
      }
      await publishResults(school.id, admin.id, {
        classArmId: classArm.id,
        termId: firstTerm.id,
      })
    }
  }

  // Report card meta
  const summaries = await prisma.resultSummary.findMany({
    where: { schoolId: school.id, termId: firstTerm.id },
    orderBy: [{ classArmId: 'asc' }, { position: 'asc' }],
  })
  for (const [index, summary] of summaries.entries()) {
    await prisma.resultSummary.update({
      where: { id: summary.id },
      data: {
        attendancePresent: 106 + (index % 5),
        attendanceTotal: 120,
        classTeacherRemark:
          summary.average >= 70
            ? 'Excellent performance. Keep it up!'
            : 'A good effort. More focus on revision will help.',
        principalRemark: 'We are proud of your progress this term.',
        nextTermStartsAt: secondTerm.startsAt,
      },
    })
  }

  // Fee items, invoices, manual payments
  const dueDate = new Date('2025-09-30T00:00:00.000Z')
  const feeItems = [
    {
      id: 'seed-greenfield-fee-tuition',
      name: 'Tuition',
      amount: 50_000,
    },
    {
      id: 'seed-greenfield-fee-levy',
      name: 'Development Levy',
      amount: 10_000,
    },
  ]
  for (const item of feeItems) {
    await prisma.feeItem.upsert({
      where: { id: item.id },
      create: {
        id: item.id,
        schoolId: school.id,
        name: item.name,
        amount: item.amount,
        termId: firstTerm.id,
        dueDate,
      },
      update: {},
    })
  }
  const totalFees = feeItems.reduce((sum, item) => sum + item.amount, 0)

  const paymentsToSeed = [
    {
      admissionNo: 'GRN-2025-001',
      providerRef: 'SEED-GRN-PAY-001',
      receiptNo: 'RCPT-GRN-0001',
      amount: totalFees,
      method: 'CASH' as const,
      note: 'Full payment for First Term',
    },
    {
      admissionNo: 'GRN-2025-002',
      providerRef: 'SEED-GRN-PAY-002',
      receiptNo: 'RCPT-GRN-0002',
      amount: 30_000,
      method: 'TRANSFER' as const,
      note: 'Part payment for First Term',
    },
  ]

  for (const student of students) {
    const invoice = await prisma.invoice.upsert({
      where: { studentId_termId: { studentId: student.profileId, termId: firstTerm.id } },
      create: {
        schoolId: school.id,
        studentId: student.profileId,
        termId: firstTerm.id,
        total: totalFees,
        status: 'UNPAID',
        dueDate,
        lines: {
          create: feeItems.map((item) => ({
            feeItemId: item.id,
            description: item.name,
            amount: item.amount,
          })),
        },
      },
      update: {},
    })

    const paymentSeed = paymentsToSeed.find(
      (payment) => payment.admissionNo === student.admissionNo,
    )
    if (paymentSeed) {
      await prisma.payment.upsert({
        where: { providerRef: paymentSeed.providerRef },
        create: {
          schoolId: school.id,
          invoiceId: invoice.id,
          studentId: student.profileId,
          amount: paymentSeed.amount,
          method: paymentSeed.method,
          providerRef: paymentSeed.providerRef,
          reference: paymentSeed.providerRef,
          status: 'SUCCESS',
          paidAt: dueDate,
          recordedBy: admin.id,
          receiptNo: paymentSeed.receiptNo,
          note: paymentSeed.note,
        },
        update: {},
      })
    }

    const paid = await prisma.payment.aggregate({
      where: { invoiceId: invoice.id, status: 'SUCCESS' },
      _sum: { amount: true },
    })
    const paidAmount = paid._sum.amount ?? 0
    const status = paidAmount >= invoice.total ? 'PAID' : paidAmount > 0 ? 'PARTIAL' : 'UNPAID'
    await prisma.invoice.update({ where: { id: invoice.id }, data: { status } })
  }

  // Announcements (school, class and public)
  const announcements = [
    {
      id: 'seed-greenfield-announcement-1',
      authorId: admin.id,
      scope: 'SCHOOL' as const,
      classArmId: null,
      subject: 'Welcome',
      title: 'Welcome to the 2025/2026 academic session',
      body: 'We are delighted to welcome all students, parents and staff to a new academic session. Please report to your class teacher on the first day.',
      isPublic: true,
      publishedAt: new Date('2025-09-08T08:00:00.000Z'),
    },
    {
      id: 'seed-greenfield-announcement-2',
      authorId: staff1.id,
      scope: 'CLASS' as const,
      classArmId: classA.id,
      subject: 'Mathematics',
      title: 'JSS 1A Mathematics assignment',
      body: 'Complete exercises 1 to 10 on fractions in your workbook and submit on Friday.',
      isPublic: false,
      publishedAt: new Date('2025-09-15T10:00:00.000Z'),
    },
    {
      id: 'seed-greenfield-announcement-3',
      authorId: admin.id,
      scope: 'SCHOOL' as const,
      classArmId: null,
      subject: 'Results',
      title: 'First Term results are now published',
      body: 'Students can log in to view their published First Term results. Parents may contact the school office for enquiries.',
      isPublic: true,
      publishedAt: new Date('2025-12-15T09:00:00.000Z'),
    },
  ]
  for (const announcement of announcements) {
    await prisma.announcement.upsert({
      where: { id: announcement.id },
      create: {
        ...announcement,
        schoolId: school.id,
        status: 'PUBLISHED',
        publishedAt: announcement.publishedAt,
      },
      update: {},
    })
  }

  // Site pages with an extra gallery page and gallery block
  await prisma.sitePage.upsert({
    where: { schoolId_slug: { schoolId: school.id, slug: 'gallery' } },
    create: {
      schoolId: school.id,
      slug: 'gallery',
      title: 'Gallery',
      status: 'PUBLISHED',
      isHome: false,
      seoTitle: 'Gallery — Greenfield Academy',
      seoDescription: 'Snapshots of life and learning at Greenfield Academy.',
      blocks: {
        create: [
          {
            type: 'gallery',
            order: 0,
            config: {
              heading: 'Life at Greenfield',
              body: 'A glimpse of our campus, classrooms and co-curricular activities.',
              images: [
                {
                  url: '/uploads/greenfield-campus.jpg',
                  alt: 'Greenfield Academy campus',
                  caption: 'Our campus',
                },
                {
                  url: '/uploads/greenfield-science-lab.jpg',
                  alt: 'Science laboratory',
                  caption: 'Science laboratory',
                },
              ],
            },
          },
        ],
      },
    },
    update: {},
  })
  const homePage = await prisma.sitePage.findUnique({
    where: { schoolId_slug: { schoolId: school.id, slug: 'home' } },
  })
  if (homePage) {
    const existingGalleryBlock = await prisma.siteBlock.findFirst({
      where: { pageId: homePage.id, type: 'gallery' },
    })
    if (!existingGalleryBlock) {
      await prisma.siteBlock.create({
        data: {
          pageId: homePage.id,
          type: 'gallery',
          order: 2,
          visible: true,
          config: {
            heading: 'Explore our campus',
            body: 'See the spaces where our students learn and grow.',
            images: [
              {
                url: '/uploads/greenfield-campus.jpg',
                alt: 'Greenfield Academy campus',
                caption: 'Our campus',
              },
              {
                url: '/uploads/greenfield-library.jpg',
                alt: 'School library',
                caption: 'Library',
              },
            ],
          },
        },
      })
    }
  }

  // Timetable periods and slots
  const periodSeeds = [
    { label: 'Assembly', startTime: '07:45', endTime: '08:00', order: 0 },
    { label: 'Period 1', startTime: '08:00', endTime: '08:45', order: 1 },
    { label: 'Break', startTime: '08:45', endTime: '09:00', order: 2 },
    { label: 'Period 2', startTime: '09:00', endTime: '09:45', order: 3 },
  ]
  const periods: Array<{ id: string; label: string }> = []
  for (const seed of periodSeeds) {
    const period = await prisma.timetablePeriod.upsert({
      where: { schoolId_label: { schoolId: school.id, label: seed.label } },
      create: { schoolId: school.id, ...seed },
      update: {},
    })
    periods.push(period)
  }
  const period1 = periods.find((period) => period.label === 'Period 1')!
  const period2 = periods.find((period) => period.label === 'Period 2')!
  const slotPlan: Array<{ periodId: string; subjectName: string; staffId: string }> = [
    { periodId: period1.id, subjectName: 'Mathematics', staffId: staff1.id },
    { periodId: period2.id, subjectName: 'English Language', staffId: staff2.id },
  ]
  for (const classArm of [classA, classB]) {
    for (let dayOfWeek = 1; dayOfWeek <= 5; dayOfWeek += 1) {
      for (const plan of slotPlan) {
        const subject = subjectByName.get(plan.subjectName)!
        await prisma.timetableSlot.upsert({
          where: {
            classArmId_dayOfWeek_periodId: {
              classArmId: classArm.id,
              dayOfWeek,
              periodId: plan.periodId,
            },
          },
          create: {
            schoolId: school.id,
            classArmId: classArm.id,
            dayOfWeek,
            periodId: plan.periodId,
            subjectId: subject.id,
            staffId: plan.staffId,
          },
          update: {},
        })
      }
    }
  }

  // Admissions applications
  const applications = [
    {
      id: 'seed-greenfield-admission-1',
      applicantName: 'Chisom Eze',
      applicantEmail: 'chisom.eze@example.com',
      applicantPhone: '+2348035000001',
      guardianName: 'Obinna Eze',
      guardianPhone: '+2348035000011',
      gender: 'Female',
      classAppliedId: classA.id,
      status: 'NEW' as const,
    },
    {
      id: 'seed-greenfield-admission-2',
      applicantName: 'Yusuf Lawal',
      applicantEmail: 'yusuf.lawal@example.com',
      applicantPhone: '+2348035000002',
      guardianName: 'Hauwa Lawal',
      guardianPhone: '+2348035000012',
      gender: 'Male',
      classAppliedId: classB.id,
      status: 'UNDER_REVIEW' as const,
    },
  ]
  for (const application of applications) {
    await prisma.admissionApplication.upsert({
      where: { id: application.id },
      create: {
        ...application,
        schoolId: school.id,
        answers: {},
      },
      update: {},
    })
  }
}

async function main() {
  await ensureDefaultPlans()

  await upsertUser({
    email: PLATFORM_EMAIL,
    name: 'SAM Platform Admin',
    password: PLATFORM_PASSWORD,
    platformRole: 'PLATFORM_ADMIN',
  })

  await seedBasicDemo()
  await seedGreenfieldSchool()

  console.log(
    `Seeded platform admin (${PLATFORM_EMAIL}), demo school admin (${DEMO_ADMIN_EMAIL}) and Greenfield demo school admin (${GREENFIELD_ADMIN_EMAIL}).`,
  )
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
