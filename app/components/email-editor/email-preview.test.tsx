import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { EmailPreview } from './email-preview'

const COMPOSED_EMAIL =
  '<!doctype html><html><head><style>body{background:#fff}' +
  '@media (prefers-color-scheme: dark){body{background:#111}}</style></head>' +
  '<body><a class="button" style="background-color:#22bc66;color:#fff">Go</a></body></html>'

function previewDocument() {
  return screen.getByTitle('Email preview').getAttribute('srcdoc') ?? ''
}

describe('EmailPreview', () => {
  it('shows the composed email and forces existing layout scheme styles', () => {
    render(<EmailPreview html={COMPOSED_EMAIL} />)

    expect(previewDocument()).toContain('style="background:#fff"')
    expect(previewDocument()).not.toContain('#111')

    fireEvent.click(screen.getByText('Dark'))

    expect(previewDocument()).toContain('body{background:#111}')
    expect(previewDocument()).not.toContain('prefers-color-scheme: dark')
    expect(previewDocument()).toContain('background-color:#22bc66;color:#fff')
  })
})
