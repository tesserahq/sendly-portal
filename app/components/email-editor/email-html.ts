// Works around a bug in @react-email/editor: the structural root "container"
// node (auto-inserted around all document content) exports with
// `align: style.align || "center"` — the fallback wins regardless of theme
// settings, so every export centers the whole document. This targets only
// that node's table (identified by its unique align+width+role combination
// from react-email's own Container component), leaving any table the user
// actually inserted untouched.
export function stripRootContainerCentering(html: string): string {
  return html.replace(
    /(<table(?=[^>]*\brole="presentation")(?=[^>]*\bwidth="100%")[^>]*?\balign=")center(")/,
    '$1left$2'
  )
}

// composeReactEmail/render() produces a full standalone HTML document
// (<html><head>...</head><body>...</body></html>), but this app substitutes
// Template.html into a Layout's ${content} slot — it needs to be a content
// fragment, not a nested document. This drops the doctype/html/head/body
// wrapper tags (and the theme's <style> block along with them), keeping
// just the body's content.
export function stripHtmlDocumentWrapper(html: string): string {
  if (typeof DOMParser === 'undefined') return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return doc.body?.innerHTML ?? html
}

const BACKGROUND_STRIP_SELECTOR = 'table, td'

// The editor theme bakes a `background-color` (or `background`) into these
// elements' inline styles by default (e.g. the root container table renders
// with `background-color:#ffffff`). Since Template.html gets substituted
// into a Layout's ${content} slot, a hardcoded background here paints over
// the layout's own background. Strip it so the layout controls it instead.
export function stripBackgroundColors(html: string): string {
  if (typeof DOMParser === 'undefined') return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll<HTMLElement>(BACKGROUND_STRIP_SELECTOR).forEach((el) => {
    el.style.removeProperty('background-color')
    el.style.removeProperty('background')
  })
  return doc.body?.innerHTML ?? html
}

/** Turns the composer's standalone document into the stored template fragment. */
export function finalizeEditorHtml(html: string): string {
  return stripBackgroundColors(stripRootContainerCentering(stripHtmlDocumentWrapper(html)))
}

/** Removes artifacts written by the removed responsive-color experiment. */
export function stripLegacyResponsiveColorArtifacts(html: string): string {
  return html
    .replace(/<!--\s*sendly:responsive-colors:[\s\S]*?-->/gi, '')
    .replace(/<style[^>]*id=["']sendly-responsive-colors["'][^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<meta[^>]*data-sendly=["']responsive-colors["'][^>]*>/gi, '')
    .replace(
      /(\sclass=)(["'])([\s\S]*?)\2/gi,
      (match, prefix: string, quote: string, value: string) => {
        if (
          !/\bsx-(?:heading|paragraph|button|container|table)-(?:text|background|border)\b/.test(
            value
          )
        ) {
          return match
        }
        const classes = value
          .replace(
            /\bsx-(?:heading|paragraph|button|container|table)-(?:text|background|border)\b/g,
            ''
          )
          .replace(/\s+/g, ' ')
          .trim()
        return classes ? `${prefix}${quote}${classes}${quote}` : ''
      }
    )
}

function getLayoutButtonColorStyles(layoutHtml: string | undefined, classNames: string[]): string {
  if (!layoutHtml) return ''
  const css = [...layoutHtml.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)]
    .map((match) => match[1] ?? '')
    .join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, '')
  const styles = new Map<string, string>()
  const rulePattern = /([^{}]+)\{([^{}]*)\}/g

  for (const match of css.matchAll(rulePattern)) {
    const selectors = (match[1] ?? '').split(',').map((selector) => selector.trim())
    for (const className of classNames) {
      if (!selectors.includes(`.${className}`)) continue
      for (const declaration of (match[2] ?? '').split(';')) {
        const separator = declaration.indexOf(':')
        if (separator < 0) continue
        const property = declaration.slice(0, separator).trim().toLowerCase()
        const value = declaration.slice(separator + 1).trim()
        if (value && ['background-color', 'color', 'text-decoration'].includes(property)) {
          styles.set(property, value)
        }
      }
    }
  }

  return [...styles].map(([property, value]) => `${property}:${value}`).join(';')
}

/** Converts legacy layout-styled anchors into the editor's native button node. */
export function normalizeLegacyButtonLinks(html: string, layoutHtml?: string): string {
  if (typeof DOMParser === 'undefined' || !html) return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc
    .querySelectorAll<HTMLAnchorElement>('a.button[href]:not([data-id="react-email-button"])')
    .forEach((anchor) => {
      const layoutStyles = getLayoutButtonColorStyles(layoutHtml, [...anchor.classList])
      const existingStyle = anchor.getAttribute('style')?.trim() ?? ''
      const inlineStyle = [layoutStyles, existingStyle].filter(Boolean).join(';')
      if (inlineStyle) anchor.setAttribute('style', inlineStyle)
      anchor.setAttribute('data-id', 'react-email-button')
    })
  return doc.body?.innerHTML ?? html
}
