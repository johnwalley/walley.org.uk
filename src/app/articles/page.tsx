import { SimpleLayout } from '@/components/SimpleLayout'
import { getAllArticles } from '@/lib/articles'
import { createPageMetadata } from '@/lib/metadata'

import { ArticleSearch } from './ArticleSearch'

export const metadata = createPageMetadata({
  title: 'Articles',
  description:
    'My long-form thoughts on programming, data visualization, and more, collected in chronological order.',
  path: '/articles',
})

export default async function ArticlesIndex() {
  let articles = await getAllArticles()

  return (
    <SimpleLayout
      title="Writing on software design, data visualization, and the software industry."
      intro="All of my long-form thoughts on programming, data visualization, and more, collected in chronological order."
    >
      <a
        href="/feed.xml"
        className="mb-8 inline-block text-sm font-medium text-teal-700 hover:underline dark:text-teal-400"
      >
        Subscribe via RSS
      </a>
      <ArticleSearch articles={articles} />
    </SimpleLayout>
  )
}
