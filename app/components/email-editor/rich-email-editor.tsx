import { forwardRef, useEffect, useImperativeHandle, useMemo } from 'react'
import { EditorContent, EditorContext, useEditor, type Editor } from '@tiptap/react'
import { Placeholder } from '@tiptap/extension-placeholder'
import { StarterKit } from '@react-email/editor/extensions'
import { EmailTheming, useEditorImage, imageSlashCommand } from '@react-email/editor/plugins'
import { SlashCommand, BubbleMenu, Inspector, defaultSlashCommands } from '@react-email/editor/ui'
import { composeReactEmail } from '@react-email/editor/core'
import '@react-email/editor/themes/default.css'
import '@react-email/editor/styles/bubble-menu.css'
import '@react-email/editor/styles/slash-command.css'
import '@react-email/editor/styles/inspector.css'
import './inspector-theme.css'
import './canvas-theme.css'
import { finalizeEditorHtml, normalizeLegacyButtonLinks } from './email-html'
import { ButtonColorSync } from './button-color-sync'
import {
  EDITOR_CANVAS_SCOPE,
  extractLayoutStyles,
  getLayoutContentContainerClasses,
  getLayoutBody,
  scopeLayoutCss,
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
    const layoutBody = useMemo(() => getLayoutBody(layoutHtml), [layoutHtml])
    const layoutContentContainerClasses = useMemo(
      () => getLayoutContentContainerClasses(layoutHtml),
      [layoutHtml]
    )

    const layoutCss = useMemo(
      () =>
        // The body's inline style comes first so the layout's stylesheet can
        // still apply its base styles in the canvas.
        [
          layoutBody.style ? `${EDITOR_CANVAS_SCOPE}{${layoutBody.style}}` : '',
          scopeLayoutCss(extractLayoutStyles(layoutHtml), {
            bodyClasses: layoutBody.classes,
            bodyId: layoutBody.id,
            contentContainerClasses: layoutContentContainerClasses,
          }),
          scopeLayoutCss(extractLayoutStyles(templateHtml)),
        ]
          .filter(Boolean)
          .join('\n'),
      [layoutHtml, layoutBody, layoutContentContainerClasses, templateHtml]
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

    useImperativeHandle(
      ref,
      () => ({
        getHTML: async () => {
          if (!editor) return ''
          const { html } = await composeReactEmail({ editor })
          return finalizeEditorHtml(html)
        },
        setContent: (html: string) => {
          if (!editor) return
          editor.commands.setContent(normalizeLegacyButtonLinks(html, layoutHtml))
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
            <div className="min-h-0 flex-1 overflow-y-auto">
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
