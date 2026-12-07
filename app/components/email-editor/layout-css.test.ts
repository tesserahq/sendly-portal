import { describe, expect, it } from 'vitest'
import {
  EDITOR_CANVAS_SCOPE as SCOPE,
  extractLayoutStyles,
  getLayoutBody,
  scopeLayoutCss,
} from './layout-css'

const LAYOUT = `<!DOCTYPE html>
<html>
  <head>
    <style type="text/css">
      body { background-color: #F2F4F6; width: 100%; }
      .email-body { background-color: #FFFFFF; }
      h1, h2 { font-size: 24px; color: #333333; }
      .button { background-color: #22BC66; color: #FFFFFF; }
      @media only screen and (max-width: 600px) {
        .email-body { width: 100% !important; }
      }
      @font-face { font-family: 'Test'; src: url('test.woff'); }
    </style>
  </head>
  <body class="email-body"></body>
</html>`

/** Whitespace and trailing semicolons are not what these tests are about. */
const squash = (css: string) =>
  css
    .replace(/\s+/g, ' ')
    .replace(/\s*([{};:])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim()

describe('extractLayoutStyles', () => {
  it('returns every style block of the layout', () => {
    const css = extractLayoutStyles(LAYOUT)

    expect(css).toContain('background-color: #F2F4F6')
    expect(css).toContain('.button')
    expect(css).not.toContain('<style')
  })

  it('joins multiple blocks and ignores layouts without styles', () => {
    const css = extractLayoutStyles(
      '<style>.a{color:red}</style><body></body><style>.b{color:blue}</style>'
    )

    expect(css).toBe('.a{color:red}\n.b{color:blue}')
    expect(extractLayoutStyles('<body></body>')).toBe('')
    expect(extractLayoutStyles(undefined)).toBe('')
  })
})

describe('scopeLayoutCss', () => {
  it('scopes element rules to the canvas and keeps the layout values', () => {
    const css = scopeLayoutCss('h1, h2 { font-size: 24px; color: #333333; }')

    expect(squash(css)).toBe(`${SCOPE} h1,${SCOPE} h2{font-size:24px;color:#333333}`)
    expect(css).not.toContain('!important')
  })

  it('applies body/html rules to the canvas root itself', () => {
    expect(squash(scopeLayoutCss('body { background-color: #F2F4F6; }'))).toBe(
      `${SCOPE}{background-color:#F2F4F6}`
    )
    expect(squash(scopeLayoutCss('html body { color: #333333; }'))).toBe(`${SCOPE}{color:#333333}`)
    expect(squash(scopeLayoutCss('body > table { width: 100%; }'))).toBe(
      `${SCOPE} > table{width:100%}`
    )
  })

  it('keeps class and id rules overridable by authored inline styles', () => {
    expect(squash(scopeLayoutCss('.button { color: #FFFFFF; padding: 12px; }'))).toBe(
      `${SCOPE} .button{color:#FFFFFF;padding:12px}`
    )
    expect(squash(scopeLayoutCss('#outlook a { padding: 0; }'))).toBe(
      `${SCOPE} #outlook a{padding:0}`
    )
  })

  it('preserves an explicit !important already present in layout css', () => {
    expect(squash(scopeLayoutCss('.button { color: #FFFFFF !important; }'))).toBe(
      `${SCOPE} .button{color:#FFFFFF !important}`
    )
  })

  it('keeps media conditions and scopes the rules inside them', () => {
    const css = scopeLayoutCss(
      '@media only screen and (max-width: 600px) { .email-body { width: 100% !important; } }'
    )

    expect(squash(css)).toBe(
      `@media only screen and (max-width:600px){${SCOPE} .email-body{width:100% !important}}`
    )
  })

  it('leaves @font-face and @keyframes untouched', () => {
    expect(
      squash(scopeLayoutCss("@font-face { font-family: 'Test'; src: url('test.woff'); }"))
    ).toBe("@font-face{font-family:'Test';src:url('test.woff')}")
    expect(
      squash(scopeLayoutCss('@keyframes spin { from { opacity: 0 } to { opacity: 1 } }'))
    ).toBe('@keyframes spin{from{opacity:0}to{opacity:1}}')
  })

  it('keeps at-statements as they are', () => {
    expect(squash(scopeLayoutCss("@import url('reset.css');\n.a{color:red}"))).toBe(
      `@import url('reset.css');${SCOPE} .a{color:red}`
    )
  })

  it('scopes a full layout stylesheet', () => {
    const css = squash(scopeLayoutCss(extractLayoutStyles(LAYOUT)))

    expect(css).toContain(`${SCOPE}{background-color:#F2F4F6;width:100%}`)
    expect(css).toContain(`${SCOPE} .button{background-color:#22BC66`)
    expect(css).toContain('@media only screen and (max-width:600px)')
    expect(css).toContain("@font-face{font-family:'Test'")
  })

  it('returns an empty string for an empty stylesheet', () => {
    expect(scopeLayoutCss('   ')).toBe('')
  })

  it('renders a forced dark scheme: dark blocks unwrapped, light blocks dropped', () => {
    const css = scopeLayoutCss(
      '@media (prefers-color-scheme: dark) { .button { background-color: #111111; } }' +
        '@media (prefers-color-scheme: light) { .button { background-color: #EEEEEE; } }',
      { scheme: 'dark' }
    )

    expect(squash(css)).toBe(`${SCOPE} .button{background-color:#111111}`)
  })

  it('drops dark blocks and keeps light ones in a forced light scheme', () => {
    const css = scopeLayoutCss(
      '@media (prefers-color-scheme: dark) { h1 { color: #FFFFFF; } }' +
        '@media (prefers-color-scheme: light) { h1 { color: #333333; } }',
      { scheme: 'light' }
    )

    expect(squash(css)).toBe(`${SCOPE} h1{color:#333333}`)
  })

  it('keeps the other media conditions when unwrapping a forced scheme', () => {
    const css = scopeLayoutCss(
      '@media only screen and (max-width: 600px) and (prefers-color-scheme: dark) {' +
        ' h1 { color: #FFFFFF; } }',
      { scheme: 'dark' }
    )

    expect(squash(css)).toBe(`@media only screen and (max-width:600px){${SCOPE} h1{color:#FFFFFF}}`)
  })

  it('leaves prefers-color-scheme queries alone without a forced scheme', () => {
    const css = scopeLayoutCss('@media (prefers-color-scheme: dark) { h1 { color: #FFFFFF; } }')

    expect(squash(css)).toBe(`@media (prefers-color-scheme:dark){${SCOPE} h1{color:#FFFFFF}}`)
  })

  it('applies the layout body classes to the canvas root', () => {
    const bodyClasses = ['email-body']

    expect(
      squash(scopeLayoutCss('.email-body { background-color: #F2F4F6; }', { bodyClasses }))
    ).toBe(`${SCOPE}{background-color:#F2F4F6}`)
    expect(
      squash(scopeLayoutCss('body.email-body { width: 100%; }', { bodyClasses, bodyId: 'page' }))
    ).toBe(`${SCOPE}{width:100%}`)
    // Only the body element itself is remapped, not its descendants.
    expect(squash(scopeLayoutCss('.email-body .button { color: #FFFFFF; }', { bodyClasses }))).toBe(
      `${SCOPE} .email-body .button{color:#FFFFFF}`
    )
  })

  it('applies dark body-class rules to the canvas root in dark', () => {
    const css = scopeLayoutCss(
      '@media (prefers-color-scheme: dark) { .email-body { background-color: #111111; } }',
      { scheme: 'dark', bodyClasses: ['email-body'] }
    )

    expect(squash(css)).toBe(`${SCOPE}{background-color:#111111}`)
  })
})

describe('getLayoutBody', () => {
  it('reads the class, id and inline style of the body element', () => {
    expect(
      getLayoutBody(
        '<html><body class="email-body dark" id="page" style="background-color: #ffffff;">' +
          '<p>x</p></body></html>'
      )
    ).toEqual({
      classes: ['email-body', 'dark'],
      id: 'page',
      style: 'background-color: #ffffff;',
    })
  })

  it('returns empty values for layouts without a body', () => {
    expect(getLayoutBody('<p>${content}</p>')).toEqual({ classes: [], style: '' })
    expect(getLayoutBody(undefined)).toEqual({ classes: [], style: '' })
  })
})
