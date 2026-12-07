import { forwardRef, useEffect, useImperativeHandle, useMemo, useState } from 'react'
import { EditorContent, EditorContext, useEditor, type Editor } from '@tiptap/react'
import { Placeholder } from '@tiptap/extension-placeholder'
import { StarterKit } from '@react-email/editor/extensions'
import { EmailTheming, useEditorImage, imageSlashCommand } from '@react-email/editor/plugins'
import { SlashCommand, BubbleMenu, Inspector, defaultSlashCommands } from '@react-email/editor/ui'
import { composeReactEmail } from '@react-email/editor/core'
import { NodeSelection } from '@tiptap/pm/state'
import { Moon, Sun } from 'lucide-react'
import '@react-email/editor/themes/default.css'
import '@react-email/editor/styles/bubble-menu.css'
import '@react-email/editor/styles/slash-command.css'
import '@react-email/editor/styles/inspector.css'
import './inspector-theme.css'
import './canvas-theme.css'
import {
  finalizeEditorHtml,
  normalizeLegacyButtonLinks,
  stripLegacyResponsiveColorArtifacts,
} from './email-html'
import { ButtonColorSync } from './button-color-sync'
import {
  addDarkColorStyles,
  buildDarkColorStyles,
  cssColorToHex,
  getDarkColorOverrides,
  setDarkColorOverride,
  type DarkColorProperty,
} from './dark-colors'
import { TabButton } from '@/components/email-activity/detail/email-viewer/tab-button'
import {
  EDITOR_CANVAS_SCOPE,
  extractLayoutStyles,
  getLayoutContentContainerClasses,
  getLayoutBody,
  scopeLayoutCss,
  type CanvasColorScheme,
} from './layout-css'

async function defaultUploadImageStub(file: File) {
  // Stub: no storage backend exists yet (see issue #50). We use a data: URL
  // instead of URL.createObjectURL because blob: URLs are origin-scoped —
  // they fail to load inside the sandboxed Preview iframe (opaque origin)
  // and don't survive a page reload. data: URLs are self-contained (the
  // bytes are embedded in the URL itself), so they work everywhere the HTML
  // goes, at the cost of bloating the stored HTML until real storage lands.
  return new Promise<{ url: string }>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve({ url: reader.result as string })
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export interface RichEmailEditorRef {
  getHTML: () => Promise<string>
  setContent: (html: string) => void
  editor: Editor | null
}

export interface RichEmailEditorProps {
  onUploadImage?: (file: File) => Promise<{ url: string }>
  onReady?: () => void
  /**
   * The selected layout's document. Only its `<style>` block is used, scoped to
   * the canvas, so class-based email styling (`.button`, `.body-action`, …)
   * looks like the real email while editing. Never exported.
   */
  layoutHtml?: string
  /** Template document used to apply its head styles in the Design canvas. */
  templateHtml?: string
  placeholder?: string
  height?: string
  className?: string
}

export const RichEmailEditor = forwardRef<RichEmailEditorRef, RichEmailEditorProps>(
  function RichEmailEditor(
    {
      onUploadImage = defaultUploadImageStub,
      onReady,
      layoutHtml,
      templateHtml,
      placeholder = "Press '/' for commands",
      height = '550px',
      className,
    },
    ref
  ) {
    const imageExtension = useEditorImage({ uploadImage: onUploadImage })
    // Light/dark preview of the real email inside the canvas. Visual only: it
    // selects which stylesheet is injected and never touches the document.
    const [scheme, setScheme] = useState<CanvasColorScheme>('light')
    const [darkCanvasCss, setDarkCanvasCss] = useState('')

    const layoutBody = useMemo(() => getLayoutBody(layoutHtml), [layoutHtml])
    const layoutContentContainerClasses = useMemo(
      () => getLayoutContentContainerClasses(layoutHtml),
      [layoutHtml]
    )

    const layoutCss = useMemo(
      () =>
        // The body's inline style comes first so the layout's stylesheet (and,
        // in dark, the dark overrides below) can still win over it.
        [
          layoutBody.style ? `${EDITOR_CANVAS_SCOPE}{${layoutBody.style}}` : '',
          scopeLayoutCss(extractLayoutStyles(layoutHtml), {
            scheme,
            bodyClasses: layoutBody.classes,
            bodyId: layoutBody.id,
            contentContainerClasses: layoutContentContainerClasses,
          }),
          scopeLayoutCss(extractLayoutStyles(templateHtml), { scheme }),
        ]
          .filter(Boolean)
          .join('\n'),
      [layoutHtml, layoutBody, layoutContentContainerClasses, scheme, templateHtml]
    )

    const editor = useEditor({
      extensions: [
        StarterKit,
        ButtonColorSync,
        Placeholder.configure({
          placeholder: ({
            node,
          }: {
            node: { type: { name: string }; attrs: { level?: number } }
          }) => (node.type.name === 'heading' ? `Heading ${node.attrs.level}` : placeholder),
          includeChildren: true,
        }),
        EmailTheming.configure({ theme: 'basic' }),
        imageExtension,
      ],
      content: '',
      immediatelyRender: false,
    })

    useEffect(() => {
      if (editor) onReady?.()
    }, [editor, onReady])

    useEffect(() => {
      if (!editor) return
      const updateDarkCanvasCss = () =>
        setDarkCanvasCss(buildDarkColorStyles(editor.getHTML(), true))
      updateDarkCanvasCss()
      editor.on('transaction', updateDarkCanvasCss)
      return () => {
        editor.off('transaction', updateDarkCanvasCss)
      }
    }, [editor])

    useImperativeHandle(
      ref,
      () => ({
        getHTML: async () => {
          if (!editor) return ''
          const { html } = await composeReactEmail({ editor })
          return addDarkColorStyles(finalizeEditorHtml(html))
        },
        setContent: (html: string) => {
          if (!editor) return
          editor.commands.setContent(
            normalizeLegacyButtonLinks(stripLegacyResponsiveColorArtifacts(html), layoutHtml)
          )
        },
        editor,
      }),
      [editor, layoutHtml]
    )

    return (
      <EditorContext.Provider value={{ editor }}>
        {layoutCss && (
          <style data-sendly="layout-preview" dangerouslySetInnerHTML={{ __html: layoutCss }} />
        )}
        <div className="flex" style={{ height }}>
          <div className={`flex min-w-0 flex-1 flex-col ${className ?? ''}`}>
            <div className="flex shrink-0 items-center justify-between border-b px-2">
              <div className="flex items-center">
                <TabButton active={scheme === 'light'} onClick={() => setScheme('light')}>
                  <Sun size={14} className="mr-1.5" />
                  Light
                </TabButton>
                <TabButton active={scheme === 'dark'} onClick={() => setScheme('dark')}>
                  <Moon size={14} className="mr-1.5" />
                  Dark
                </TabButton>
              </div>
              <span className="text-muted-foreground text-[11px]">Theme</span>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {scheme === 'dark' && darkCanvasCss && (
                <style
                  data-sendly="dark-color-canvas"
                  dangerouslySetInnerHTML={{ __html: darkCanvasCss }}
                />
              )}
              <EditorContent editor={editor} className="re-canvas p-4 bg-background rounded-md" />
            </div>
          </div>

          <div className="lg:w-96! shrink-0 overflow-y-auto border-l">
            {editor && (
              <Inspector.Root className="re-inspector p-3 text-sm">
                <Inspector.Breadcrumb />
                <Inspector.Document />
                <Inspector.Node />
                <Inspector.Text />
                <DarkColorInspector editor={editor} scheme={scheme} />
              </Inspector.Root>
            )}
          </div>
        </div>

        <SlashCommand items={[...defaultSlashCommands, imageSlashCommand]} />
        <BubbleMenu
          hideWhenActiveNodes={['button', 'horizontalRule']}
          hideWhenActiveMarks={['link']}
        />
        <BubbleMenu.LinkDefault />
        <BubbleMenu.ButtonDefault />
        <BubbleMenu.ImageDefault />
      </EditorContext.Provider>
    )
  }
)

function DarkColorInspector({ editor, scheme }: { editor: Editor; scheme: CanvasColorScheme }) {
  const [, refresh] = useState(0)
  useEffect(() => {
    const update = () => refresh((value) => value + 1)
    editor.on('selectionUpdate', update)
    editor.on('transaction', update)
    return () => {
      editor.off('selectionUpdate', update)
      editor.off('transaction', update)
    }
  }, [editor])

  const selection = editor.state.selection
  const isNodeSelection = selection instanceof NodeSelection
  const node = isNodeSelection ? selection.node : selection.$from.parent
  const position = isNodeSelection ? selection.from : selection.$from.before()
  const className = String(node.attrs.class ?? '')
  const darkValues = getDarkColorOverrides(className)
  const style = String(node.attrs.style ?? '')
  const getInlineColor = (property: DarkColorProperty) => {
    const match = style.match(new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`, 'i'))
    return cssColorToHex(match?.[1])
  }
  const getResolvedColor = (property: DarkColorProperty) => {
    const element = editor.view.nodeDOM(position)
    if (!(element instanceof HTMLElement)) return getInlineColor(property)

    let current: HTMLElement | null = element
    while (current) {
      const resolved = window.getComputedStyle(current).getPropertyValue(property)
      const color = cssColorToHex(resolved)
      if (color) return color
      if (property !== 'background-color') break
      current = current.parentElement
    }
    return getInlineColor(property)
  }

  const updateColor = (property: DarkColorProperty, value: string) => {
    const nextClass = setDarkColorOverride(className, property, value)
    editor.view.dispatch(
      editor.state.tr.setNodeMarkup(position, undefined, { ...node.attrs, class: nextClass })
    )
  }

  if (node.type.name === 'doc' || !node.isBlock) return null

  return (
    <section className="border-t pt-3 mt-3" aria-label="Dark mode colors">
      <div className="text-xs font-medium mb-2">
        {scheme === 'dark' ? 'Dark mode colors' : 'Dark mode overrides'}
      </div>
      <p className="text-muted-foreground text-xs mb-3">
        Values reflect the selected layout and element styles. Override them for dark mode.
      </p>
      {(
        [
          ['color', 'Text color'],
          ['background-color', 'Background'],
          ['border-color', 'Border color'],
        ] as const
      ).map(([property, label]) => (
        <label key={property} className="flex items-center justify-between gap-2 mb-2 text-xs">
          <span>{label}</span>
          <span className="flex items-center gap-2">
            {!darkValues[property] && <span className="text-muted-foreground">Inherited</span>}
            <input
              type="color"
              aria-label={label}
              value={darkValues[property] || getResolvedColor(property) || '#000000'}
              onChange={(event) => updateColor(property, event.target.value)}
            />
            {darkValues[property] && (
              <button
                type="button"
                className="text-muted-foreground underline"
                onClick={() => updateColor(property, '')}>
                Reset
              </button>
            )}
          </span>
        </label>
      ))}
    </section>
  )
}
