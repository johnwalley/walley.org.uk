'use client'

import { useState } from 'react'

import { Card } from '@/components/Card'
import { type ArticleWithSlug } from '@/lib/articles'
import { formatDate } from '@/lib/formatDate'

function Article({ article }: { article: ArticleWithSlug }) {
  return (
    <article className="md:grid md:grid-cols-4 md:items-baseline">
      <Card className="md:col-span-3">
        <Card.Title href={`/articles/${article.slug}`}>
          {article.title}
        </Card.Title>
        <Card.Eyebrow
          as="time"
          dateTime={article.date}
          className="md:hidden"
          decorate
        >
          {formatDate(article.date)}
        </Card.Eyebrow>
        <Card.Description>{article.description}</Card.Description>
        <Card.Cta>Read article</Card.Cta>
      </Card>
      <Card.Eyebrow
        as="time"
        dateTime={article.date}
        className="mt-1 hidden md:block"
      >
        {formatDate(article.date)}
      </Card.Eyebrow>
    </article>
  )
}

export function ArticleSearch({ articles }: { articles: ArticleWithSlug[] }) {
  const [query, setQuery] = useState('')
  const search = query.trim().toLowerCase()
  const terms = search.split(/\s+/)
  const results = search
    ? articles.filter(({ title, description }) => {
        const text = `${title} ${description}`.toLowerCase()
        return terms.every((term) => text.includes(term))
      })
    : articles

  return (
    <>
      <div role="search" className="mb-8 max-w-sm">
        <label
          htmlFor="article-search"
          className="block text-sm font-medium text-zinc-800 dark:text-zinc-100"
        >
          Search articles
        </label>
        <input
          id="article-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          className="mt-2 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 dark:focus-visible:outline-teal-400"
        />
      </div>
      <p
        role="status"
        className="text-sm text-zinc-600 not-empty:mb-6 dark:text-zinc-400"
      >
        {search &&
          (results.length === 0
            ? 'No articles match your search.'
            : `${results.length} ${results.length === 1 ? 'article' : 'articles'} found`)}
      </p>
      {results.length > 0 && (
        <div className="md:border-l md:border-zinc-100 md:pl-6 md:dark:border-zinc-700/40">
          <div className="flex max-w-3xl flex-col space-y-16">
            {results.map((article) => (
              <Article key={article.slug} article={article} />
            ))}
          </div>
        </div>
      )}
    </>
  )
}
