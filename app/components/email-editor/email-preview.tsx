import { useMemo, useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { TabButton } from '@/components/email-activity/detail/email-viewer/tab-button'
import {
  applyPreviewColorScheme,
  buildPreviewDocument,
  type PreviewColorScheme,
} from './preview-utils'

export interface EmailPreviewProps {
  /** Exported template HTML, already merged with the selected layout. */
  html: string
  height?: string
  title?: string
  className?: string
}

export function EmailPreview({
  html,
  height = '550px',
  title = 'Email preview',
  className,
}: EmailPreviewProps) {
  const [scheme, setScheme] = useState<PreviewColorScheme>('light')
  const srcDoc = useMemo(
    () => buildPreviewDocument(applyPreviewColorScheme(html, scheme)),
    [html, scheme]
  )

  return (
    <div className={`flex flex-col ${className ?? ''}`}>
      <div className="flex items-center justify-between border-b px-2">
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
        <span className="text-muted-foreground text-[11px]">Composed email</span>
      </div>
      <iframe
        title={title}
        srcDoc={srcDoc}
        sandbox=""
        className="w-full border-0 bg-white"
        style={{ height, colorScheme: scheme }}
      />
    </div>
  )
}
