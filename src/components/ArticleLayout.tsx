'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

import { Container } from '@/components/Container'
import { Prose } from '@/components/Prose'
import { type ArticleWithSlug } from '@/lib/articles'
import { formatDate, toIsoDateTime } from '@/lib/formatDate'
import { ogImageUrl } from '@/lib/metadata'
import { siteUrl } from '@/lib/siteUrl'

function ArrowLeftIcon(props: React.ComponentPropsWithoutRef<'svg'>) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" {...props}>
      <path
        d="M7.25 11.25 3.75 8m0 0 3.5-3.25M3.75 8h8.5"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function ArticleLayout({
  article,
  children,
}: {
  article: ArticleWithSlug
  children: React.ReactNode
}) {
  let pathname = usePathname()

  let articleJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: article.title,
    description: article.description,
    image: new URL(ogImageUrl(article.title), siteUrl).href,
    datePublished: toIsoDateTime(article.date),
    ...(article.dateModified && {
      dateModified: toIsoDateTime(article.dateModified),
    }),
    author: {
      '@type': 'Person',
      // Same @id as the Person entity on the homepage, so every article
      // resolves to one author.
      '@id': `${siteUrl}/#person`,
      name: article.author,
      url: `${siteUrl}/about`,
    },
    mainEntityOfPage: `${siteUrl}${pathname}`,
  }

  return (
    <Container className="mt-16 lg:mt-32">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd) }}
      />
      <div className="mx-auto max-w-2xl">
        <Link
          href="/articles"
          className="mb-8 inline-flex items-center gap-2 text-sm font-medium text-teal-700 hover:underline dark:text-teal-400"
        >
          <ArrowLeftIcon className="h-4 w-4 stroke-current" />
          All articles
        </Link>
        <article>
          <header className="flex flex-col">
            <h1 className="mt-6 text-4xl font-bold tracking-tight text-zinc-800 sm:text-5xl dark:text-zinc-100">
              {article.title}
            </h1>
            <p className="mt-4 text-base text-zinc-600 dark:text-zinc-400">
              By{' '}
              <Link
                href="/about"
                rel="author"
                className="font-medium text-zinc-800 transition hover:text-teal-500 dark:text-zinc-200 dark:hover:text-teal-500"
              >
                {article.author}
              </Link>
            </p>
            <time
              dateTime={article.date}
              className="order-first flex items-center text-base text-zinc-500 dark:text-zinc-400"
            >
              <span className="h-4 w-0.5 rounded-full bg-zinc-200 dark:bg-zinc-500" />
              <span className="ml-3">{formatDate(article.date)}</span>
            </time>
          </header>
          <Prose className="mt-8" data-mdx-content>
            {children}
          </Prose>
        </article>
      </div>
    </Container>
  )
}
