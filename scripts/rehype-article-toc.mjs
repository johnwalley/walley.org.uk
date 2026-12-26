function element(tagName, properties, children) {
  return { type: 'element', tagName, properties, children }
}

function text(value) {
  return { type: 'text', value }
}

function headingText(node) {
  if (node.type === 'text') return node.value
  if (node.tagName === 'img') return node.properties.alt ?? ''
  return node.children?.map(headingText).join('') ?? ''
}

function contentsList(entries, className) {
  return element(
    'ul',
    { className, role: 'list' },
    entries.map(({ id, label, subsections }) => {
      const children = [
        element(
          'a',
          {
            href: `#${id}`,
            className:
              'inline-block py-0.5 text-teal-700 hover:underline dark:text-teal-400',
          },
          [text(label)],
        ),
      ]
      if (subsections.length) {
        children.push(contentsList(subsections, 'mt-1 space-y-1 pl-4'))
      }
      return element('li', {}, children)
    }),
  )
}

export default function rehypeArticleToc() {
  return (tree, file) => {
    if (!/[/\\]articles[/\\][^/\\]+[/\\]page\.mdx$/.test(file.path ?? ''))
      return

    const headings = tree.children
      .filter(
        (node) =>
          node.type === 'element' && ['h2', 'h3'].includes(node.tagName),
      )
      .map((node) => ({ node, label: headingText(node).trim() }))
      .filter(({ label }) => label)

    const ids = new Set(['main-content'])
    const entries = []
    let section

    for (const { node, label } of headings) {
      const slug =
        label
          .normalize('NFC')
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\p{M}\s-]/gu, '')
          .trim()
          .replace(/[\s-]+/g, '-') || 'section'
      let id = slug
      for (let suffix = 2; ids.has(id); suffix++) id = `${slug}-${suffix}`
      ids.add(id)
      node.properties.id = id

      const entry = { id, label, subsections: [] }
      if (node.tagName === 'h2') section = entry
      if (node.tagName === 'h3' && section) {
        section.subsections.push(entry)
      } else {
        entries.push(entry)
      }
    }

    if (headings.length < 4) return

    tree.children.unshift(
      element(
        'nav',
        {
          ariaLabel: 'On this page',
          dataArticleToc: '',
          className:
            'not-prose mb-8 rounded-xl border border-zinc-200 px-5 py-4 text-sm dark:border-zinc-700',
        },
        [
          element(
            'p',
            { className: 'font-semibold text-zinc-800 dark:text-zinc-100' },
            [text('On this page')],
          ),
          contentsList(entries, 'mt-2 space-y-1'),
        ],
      ),
    )
  }
}
