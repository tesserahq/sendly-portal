const CONTENT_SLOT = /\$\{\s*content\s*\}/g
const SLOT_START = '<!-- sendly-template-content:start -->'
const SLOT_END = '<!-- sendly-template-content:end -->'
const EDITABLE_SLOT =
  /<!-- sendly-template-content:start -->([\s\S]*?)<!-- sendly-template-content:end -->/g
const LAYOUT_REGION_START = '<!-- #region Layout (read-only) -->'
const LAYOUT_REGION_END = '<!-- #endregion -->'
const normalizeLineEndings = (html: string) => html.replace(/\r\n?/g, '\n')

function contentSlotCount(layoutHtml: string): number {
  return [...layoutHtml.matchAll(new RegExp(CONTENT_SLOT.source, 'g'))].length
}

function composeWithRegions(layoutHtml: string, renderSlot: (index: number) => string): string {
  let output = ''
  let cursor = 0
  let slotIndex = 0

  for (const match of layoutHtml.matchAll(new RegExp(CONTENT_SLOT.source, 'g'))) {
    const index = match.index ?? 0
    const layoutSection = layoutHtml.slice(cursor, index)
    if (layoutSection) {
      output += `${LAYOUT_REGION_START}\n${layoutSection}${layoutSection.endsWith('\n') ? '' : '\n'}${LAYOUT_REGION_END}\n`
    }
    output += renderSlot(slotIndex++)
    cursor = index + match[0].length
  }

  const layoutSection = layoutHtml.slice(cursor)
  if (layoutSection) {
    output += `${LAYOUT_REGION_START}\n${layoutSection}${layoutSection.endsWith('\n') ? '' : '\n'}${LAYOUT_REGION_END}\n`
  }
  return output
}

export function composeLayoutHtmlForEditing(layoutHtml: string | undefined, templateHtml: string) {
  const normalizedTemplate = normalizeLineEndings(templateHtml)
  if (!layoutHtml || contentSlotCount(layoutHtml) === 0) return normalizedTemplate
  return composeWithRegions(
    normalizeLineEndings(layoutHtml),
    () => `${SLOT_START}${normalizedTemplate}${SLOT_END}`
  )
}

export interface EditableHtmlRange {
  start: number
  end: number
}

export function getTemplateHtmlEditableRanges(value: string): EditableHtmlRange[] {
  return [...value.matchAll(new RegExp(EDITABLE_SLOT.source, 'g'))].map((match) => {
    const start = (match.index ?? 0) + SLOT_START.length
    return { start, end: start + (match[1]?.length ?? 0) }
  })
}

export function getLayoutHtmlReadOnlyRanges(
  value: string,
  layoutHtml: string | undefined
): EditableHtmlRange[] {
  if (!layoutHtml || contentSlotCount(layoutHtml) === 0) return []

  const editableRanges = getTemplateHtmlEditableRanges(value)
  const readOnlyRanges: EditableHtmlRange[] = []
  let cursor = 0
  for (const range of editableRanges) {
    if (range.start > cursor) readOnlyRanges.push({ start: cursor, end: range.start })
    cursor = range.end
  }
  if (cursor < value.length) readOnlyRanges.push({ start: cursor, end: value.length })
  return readOnlyRanges
}

export function extractTemplateHtmlFromLayoutEditor(
  value: string,
  layoutHtml: string | undefined,
  previousTemplateHtml: string
): { valid: boolean; templateHtml: string } {
  if (!layoutHtml || contentSlotCount(layoutHtml) === 0) {
    return { valid: true, templateHtml: normalizeLineEndings(value) }
  }

  value = normalizeLineEndings(value)
  layoutHtml = normalizeLineEndings(layoutHtml)
  const slots = [...value.matchAll(new RegExp(EDITABLE_SLOT.source, 'g'))]
  if (slots.length !== contentSlotCount(layoutHtml)) {
    return { valid: false, templateHtml: '' }
  }

  let slotIndex = 0
  const actualLayout = value.replace(new RegExp(EDITABLE_SLOT.source, 'g'), () => {
    return `__SENDLY_TEMPLATE_SLOT_${slotIndex++}__`
  })
  const expectedLayout = composeWithRegions(
    layoutHtml,
    (index) => `__SENDLY_TEMPLATE_SLOT_${index}__`
  )

  const templateHtml =
    slots.find((slot) => slot[1] !== normalizeLineEndings(previousTemplateHtml))?.[1] ??
    slots[0]?.[1] ??
    ''
  if (actualLayout !== expectedLayout) {
    return { valid: false, templateHtml: '' }
  }

  return { valid: true, templateHtml }
}
