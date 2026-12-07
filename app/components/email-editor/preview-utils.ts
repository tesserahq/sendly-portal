export type PreviewColorScheme = 'light' | 'dark'

const FULL_DOCUMENT_PATTERN = /<html[\s>]/i
const STYLE_TAG_PATTERN = /(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi
const MEDIA_PATTERN = /^@media\b/i
const COLOR_SCHEME_PATTERN = /prefers-color-scheme\s*:\s*([a-z-]+)/i
const CSS_COMMENT_PATTERN = /\/\*[\s\S]*?\*\//g

export function buildPreviewDocument(html: string): string {
  if (FULL_DOCUMENT_PATTERN.test(html)) return html
  const responsiveColors = /<style\b[^>]*data-sendly=["']dark-colors["']/i.test(html)
  return (
    '<!doctype html><html><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    (responsiveColors
      ? '<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">'
      : '') +
    `</head><body>${html}</body></html>`
  )
}

function findBlockEnd(css: string, openIndex: number): number {
  let depth = 0
  for (let index = openIndex; index < css.length; index += 1) {
    if (css[index] === '{') depth += 1
    else if (css[index] === '}') {
      depth -= 1
      if (depth === 0) return index
    }
  }
  return -1
}

function rewriteColorSchemeMediaQueries(css: string, scheme: PreviewColorScheme): string {
  let output = ''
  let index = 0

  while (index < css.length) {
    const open = css.indexOf('{', index)
    if (open === -1) {
      output += css.slice(index)
      break
    }

    const prelude = css.slice(index, open)
    const close = findBlockEnd(css, open)
    if (close === -1) {
      output += css.slice(index)
      break
    }

    const inner = rewriteColorSchemeMediaQueries(css.slice(open + 1, close), scheme)
    const trimmed = prelude.replace(CSS_COMMENT_PATTERN, '').trim()
    const condition = trimmed.match(COLOR_SCHEME_PATTERN)

    if (!MEDIA_PATTERN.test(trimmed) || !condition) {
      output += `${prelude}{${inner}}`
    } else {
      const matches = condition[1].toLowerCase() === scheme
      if (matches) {
        const remaining = trimmed
          .replace(MEDIA_PATTERN, '')
          .split(/\s+and\s+/i)
          .filter((part) => !COLOR_SCHEME_PATTERN.test(part))
          .join(' and ')
          .trim()
        output += remaining ? `@media ${remaining}{${inner}}` : inner
      }
    }

    index = close + 1
  }

  return output
}

/** Forces a light or dark layout media query for preview only. */
export function applyPreviewColorScheme(html: string, scheme: PreviewColorScheme): string {
  if (!html) return html
  return html
    .replace(
      STYLE_TAG_PATTERN,
      (_tag, open: string, css: string, close: string) =>
        `${open}${rewriteColorSchemeMediaQueries(css, scheme)}${close}`
    )
    .replace(/<meta[^>]*name=["']color-scheme["'][^>]*>/gi, (tag) =>
      tag.replace(/content=["'][^"']*["']/i, `content="${scheme}"`)
    )
}
