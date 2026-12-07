export type DarkColorProperty = 'color' | 'background-color' | 'border-color'

const CLASS_PREFIX = 'sendly-dm-'
const COLOR_PROPERTIES: DarkColorProperty[] = ['color', 'background-color', 'border-color']

/** Converts browser-resolved RGB colors into values accepted by color inputs. */
export function cssColorToHex(value: string | null | undefined): string | undefined {
  if (!value) return undefined
  const color = value.trim()
  if (/^#[\da-f]{6}$/i.test(color)) return color.toLowerCase()
  if (/^#[\da-f]{3}$/i.test(color)) {
    return `#${color
      .slice(1)
      .split('')
      .map((part) => `${part}${part}`)
      .join('')}`.toLowerCase()
  }

  const match = color.match(/^rgba?\(([^)]+)\)$/i)
  if (!match) return undefined
  const channels = match[1].split(/[\s,/]+/).filter(Boolean)
  if (channels.length < 3 || (channels[3] !== undefined && Number.parseFloat(channels[3]) === 0)) {
    return undefined
  }
  const hex = channels.slice(0, 3).map((channel) => {
    const amount = channel.endsWith('%')
      ? Number.parseFloat(channel) * 2.55
      : Number.parseFloat(channel)
    if (!Number.isFinite(amount)) return undefined
    return Math.min(255, Math.max(0, Math.round(amount)))
      .toString(16)
      .padStart(2, '0')
  })
  return hex.some((channel) => channel === undefined) ? undefined : `#${hex.join('')}`
}

function encode(value: string) {
  return btoa(unescape(encodeURIComponent(value)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

function decode(value: string) {
  try {
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
    return decodeURIComponent(escape(atob(base64)))
  } catch {
    return ''
  }
}

function token(property: DarkColorProperty, value: string) {
  return `${CLASS_PREFIX}${property.replace(/-/g, '_')}-${encode(value)}`
}

function parseToken(value: string): [DarkColorProperty, string] | undefined {
  if (!value.startsWith(CLASS_PREFIX)) return
  const match = value
    .slice(CLASS_PREFIX.length)
    .match(/^(color|background_color|border_color)-(.+)$/)
  if (!match) return
  const property = match[1].replace(/_/g, '-') as DarkColorProperty
  const color = decode(match[2])
  if (!COLOR_PROPERTIES.includes(property) || !color) return
  return [property, color]
}

export function getDarkColorOverrides(className = ''): Partial<Record<DarkColorProperty, string>> {
  const result: Partial<Record<DarkColorProperty, string>> = {}
  for (const classToken of className.split(/\s+/)) {
    const parsed = parseToken(classToken)
    if (parsed) result[parsed[0]] = parsed[1]
  }
  return result
}

export function setDarkColorOverride(
  className: string,
  property: DarkColorProperty,
  value: string
) {
  const tokens = className
    .split(/\s+/)
    .filter(Boolean)
    .filter((item) => {
      const parsed = parseToken(item)
      return parsed?.[0] !== property
    })
  if (value) tokens.push(token(property, value))
  return [...new Set(tokens)].join(' ')
}

export function buildDarkColorStyles(html: string, forceDark = false) {
  if (typeof DOMParser === 'undefined' || !html) return ''
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const declarations = new Map<string, Partial<Record<DarkColorProperty, string>>>()
  doc.body.querySelectorAll<HTMLElement>('[class]').forEach((element) => {
    const overrides = getDarkColorOverrides(element.className)
    const classes = element.className.split(/\s+/).filter(Boolean)
    const selector = classes
      .map(
        (name) => `.${globalThis.CSS?.escape?.(name) ?? name.replace(/[^a-zA-Z0-9_-]/g, '\\$&')}`
      )
      .join('')
    if (!selector) return
    declarations.set(selector, { ...(declarations.get(selector) ?? {}), ...overrides })
  })
  const rules = [...declarations]
    .map(([selector, values]) => {
      const css = COLOR_PROPERTIES.filter((property) => values[property])
        .map((property) => `${property}:${values[property]} !important`)
        .join(';')
      return css ? `${selector}{${css}}` : ''
    })
    .filter(Boolean)
    .join('')
  if (!rules) return ''
  return forceDark ? rules : `@media (prefers-color-scheme: dark){${rules}}`
}

export function addDarkColorStyles(html: string) {
  const css = buildDarkColorStyles(html)
  if (!css || typeof DOMParser === 'undefined') return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll('style[data-sendly="dark-colors"]').forEach((style) => style.remove())
  doc.body.insertAdjacentHTML('afterbegin', `<style data-sendly="dark-colors">${css}</style>`)
  return doc.body.innerHTML
}
