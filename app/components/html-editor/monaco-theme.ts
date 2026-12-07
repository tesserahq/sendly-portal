import { useTheme, type Theme } from '@/hooks/useTheme'
import type { Theme as MonacoTheme } from '@monaco-editor/react'

/**
 * Monaco ships both themes used here (`light` and `vs-dark`), so switching
 * between them needs no `monaco.editor.defineTheme` registration — the Editor
 * applies a new `theme` prop with `monaco.editor.setTheme`.
 */
export function getMonacoTheme(theme: Theme | 'system' | null | undefined): MonacoTheme {
  return theme === 'dark' ? 'vs-dark' : 'light'
}

/** Monaco theme that matches the portal's current light/dark theme. */
export function useMonacoTheme(): MonacoTheme {
  return getMonacoTheme(useTheme())
}
