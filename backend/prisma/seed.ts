import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import argon2 from 'argon2'

const prisma = new PrismaClient()

const PLATFORM_EMAIL = process.env.SEED_PLATFORM_EMAIL ?? 'platform@sam.local'
const PLATFORM_PASSWORD = process.env.SEED_PLATFORM_PASSWORD ?? 'ChangeMe123!'
const DEMO_ADMIN_EMAIL = process.env.SEED_DEMO_ADMIN_EMAIL ?? 'admin@demo.sam.local'
const DEMO_ADMIN_PASSWORD = process.env.SEED_DEMO_ADMIN_PASSWORD ?? 'ChangeMe123!'

async function upsertUser(input: {
  email: string
  name: string
  password: string
  platformRole?: 'PLATFORM_ADMIN'
}) {
  const passwordHash = await argon2.hash(input.password)
  return prisma.user.upsert({
    where: { email: input.email },
    create: {
      email: input.email,
      name: input.name,
      passwordHash,
      platformRole: input.platformRole,
    },
    update: {
      name: input.name,
      passwordHash,
      platformRole: input.platformRole ?? null,
    },
  })
}

async function main() {
  await upsertUser({
    email: PLATFORM_EMAIL,
    name: 'SAM Platform Admin',
    password: PLATFORM_PASSWORD,
    platformRole: 'PLATFORM_ADMIN',
  })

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

  console.log(`Seeded platform admin (${PLATFORM_EMAIL}) and demo school admin (${DEMO_ADMIN_EMAIL}).`)
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
