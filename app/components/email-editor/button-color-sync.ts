import { Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'

const AUTO_BORDER_COLOR_ATTR = 'sendlyAutoBorderColor'

function getDeclaration(style: string, property: string): string | undefined {
  const escapedProperty = property.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = style.match(new RegExp(`(?:^|;)\\s*${escapedProperty}\\s*:\\s*([^;]+)`, 'i'))
  return match?.[1]?.trim()
}

function setBorderColor(style: string, color: string): string {
  const declarations = style
    .split(';')
    .map((declaration) => declaration.trim())
    .filter(Boolean)
    .filter((declaration) => !/^border-color\s*:/i.test(declaration))
  declarations.push(`border-color:${color}`)
  return `${declarations.join(';')};`
}

function hasExplicitBorder(style: string): boolean {
  return (
    /(?:^|;)\s*border(?:-(?:top|right|bottom|left))?\s*:/i.test(style) ||
    /(?:^|;)\s*border-(?:top|right|bottom|left)-color\s*:/i.test(style)
  )
}

export const ButtonColorSync = Extension.create({
  name: 'buttonColorSync',

  addGlobalAttributes() {
    return [
      {
        types: ['button'],
        attributes: {
          [AUTO_BORDER_COLOR_ATTR]: {
            default: null,
            parseHTML: (element: HTMLElement) =>
              element.getAttribute('data-sendly-auto-border-color'),
            renderHTML: (attributes: Record<string, unknown>) =>
              attributes[AUTO_BORDER_COLOR_ATTR]
                ? { 'data-sendly-auto-border-color': attributes[AUTO_BORDER_COLOR_ATTR] }
                : {},
          },
        },
      },
    ]
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        appendTransaction: (_transactions, _oldState, newState) => {
          const transaction = newState.tr
          let changed = false

          newState.doc.descendants((node, position) => {
            if (node.type.name !== 'button') return

            const style = typeof node.attrs.style === 'string' ? node.attrs.style : ''
            const backgroundColor = getDeclaration(style, 'background-color')
            if (!backgroundColor) return

            const autoBorderColor = node.attrs[AUTO_BORDER_COLOR_ATTR]
            const currentBorderColor = getDeclaration(style, 'border-color')
            if (autoBorderColor) {
              if (currentBorderColor?.toLowerCase() !== String(autoBorderColor).toLowerCase()) {
                transaction.setNodeAttribute(position, AUTO_BORDER_COLOR_ATTR, null)
                changed = true
              } else if (String(autoBorderColor).toLowerCase() !== backgroundColor.toLowerCase()) {
                transaction.setNodeAttribute(
                  position,
                  'style',
                  setBorderColor(style, backgroundColor)
                )
                transaction.setNodeAttribute(position, AUTO_BORDER_COLOR_ATTR, backgroundColor)
                changed = true
              }
              return
            }

            if (currentBorderColor) {
              if (currentBorderColor.toLowerCase() === backgroundColor.toLowerCase()) {
                transaction.setNodeAttribute(position, AUTO_BORDER_COLOR_ATTR, backgroundColor)
                changed = true
              }
              return
            }

            if (hasExplicitBorder(style)) return
            transaction.setNodeAttribute(position, 'style', setBorderColor(style, backgroundColor))
            transaction.setNodeAttribute(position, AUTO_BORDER_COLOR_ATTR, backgroundColor)
            changed = true
          })

          return changed ? transaction : null
        },
      }),
    ]
  },
})
