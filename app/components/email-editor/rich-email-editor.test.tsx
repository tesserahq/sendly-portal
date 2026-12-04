import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { EDITOR_CANVAS_SCOPE as SCOPE } from './layout-css'
import { RichEmailEditor } from './rich-email-editor'

const LAYOUT =
  '<!DOCTYPE html><html><head><style>.email-body{background-color:#F2F4F6}' +
  '.button{background-color:#22BC66;color:#FFFFFF}' +
  '@media (prefers-color-scheme: dark){.email-body{background-color:#111111}}</style></head>' +
  '<body class="email-body" style="font-family: Arial, sans-serif;"><p>${content}</p></body></html>'

function layoutStyleTag() {
  return document.querySelector<HTMLStyleElement>('style[data-sendly="layout-preview"]')
}

describe('RichEmailEditor layout styles', () => {
  it('injects the layout stylesheet scoped to the canvas', async () => {
    render(<RichEmailEditor layoutHtml={LAYOUT} />)

    const style = await waitFor(() => {
      const tag = layoutStyleTag()
      if (!tag) throw new Error('layout styles not injected')
      return tag
    })

    expect(style.textContent).toContain(`${SCOPE} .button`)
    expect(style.textContent).toContain('#22BC66')
    // The layout's body element does not exist in the canvas: its class and
    // inline style are applied to the canvas root instead.
    expect(style.textContent).toContain(`${SCOPE}{background-color:#F2F4F6}`)
    expect(style.textContent).toContain(`${SCOPE}{font-family: Arial, sans-serif;}`)
  })

  it('injects no layout styles when no layout is selected', async () => {
    render(<RichEmailEditor />)

    await waitFor(() => {
      expect(layoutStyleTag()).toBeNull()
    })
  })

  it('switches the canvas between the light and dark design', async () => {
    render(<RichEmailEditor layoutHtml={LAYOUT} />)

    const style = await waitFor(() => {
      const tag = layoutStyleTag()
      if (!tag) throw new Error('layout styles not injected')
      return tag
    })
    // Light is the default: the layout's dark block is not applied.
    expect(style.textContent).not.toContain('#111111')
    expect(style.textContent).not.toContain('prefers-color-scheme')

    fireEvent.click(screen.getByRole('button', { name: /dark/i }))

    await waitFor(() => {
      expect(layoutStyleTag()?.textContent).toContain(`${SCOPE}{background-color:#111111}`)
    })

    fireEvent.click(screen.getByRole('button', { name: /light/i }))

    await waitFor(() => {
      expect(layoutStyleTag()?.textContent).not.toContain('#111111')
    })
  })
})
