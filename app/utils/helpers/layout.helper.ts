// Matches `${content}` and variants with inner whitespace, e.g. `${ content }`.
const CONTENT_PLACEHOLDER = /\$\{\s*content\s*\}/g

/**
 * Substitutes a template's HTML into its layout's `${content}` slot.
 * Falls back to the template HTML alone if the layout has no slot.
 */
export function mergeTemplateIntoLayout(layoutHtml: string, templateHtml: string): string {
  if (!CONTENT_PLACEHOLDER.test(layoutHtml)) return templateHtml
  const merged = layoutHtml.replace(CONTENT_PLACEHOLDER, () => templateHtml)
  if (!/<style\b[^>]*data-sendly=["']dark-colors["']/i.test(templateHtml)) return merged
  return merged.replace(/<\/head\s*>/i, (closeHead) => {
    const metadata = [
      !/<meta\b[^>]*name=["']color-scheme["']/i.test(merged) &&
        '<meta name="color-scheme" content="light dark">',
      !/<meta\b[^>]*name=["']supported-color-schemes["']/i.test(merged) &&
        '<meta name="supported-color-schemes" content="light dark">',
    ]
      .filter(Boolean)
      .join('')
    return `${metadata}${closeHead}`
  })
}
