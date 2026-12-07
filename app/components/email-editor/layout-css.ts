/**
 * The Design tab only ever holds the template *fragment* — the layout's
 * `<style>` block stays behind in the layout resource. Class/element based
 * email styling (`.button`, `.body-action`, `body`, `h1`, …) therefore does
 * nothing in the editor, so the canvas shows the editor's own theme instead of
 * the email that is actually sent.
 *
 * These helpers copy the selected layout's stylesheet into the editing canvas.
 * Visual only: the CSS never reaches `getHTML()` or the saved fragment.
 */

/**
 * Matches the ProseMirror root of the editing canvas.
 *
 * `.re-canvas` is repeated on purpose: the editor's own theme injects rules
 * such as `.tiptap.ProseMirror[data-editor-theme-scope] .node-h1` (four
 * class-level selectors). One extra class lets `h1 { … }` from the layout win
 * over the theme's `.node-h1` without `!important`, so a style the author set
 * inline on the content still wins, exactly as it does in an inbox.
 */
export const EDITOR_CANVAS_SCOPE = '.re-canvas.re-canvas.re-canvas .tiptap'

/** At-rules whose body is itself a list of rules that must be scoped. */
const NESTING_AT_RULES = new Set(['media', 'supports', 'container', 'layer'])

const STYLE_BLOCK = /<style\b[^>]*>([\s\S]*?)<\/style>/gi

const PREFERS_COLOR_SCHEME = /prefers-color-scheme\s*:\s*([a-z-]+)/i

export type CanvasColorScheme = 'light' | 'dark'

export interface ScopeLayoutCssOptions {
  scope?: string
  /**
   * Forces the layout's `prefers-color-scheme` queries to render in one scheme:
   * matching blocks are unwrapped, contradicting ones dropped. The canvas is a
   * plain DOM node and follows the OS preference, so unwrapping is the only way
   * to show the layout's dark design on demand.
   */
  scheme?: CanvasColorScheme
  /**
   * Classes and id of the layout's `<body>`. The canvas root stands in for that
   * element, so rules like `.email-body { background: … }` (including the ones
   * in a dark-mode block) have to target it instead of a descendant.
   */
  bodyClasses?: string[]
  bodyId?: string
  /** Layout container classes whose content slot is represented by the editor root. */
  contentContainerClasses?: string[]
}

/** Every `<style>` block of the layout document, joined. */
export function extractLayoutStyles(html: string | undefined | null): string {
  if (!html) return ''
  const blocks: string[] = []
  for (const match of html.matchAll(STYLE_BLOCK)) {
    const css = match[1]?.trim()
    if (css) blocks.push(css)
  }
  return blocks.join('\n')
}

export interface LayoutBody {
  classes: string[]
  id?: string
  /** The `<body>` inline style, verbatim (empty when it has none). */
  style: string
}

/**
 * Class, id and inline style of the layout's `<body>`. The canvas only holds
 * the template fragment, so these are the only parts of the layout's body
 * element that can be reproduced around it.
 */
export function getLayoutBody(html: string | undefined | null): LayoutBody {
  if (!html) return { classes: [], style: '' }

  const attributes = html.match(/<body\b([^>]*)>/i)?.[1] ?? ''
  const attribute = (name: string) =>
    attributes.match(new RegExp(`\\b${name}\\s*=\\s*(["'])([\\s\\S]*?)\\1`, 'i'))?.[2] ?? ''

  return {
    classes: attribute('class').split(/\s+/).filter(Boolean),
    id: attribute('id') || undefined,
    style: attribute('style').trim(),
  }
}

/** Finds the nearest classed table around the layout's `${content}` slot. */
export function getLayoutContentContainerClasses(html: string | undefined | null): string[] {
  if (!html) return []
  const slot = /\$\{\s*content\s*\}/gi.exec(html)
  if (!slot) return []

  const stack: Array<{ tag: string; classes: string[] }> = []
  const tagPattern = /<\/?([a-z][\w:-]*)\b([^>]*)>/gi
  let match: RegExpExecArray | null
  while ((match = tagPattern.exec(html)) && match.index < slot.index) {
    const tag = match[1].toLowerCase()
    const raw = match[0]
    if (raw.startsWith('</')) {
      const index = stack.map((item) => item.tag).lastIndexOf(tag)
      if (index >= 0) stack.length = index
      continue
    }
    const classes =
      match[2]
        .match(/\bclass\s*=\s*(["'])(.*?)\1/i)?.[2]
        .split(/\s+/)
        .filter(Boolean) ?? []
    if (tag === 'table' && classes.length > 0) return classes
    if (!/^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i.test(tag)) {
      stack.push({ tag, classes })
    }
  }

  return (
    [...stack]
      .reverse()
      .find((item) => item.classes.length > 0 && item.tag !== 'body' && item.tag !== 'html')
      ?.classes ?? []
  )
}

/**
 * Rewrites a layout stylesheet so it only applies inside `scope`.
 *
 * - `body` / `html` / `:root` become the canvas root itself.
 * - `@media` / `@supports` / `@container` are kept and their rules scoped;
 *   `@font-face` / `@keyframes` are passed through untouched.
 * - Layout rules keep normal CSS priority, so explicit inline styles authored
 *   on an element (for example a button's own color) win in Design just as
 *   they do in the composed email preview.
 */
export function scopeLayoutCss(
  css: string,
  options: string | ScopeLayoutCssOptions = EDITOR_CANVAS_SCOPE
): string {
  if (!css.trim()) return ''
  const scope = typeof options === 'string' ? options : (options.scope ?? EDITOR_CANVAS_SCOPE)
  const scheme = typeof options === 'string' ? undefined : options.scheme
  const bodyClasses = typeof options === 'string' ? [] : (options.bodyClasses ?? [])
  const bodyId = typeof options === 'string' ? undefined : options.bodyId
  const contentContainerClasses =
    typeof options === 'string' ? [] : (options.contentContainerClasses ?? [])
  return scopeRuleList(css, scope, { scheme, bodyClasses, bodyId, contentContainerClasses })
}

interface RuleTarget {
  scheme?: CanvasColorScheme
  bodyClasses: string[]
  bodyId?: string
  contentContainerClasses: string[]
}

function scopeRuleList(css: string, scope: string, target: RuleTarget): string {
  let output = ''
  let index = 0

  while (index < css.length) {
    const boundary = findRuleBoundary(css, index)
    if (!boundary) {
      output += css.slice(index)
      break
    }

    // `@import …;`, `@charset …;` — nothing to scope.
    if (boundary.kind === 'statement') {
      output += css.slice(index, boundary.end)
      index = boundary.end
      continue
    }

    const rawPrelude = css.slice(index, boundary.open)
    const leading = rawPrelude.match(/^\s*/)?.[0] ?? ''
    const close = findBlockEnd(css, boundary.open)
    if (close === -1) {
      output += css.slice(index)
      break
    }

    output +=
      leading + scopeRule(rawPrelude.trim(), css.slice(boundary.open + 1, close), scope, target)
    index = close + 1
  }

  return output
}

function scopeRule(prelude: string, body: string, scope: string, target: RuleTarget): string {
  if (prelude.startsWith('@')) {
    const name =
      prelude
        .slice(1)
        .split(/[\s({]/)[0]
        ?.toLowerCase() ?? ''
    if (NESTING_AT_RULES.has(name)) {
      const media =
        name === 'media' && target.scheme ? resolveSchemeMedia(prelude, target.scheme) : null
      if (media === false) return ''
      if (media !== null) {
        return media
          ? `@media ${media}{${scopeRuleList(body, scope, target)}}`
          : scopeRuleList(body, scope, target)
      }
      return `${prelude}{${scopeRuleList(body, scope, target)}}`
    }
    return `${prelude}{${body}}`
  }

  const selectors = splitTopLevel(prelude, ',')
    .map((selector) => selector.trim())
    .filter(Boolean)
  if (selectors.length === 0) return `${prelude}{${body}}`

  const scoped = selectors.map((selector) => scopeSelector(selector, scope, target)).join(',')
  return `${scoped}{${body.trim()}}`
}

/**
 * Returns the `@media` conditions left after removing the
 * `prefers-color-scheme` term, `''` when nothing is left (the block is
 * unwrapped), `false` when the block contradicts `scheme`, or `null` when the
 * query does not mention a color scheme at all.
 */
function resolveSchemeMedia(prelude: string, scheme: CanvasColorScheme): string | false | null {
  const conditions = prelude.replace(/^@media/i, '').trim()
  const declared = conditions.match(PREFERS_COLOR_SCHEME)
  if (!declared) return null

  const requested = declared[1]?.toLowerCase() === 'dark' ? 'dark' : 'light'
  if (requested !== scheme) return false

  return conditions
    .split(/\s+and\s+/i)
    .filter((condition) => !PREFERS_COLOR_SCHEME.test(condition))
    .join(' and ')
    .trim()
}

function scopeSelector(selector: string, scope: string, target: RuleTarget): string {
  const normalized = selector.replace(/\s+/g, ' ').trim()
  if (!normalized) return scope

  const withoutRoot = normalized.replace(/^(?:(?:html|body|:root)\b\s*)+/i, '').trim()
  if (!withoutRoot) return scope

  const containerClass = target.contentContainerClasses.find((className) =>
    new RegExp(`^(?:(?:table|div)\\s*)?\\.${escapeRegExp(className)}(?:\\b|$)`).test(withoutRoot)
  )
  if (containerClass) {
    const remainder = withoutRoot.replace(
      new RegExp(`^(?:(?:table|div)\\s*)?\\.${escapeRegExp(containerClass)}`),
      ''
    )
    return `${scope} > .node-container${remainder}`
  }

  // A lone `.email-body` / `#page` is the layout's own body element, which the
  // canvas root replaces (otherwise its background, and its dark-mode
  // counterpart, would target an element that does not exist in the canvas).
  if (
    (withoutRoot.startsWith('.') && target.bodyClasses.includes(withoutRoot.slice(1))) ||
    (target.bodyId && withoutRoot === `#${target.bodyId}`)
  ) {
    return scope
  }

  return `${scope} ${withoutRoot}`
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

interface BlockBoundary {
  kind: 'block'
  open: number
}

interface StatementBoundary {
  kind: 'statement'
  end: number
}

function findRuleBoundary(css: string, from: number): BlockBoundary | StatementBoundary | null {
  let depth = 0

  for (let index = from; index < css.length; index++) {
    const character = css[index]
    if (character === '"' || character === "'") {
      index = skipString(css, index)
      continue
    }
    if (character === '(') depth++
    else if (character === ')') depth = Math.max(0, depth - 1)
    else if (depth === 0 && character === '{') return { kind: 'block', open: index }
    else if (depth === 0 && character === ';') return { kind: 'statement', end: index + 1 }
  }

  return null
}

function findBlockEnd(css: string, open: number): number {
  let depth = 0

  for (let index = open; index < css.length; index++) {
    const character = css[index]
    if (character === '"' || character === "'") {
      index = skipString(css, index)
      continue
    }
    if (character === '{') depth++
    else if (character === '}') {
      depth--
      if (depth === 0) return index
    }
  }

  return -1
}

function splitTopLevel(text: string, separator: string): string[] {
  const parts: string[] = []
  let start = 0
  let depth = 0

  for (let index = 0; index < text.length; index++) {
    const character = text[index]
    if (character === '"' || character === "'") {
      index = skipString(text, index)
      continue
    }
    if (character === '(') depth++
    else if (character === ')') depth = Math.max(0, depth - 1)
    else if (character === separator && depth === 0) {
      parts.push(text.slice(start, index))
      start = index + 1
    }
  }

  parts.push(text.slice(start))
  return parts
}

/** Index of the closing quote of the string starting at `start`. */
function skipString(text: string, start: number): number {
  const quote = text[start]

  for (let index = start + 1; index < text.length; index++) {
    if (text[index] === '\\') {
      index++
      continue
    }
    if (text[index] === quote) return index
  }

  return text.length - 1
}
