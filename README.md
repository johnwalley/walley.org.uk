# walley.org.uk

John Walley's [personal website](https://www.walley.org.uk/) contains his
articles, projects, infographics, and CV. It uses the Next.js App Router,
TypeScript, Tailwind CSS, and MDX.

## Run locally

Use Node.js 24 to match CI and pnpm 9.15.4, as pinned in
[`package.json`](package.json).

```sh
pnpm install --frozen-lockfile
cp .env.example .env.local
```

Set `NEXT_PUBLIC_SITE_URL=http://localhost:3000` in `.env.local` to test
the RSS feed, sitemap, and page metadata with local URLs. Use
`https://www.walley.org.uk` for a production build.

```sh
pnpm dev
```

Open [localhost:3000](http://localhost:3000). The local RSS feed is at
[/feed.xml](http://localhost:3000/feed.xml).

## Find and edit content

| Content | Location |
| --- | --- |
| Home and about pages | [`src/app/page.tsx`](src/app/page.tsx), [`src/app/about/page.tsx`](src/app/about/page.tsx) |
| Projects | [`src/app/projects/page.tsx`](src/app/projects/page.tsx) |
| CV | [`src/app/cv/resume.json`](src/app/cv/resume.json) |
| Infographics and downloadable posters | [`src/app/infographics/page.tsx`](src/app/infographics/page.tsx), [`public/posters/`](public/posters/) |
| Articles | [`src/app/articles/`](src/app/articles/) |

### Add an article

1. Create `src/app/articles/<slug>/page.mdx` from an existing article such as
   [Deranged](src/app/articles/deranged/page.mdx). The directory name becomes
   the URL at `/articles/<slug>`.
2. Export an `article` object with `title`, `description`, `author`, and
   `date` (`YYYY-MM-DD`). Export page metadata with
   `createArticleMetadata(article, '<slug>')`. The article export also feeds
   the site's article listings and RSS.
3. Wrap the MDX content in `ArticleLayout`, passing the `article` object and
   `children` explicitly. Keep article images alongside the MDX. For math or
   article-specific CSS, import the styles in a sibling `layout.tsx`, as in
   [the Deranged layout](src/app/articles/deranged/layout.tsx). This keeps the
   styles scoped to the article route.

## Check your changes

```sh
pnpm lint
pnpm build
```

GitHub Actions runs both checks on pull requests to `main`. For article
changes, open the article and check it appears in `/articles` and
`/feed.xml`. Confirm the build output marks each article route with `○`
(prerendered). Run `pnpm start` after a build to preview the production
server locally.

## License

The site is based on the Spotlight template, which is covered by the
[Tailwind UI license](https://tailwindui.com/license).
