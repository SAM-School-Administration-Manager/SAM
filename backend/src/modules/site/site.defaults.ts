import { Prisma } from '@prisma/client'

type Db = Prisma.TransactionClient

type DefaultBlock = {
  type: string
  config: Record<string, unknown>
}

type DefaultPage = {
  slug: string
  title: string
  isHome: boolean
  seoTitle?: string
  seoDescription?: string
  blocks: DefaultBlock[]
}

function defaultPagesFor(schoolName: string): DefaultPage[] {
  return [
    {
      slug: 'home',
      title: 'Home',
      isHome: true,
      seoTitle: schoolName,
      seoDescription: `Welcome to ${schoolName}. Explore our programmes, news and admissions.`,
      blocks: [
        {
          type: 'hero',
          config: {
            heading: schoolName,
            subheading: 'A place where every learner is known, challenged and supported.',
            primaryLabel: 'Apply for admission',
            primaryHref: '/admissions',
            secondaryLabel: 'Student login',
            secondaryHref: '/login',
            alignment: 'left',
          },
        },
        {
          type: 'cta',
          config: {
            heading: 'Ready to join our community?',
            body: 'Learn more about admissions or get in touch with our school office.',
            buttonLabel: 'Contact the school',
            buttonHref: '/contact',
          },
        },
      ],
    },
    {
      slug: 'about',
      title: 'About',
      seoTitle: `About ${schoolName}`,
      seoDescription: `Learn more about ${schoolName}.`,
      isHome: false,
      blocks: [
        {
          type: 'richText',
          config: {
            heading: `About ${schoolName}`,
            body: `${schoolName} is committed to academic excellence and the holistic development of every student.\n\nUse this page to share your school's history, values, leadership and facilities.`,
            alignment: 'left',
          },
        },
      ],
    },
    {
      slug: 'contact',
      title: 'Contact',
      seoTitle: `Contact ${schoolName}`,
      isHome: false,
      blocks: [
        {
          type: 'contact',
          config: {
            heading: 'Contact us',
            body: 'We would love to hear from you. Reach out to the school office using the details below.',
          },
        },
      ],
    },
    {
      slug: 'admissions',
      title: 'Admissions',
      seoTitle: `Admissions — ${schoolName}`,
      isHome: false,
      blocks: [
        {
          type: 'admissions',
          config: {
            heading: 'Admissions',
            body: 'Applications are open. Contact our admissions team to learn about entry requirements and enrolment.',
            buttonLabel: 'Enquire about admissions',
            buttonHref: '/contact',
            showForm: false,
          },
        },
      ],
    },
  ]
}

/**
 * Creates the default public pages for a school if it has none yet.
 * Safe to call from signup transactions and idempotently from read paths.
 */
export async function createDefaultSitePages(
  db: Db,
  schoolId: string,
  schoolName: string,
): Promise<void> {
  const existing = await db.sitePage.findFirst({
    where: { schoolId },
    select: { id: true },
  })
  if (existing) return

  for (const page of defaultPagesFor(schoolName)) {
    try {
      await db.sitePage.create({
        data: {
          schoolId,
          slug: page.slug,
          title: page.title,
          status: 'PUBLISHED',
          isHome: page.isHome,
          seoTitle: page.seoTitle ?? null,
          seoDescription: page.seoDescription ?? null,
          blocks: {
            create: page.blocks.map((block, index) => ({
              type: block.type,
              order: index,
              config: block.config as Prisma.InputJsonValue,
            })),
          },
        },
      })
    } catch (error) {
      // Another request may have created the same default page concurrently.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) {
        throw error
      }
    }
  }
}

export async function ensureDefaultSitePages(
  db: Db,
  schoolId: string,
  schoolName: string,
): Promise<void> {
  await createDefaultSitePages(db, schoolId, schoolName)
}
