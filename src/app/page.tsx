import { type Metadata } from 'next'
import Image, { type ImageProps } from 'next/image'
import Link from 'next/link'
import clsx from 'clsx'

import { Button } from '@/components/Button'
import { Card } from '@/components/Card'
import { Container } from '@/components/Container'
import { YouTubeIcon, GitHubIcon, LinkedInIcon } from '@/components/SocialIcons'
import monzaLapChartDark from '@/app/articles/bumps-charts-f1/monza-lap-chart.webp'
import monzaLapChartLight from '@/app/articles/bumps-charts-f1/monza-lap-chart-light.webp'
import image1 from '@/images/photos/image-1.jpg'
import image2 from '@/images/photos/image-2.jpg'
import image3 from '@/images/photos/image-3.jpg'
import image4 from '@/images/photos/image-4.jpg'
import image5 from '@/images/photos/image-5.jpg'
import logoRedgate from '@/images/logos/redgate.svg'
import logoMulberryHouseSoftware from '@/images/logos/mulberry-house-software.svg'
import logoMulberryHouseSoftwareGrey from '@/images/logos/mulberry-house-software-grey.svg'
import logoCambridgeIntelligence from '@/images/logos/cambridge-intelligence.png'
import logoRacingBulls from '@/images/logos/racing-bulls.svg'
import logoSungard from '@/images/logos/sungard.png'
import logoFidelity from '@/images/logos/fidelity.png'
import logoMathworks from '@/images/logos/mathworks.png'
import logoQinetiq from '@/images/logos/qinetiq.jpeg'
import logoAllotment from '@/images/logos/allotment.svg'
import logoPennant from '@/images/logos/pennant.svg'
import logoCambridgeBumps from '@/images/logos/cambridgebumps.svg'
import { getAllArticles } from '@/lib/articles'
import { type ArticleWithSlug } from '@/lib/articles'

import { personJsonLd } from '@/lib/person'
import { projectWriteUps } from '@/lib/projectWriteUps'

export const metadata: Metadata = {
  alternates: {
    canonical: '/',
    types: {
      'application/rss+xml': '/feed.xml',
    },
  },
}

const selectedProjects = [
  {
    name: 'Allotment',
    description:
      'A VS Code-inspired React component for building resizable split views. 10M+ npm downloads and 1.2k+ GitHub stars.',
    link: {
      href: 'https://allotment.mulberryhousesoftware.com/',
      label: 'Allotment',
    },
    logo: logoAllotment,
    writeUp: projectWriteUps.allotment,
  },
  {
    name: 'Cambridge Bumps',
    description:
      'Interactive charts and historical results for Cambridge University rowing races. Explore over 200 years of bumps racing data.',
    link: {
      href: 'https://www.cambridgebumps.com/',
      label: 'cambridgebumps.com',
    },
    logo: logoCambridgeBumps,
    writeUp: projectWriteUps.cambridgeBumps,
  },
  {
    name: 'Pennant',
    description:
      'High-performance React charting library for financial data. Built on Canvas API for 60fps rendering with technical indicators.',
    link: { href: 'https://github.com/vegaprotocol/pennant', label: 'GitHub' },
    logo: logoPennant,
  },
]

const featuredArticleSlug = 'bumps-charts-f1'

const selectedArticleSlugs = [
  'typescript-monorepos',
  'rowing-puddles',
  'web-workers',
]

function BriefcaseIcon(props: React.ComponentPropsWithoutRef<'svg'>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path
        d="M2.75 9.75a3 3 0 0 1 3-3h12.5a3 3 0 0 1 3 3v8.5a3 3 0 0 1-3 3H5.75a3 3 0 0 1-3-3v-8.5Z"
        className="fill-zinc-100 stroke-zinc-400 dark:fill-zinc-100/10 dark:stroke-zinc-500"
      />
      <path
        d="M3 14.25h6.249c.484 0 .952-.002 1.316.319l.777.682a.996.996 0 0 0 1.316 0l.777-.682c.364-.32.832-.319 1.316-.319H21M8.75 6.5V4.75a2 2 0 0 1 2-2h2.5a2 2 0 0 1 2 2V6.5"
        className="stroke-zinc-400 dark:stroke-zinc-500"
      />
    </svg>
  )
}

function ArrowRightIcon(props: React.ComponentPropsWithoutRef<'svg'>) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" {...props}>
      <path
        d="M8.75 4.75 12.25 8m0 0-3.5 3.25M12.25 8h-8.5"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function LinkIcon(props: React.ComponentPropsWithoutRef<'svg'>) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path
        d="M15.712 11.823a.75.75 0 1 0 1.06 1.06l-1.06-1.06Zm-4.95 1.768a.75.75 0 0 0 1.06-1.06l-1.06 1.06Zm-2.475-1.414a.75.75 0 1 0-1.06-1.06l1.06 1.06Zm4.95-1.768a.75.75 0 1 0-1.06 1.06l1.06-1.06Zm3.359.53-.884.884 1.06 1.06.885-.883-1.061-1.06Zm-4.95-2.12 1.414-1.415L12 6.344l-1.415 1.413 1.061 1.061Zm0 3.535a2.5 2.5 0 0 1 0-3.536l-1.06-1.06a4 4 0 0 0 0 5.656l1.06-1.06Zm4.95-4.95a2.5 2.5 0 0 1 0 3.535L17.656 12a4 4 0 0 0 0-5.657l-1.06 1.06Zm1.06-1.06a4 4 0 0 0-5.656 0l1.06 1.06a2.5 2.5 0 0 1 3.536 0l1.06-1.06Zm-7.07 7.07.176.177 1.06-1.06-.176-.177-1.06 1.06Zm-3.183-.353.884-.884-1.06-1.06-.884.883 1.06 1.06Zm4.95 2.121-1.414 1.414 1.06 1.06 1.415-1.413-1.06-1.061Zm0-3.536a2.5 2.5 0 0 1 0 3.536l1.06 1.06a4 4 0 0 0 0-5.656l-1.06 1.06Zm-4.95 4.95a2.5 2.5 0 0 1 0-3.535L6.344 12a4 4 0 0 0 0 5.656l1.06-1.06Zm-1.06 1.06a4 4 0 0 0 5.657 0l-1.061-1.06a2.5 2.5 0 0 1-3.535 0l-1.061 1.06Zm7.07-7.07-.176-.177-1.06 1.06.176.178 1.06-1.061Z"
        fill="currentColor"
      />
    </svg>
  )
}

function Article({ article }: { article: ArticleWithSlug }) {
  return (
    <Card as="article">
      <Card.Title href={`/articles/${article.slug}`}>
        {article.title}
      </Card.Title>
      <Card.Description>{article.description}</Card.Description>
      <Card.Cta>Read article</Card.Cta>
    </Card>
  )
}

function SocialLink({
  icon: Icon,
  ...props
}: React.ComponentPropsWithoutRef<typeof Link> & {
  icon: React.ComponentType<{ className?: string }>
}) {
  return (
    <Link className="group -m-1 p-1" {...props}>
      <Icon className="h-6 w-6 fill-zinc-500 transition group-hover:fill-zinc-600 dark:fill-zinc-400 dark:group-hover:fill-zinc-300" />
    </Link>
  )
}

function Project({ project }: { project: (typeof selectedProjects)[number] }) {
  return (
    <Card as="li">
      <div className="relative z-10 flex h-12 w-12 items-center justify-center rounded-full bg-white shadow-md ring-1 shadow-zinc-800/5 ring-zinc-900/5 dark:border dark:border-zinc-700/50 dark:bg-zinc-800 dark:ring-0">
        <Image
          src={project.logo}
          alt=""
          width={32}
          height={32}
          className="h-8 w-8"
        />
      </div>
      <h3 className="mt-6 text-base font-semibold text-zinc-800 dark:text-zinc-100">
        <Card.Link href={project.link.href} external>
          {project.name}
        </Card.Link>
      </h3>
      <Card.Description>{project.description}</Card.Description>
      <p className="relative z-10 mt-6 flex text-sm font-medium text-zinc-400 transition group-hover:text-teal-500 dark:text-zinc-200">
        <LinkIcon className="h-6 w-6 flex-none" />
        <span className="ml-2">{project.link.label}</span>
      </p>
      {project.writeUp && (
        <Link
          href={project.writeUp.href}
          className="relative z-30 mt-2 text-sm font-medium text-teal-700 hover:underline dark:text-teal-400"
        >
          {project.writeUp.label}
        </Link>
      )}
    </Card>
  )
}

function SelectedWork() {
  return (
    <Container className="mt-24 md:mt-28">
      <div className="mx-auto max-w-xl lg:max-w-none">
        <h2 className="text-2xl font-bold tracking-tight text-zinc-800 dark:text-zinc-100">
          Selected work
        </h2>
        <ul
          role="list"
          className="mt-10 grid grid-cols-1 gap-x-12 gap-y-16 sm:grid-cols-2 lg:grid-cols-3"
        >
          {selectedProjects.map((project) => (
            <Project key={project.name} project={project} />
          ))}
        </ul>
        <div className="mt-10">
          <Link
            href="/projects"
            className="text-sm font-medium text-teal-500 transition hover:text-teal-600 dark:hover:text-teal-400"
          >
            View all projects <span aria-hidden="true">&rarr;</span>
          </Link>
        </div>
      </div>
    </Container>
  )
}

interface Role {
  company: string
  title: string
  logo: ImageProps['src']
  logoGrey?: ImageProps['src']
  logoOnWhite?: boolean
  logoFullBleed?: boolean
  start: string | { label: string; dateTime: string }
  end: string | { label: string; dateTime: string }
}

function Role({ role }: { role: Role }) {
  let startLabel =
    typeof role.start === 'string' ? role.start : role.start.label
  let startDate =
    typeof role.start === 'string' ? role.start : role.start.dateTime

  let endLabel = typeof role.end === 'string' ? role.end : role.end.label
  let endDate = typeof role.end === 'string' ? role.end : role.end.dateTime

  return (
    <li className="group flex gap-4">
      <div
        className={clsx(
          'relative mt-1 flex h-10 w-10 flex-none items-center justify-center rounded-full shadow-md ring-1 shadow-zinc-800/5 ring-zinc-900/5 dark:border dark:border-zinc-700/50 dark:ring-0',
          role.logoOnWhite ? 'bg-white' : 'dark:bg-zinc-800',
          role.logoFullBleed && 'overflow-hidden',
        )}
      >
        {role.logoGrey ? (
          <>
            <Image
              src={role.logoGrey}
              alt=""
              width={28}
              height={28}
              className="h-7 w-7 object-contain transition duration-300 group-hover:opacity-0 dark:brightness-[1.75]"
            />
            <Image
              src={role.logo}
              alt=""
              width={28}
              height={28}
              className="absolute h-7 w-7 object-contain opacity-0 transition duration-300 group-hover:opacity-100"
            />
          </>
        ) : (
          <Image
            src={role.logo}
            alt=""
            width={28}
            height={28}
            className={clsx(
              'grayscale transition duration-300 group-hover:grayscale-0 dark:brightness-[1.75] dark:group-hover:brightness-100',
              role.logoFullBleed
                ? 'h-full w-full scale-110 object-cover'
                : 'h-7 w-7 object-contain',
            )}
          />
        )}
      </div>
      <dl className="flex min-w-0 flex-auto flex-wrap items-baseline gap-x-2">
        <dt className="sr-only">Company</dt>
        <dd className="min-w-0 flex-1 text-sm font-medium text-zinc-900 dark:text-zinc-100">
          {role.company}
        </dd>
        <dt className="sr-only">Date</dt>
        <dd
          className="ml-auto flex-none text-xs text-zinc-500 dark:text-zinc-400"
          aria-label={`${startLabel} until ${endLabel}`}
        >
          <time dateTime={startDate}>{startLabel}</time>{' '}
          <span aria-hidden="true">—</span>{' '}
          <time dateTime={endDate}>{endLabel}</time>
        </dd>
        <dt className="sr-only">Role</dt>
        <dd className="w-full text-xs text-zinc-500 dark:text-zinc-400">
          {role.title}
        </dd>
      </dl>
    </li>
  )
}

function Resume() {
  let resume: Role[] = [
    {
      company: 'Racing Bulls F1 Team',
      title: 'Senior Software Developer',
      logo: logoRacingBulls,
      start: '2026',
      end: {
        label: 'Present',
        dateTime: new Date().getFullYear().toString(),
      },
    },
    {
      company: 'Cambridge Intelligence',
      title: 'Software Developer',
      logo: logoCambridgeIntelligence,
      start: '2025',
      end: '2026',
    },
    {
      company: 'Mulberry House Software',
      title: 'Independent Consultant & Principal Engineer',
      logo: logoMulberryHouseSoftware,
      logoGrey: logoMulberryHouseSoftwareGrey,
      start: '2016',
      end: '2025',
    },
    {
      company: 'Redgate',
      title: 'Software Developer, then Trainee Product Manager',
      logo: logoRedgate,
      start: '2014',
      end: '2016',
    },
    {
      company: 'SunGard',
      title: 'Software Developer',
      logo: logoSungard,
      logoOnWhite: true,
      start: '2012',
      end: '2014',
    },
    {
      company: 'Fidelity',
      title: 'High Performance Computing Developer',
      logo: logoFidelity,
      logoFullBleed: true,
      start: '2011',
      end: '2012',
    },
    {
      company: 'MathWorks',
      title: 'Application Engineer',
      logo: logoMathworks,
      start: '2008',
      end: '2011',
    },
    {
      company: 'QinetiQ',
      title: 'Research Scientist',
      logo: logoQinetiq,
      logoFullBleed: true,
      start: '2004',
      end: '2008',
    },
  ]

  return (
    <div className="rounded-2xl border border-zinc-100 p-6 dark:border-zinc-700/40">
      <h2 className="flex text-sm font-semibold text-zinc-900 dark:text-zinc-100">
        <BriefcaseIcon className="h-6 w-6 flex-none" />
        <span className="ml-3">Work</span>
      </h2>
      <ol className="mt-6 space-y-4">
        {resume.map((role, roleIndex) => (
          <Role key={roleIndex} role={role} />
        ))}
      </ol>
      <Button href="/cv" variant="secondary" className="group mt-6 w-full">
        CV
        <ArrowRightIcon className="h-4 w-4 stroke-zinc-400 transition group-active:stroke-zinc-600 dark:group-hover:stroke-zinc-50 dark:group-active:stroke-zinc-50" />
      </Button>
    </div>
  )
}

function FeaturedArticle({ article }: { article: ArticleWithSlug }) {
  return (
    <Container className="mt-16 sm:mt-20">
      <Link
        href={`/articles/${article.slug}`}
        aria-labelledby="featured-article-title"
        className="group grid items-center gap-6 rounded-2xl border border-zinc-200 bg-zinc-50 p-5 transition-colors hover:border-teal-500 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal-500 sm:p-7 lg:grid-cols-[2fr_3fr] lg:gap-10 dark:border-zinc-700/50 dark:bg-zinc-800/40 dark:hover:border-teal-400"
      >
        <div>
          <h2
            id="featured-article-title"
            className="text-2xl font-bold tracking-tight text-zinc-800 dark:text-zinc-100"
          >
            {article.title}
          </h2>
          <p className="mt-3 text-sm/6 text-zinc-600 dark:text-zinc-400">
            Follow Kimi Antonelli from 19th on the grid to the lead at Monza,
            and see how pit stops affect the race order.
          </p>
          <span className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-teal-700 group-hover:underline dark:text-teal-400">
            Explore the interactive charts <span aria-hidden="true">&rarr;</span>
          </span>
        </div>
        {[
          { image: monzaLapChartLight, visibility: 'dark:hidden' },
          { image: monzaLapChartDark, visibility: 'hidden dark:block' },
        ].map(({ image, visibility }) => (
          <Image
            key={image.src}
            src={image}
            alt="Monza lap chart highlighting Kimi Antonelli’s climb from 19th on the grid to first by lap 18."
            sizes="(min-width: 1280px) 600px, (min-width: 1024px) 55vw, 90vw"
            className={clsx(
              'h-auto w-full rounded-lg ring-1 ring-zinc-900/10 dark:ring-white/10',
              visibility,
            )}
          />
        ))}
      </Link>
    </Container>
  )
}

function Photos() {
  let rotations = ['rotate-2', '-rotate-2', 'rotate-2', 'rotate-2', '-rotate-2']

  return (
    <div className="mt-16 sm:mt-20">
      <div className="-my-4 flex justify-center gap-5 overflow-hidden py-4 sm:gap-8">
        {[image1, image2, image3, image4, image5].map((image, imageIndex) => (
          <div
            key={image.src}
            className={clsx(
              'relative w-44 flex-none overflow-hidden rounded-xl bg-zinc-100 sm:w-72 sm:rounded-2xl dark:bg-zinc-800',
              rotations[imageIndex % rotations.length],
            )}
          >
            <div className="aspect-9/10">
              <Image
                src={image}
                alt=""
                sizes="(min-width: 640px) 18rem, 11rem"
                className="absolute inset-0 h-full w-full object-cover"
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export default async function Home() {
  let allArticles = await getAllArticles()
  // These are curated rather than chronological, so a renamed article should
  // fail the build instead of quietly disappearing from the homepage.
  let [featuredArticle, ...articles] = [
    featuredArticleSlug,
    ...selectedArticleSlugs,
  ].map((slug) => {
    let article = allArticles.find((article) => article.slug === slug)
    if (!article) {
      throw new Error(
        `Selected article "${slug}" has no matching directory in src/app/articles`,
      )
    }
    return article
  })

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            ...personJsonLd,
          }),
        }}
      />
      <Container className="mt-9">
        <div className="max-w-2xl">
          <h1 className="text-4xl font-bold tracking-tight text-zinc-800 sm:text-5xl dark:text-zinc-100">
            I&apos;m John Walley — software engineer, data visualisation
            specialist, and amateur coxswain.
          </h1>
          <p className="prose dark:prose-invert mt-6 text-base">
            I&apos;m a senior software engineer at Racing Bulls F1 Team, where
            I build data visualisation and analysis tools for aerodynamicists.
            I live in Cambridge.
          </p>
          <div className="mt-6 flex gap-6">
            <SocialLink
              href="https://www.youtube.com/@johnwalley"
              aria-label="Subscribe on YouTube"
              icon={YouTubeIcon}
            />
            <SocialLink
              href="https://github.com/johnwalley"
              aria-label="Follow on GitHub"
              icon={GitHubIcon}
            />
            <SocialLink
              href="https://www.linkedin.com/in/johnwalley"
              aria-label="Follow on LinkedIn"
              icon={LinkedInIcon}
            />
          </div>
        </div>
      </Container>
      <FeaturedArticle article={featuredArticle} />
      <SelectedWork />
      <Container className="mt-24 md:mt-28">
        <div className="mx-auto grid max-w-xl grid-cols-1 gap-y-20 lg:max-w-none lg:grid-cols-2">
          <div className="flex flex-col gap-16">
            <h2 className="-mb-6 text-2xl font-bold tracking-tight text-zinc-800 dark:text-zinc-100">
              Selected writing
            </h2>
            {articles.map((article) => (
              <Article key={article.slug} article={article} />
            ))}
            <Link
              href="/articles"
              className="text-sm font-medium text-teal-500 transition hover:text-teal-600 dark:hover:text-teal-400"
            >
              View all articles <span aria-hidden="true">&rarr;</span>
            </Link>
          </div>
          <div className="space-y-10 lg:pl-16 xl:pl-24">
            <Resume />
          </div>
        </div>
      </Container>
      <Photos />
    </>
  )
}
