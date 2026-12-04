import { describe, expect, it } from 'vitest'
import {
  finalizeEditorHtml,
  normalizeLegacyButtonLinks,
  stripLegacyResponsiveColorArtifacts,
} from './email-html'

const COMPOSED = `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html dir="ltr" lang="en">
  <head>
    <meta content="text/html; charset=UTF-8" http-equiv="Content-Type" />
    <style>@media (prefers-color-scheme: dark){li::marker{color:#c4c4c4}}</style>
  </head>
  <body dir="ltr" lang="en" style="background-color:#ffffff">
    <table border="0" width="100%" role="presentation" align="center"><tbody><tr><td style="background-color:#ffffff">
      <table align="center" width="100%" role="presentation" style="max-width:600px;color:#000000;background-color:#ffffff;border-color:#000000">
        <tbody><tr><td>
          <h1 style="margin:0;font-size:2.25em">Hello</h1>
          <p style="margin:0;padding:0">Body copy</p>
          <a class="button" href="https://example.com" style="background-color:#010101;color:#ffffff;-webkit-text-fill-color:#ffffff">Go</a>
        </td></tr></tbody>
      </table>
    </td></tr></tbody></table>
  </body>
</html>`

describe('finalizeEditorHtml', () => {
  it('turns the composed document into the template fragment', () => {
    const output = finalizeEditorHtml(COMPOSED)

    expect(output).not.toContain('<!DOCTYPE')
    expect(output).not.toContain('<html')
    expect(output).not.toContain('prefers-color-scheme')
    expect(output).not.toContain('background-color:#ffffff')
    expect(output).toContain('<h1')
  })

  it('removes artifacts from the retired responsive-color experiment on load', () => {
    const html =
      '<!--sendly:responsive-colors:{"enabled":true}-->' +
      '<meta name="color-scheme" data-sendly="responsive-colors">' +
      '<style id="sendly-responsive-colors">.sx-heading-text{color:white}</style>' +
      '<h1 class="title sx-heading-text">Hello</h1>'
    const output = stripLegacyResponsiveColorArtifacts(html)

    expect(output).not.toContain('responsive-colors')
    expect(output).not.toContain('sx-heading-text')
    expect(output).toContain('<h1 class="title">Hello</h1>')
  })

  it('converts legacy layout button links into styled React Email button nodes', () => {
    const layout =
      '<style>.button{background-color:#3869D4;color:#FFF;text-decoration:none}' +
      '.button--green{background-color:#22BC66}</style>'
    const html = '<a href="https://example.com" class="button button--green">Start</a>'

    const output = normalizeLegacyButtonLinks(html, layout)

    expect(output).toContain('data-id="react-email-button"')
    expect(output).toContain('class="button button--green"')
    expect(output).toContain('background-color:#22BC66')
    expect(output).toContain('color:#FFF')
  })
})
