import type { DiffHunk, DiffSideLine } from '@shared/unified-diff'

export type DiffViewMode = 'unified' | 'split'

export interface UnifiedDiffLine {
  kind: 'context' | 'addition' | 'deletion'
  oldLineNumber: number | null
  newLineNumber: number | null
  content: string
}

export function flattenHunkToUnifiedLines(hunk: DiffHunk): UnifiedDiffLine[] {
  const result: UnifiedDiffLine[] = []
  let pendingDeletions: DiffSideLine[] = []
  let pendingAdditions: DiffSideLine[] = []

  const flushPending = (): void => {
    for (const del of pendingDeletions) {
      result.push({
        kind: 'deletion',
        oldLineNumber: del.lineNumber,
        newLineNumber: null,
        content: del.content
      })
    }
    for (const add of pendingAdditions) {
      result.push({
        kind: 'addition',
        oldLineNumber: null,
        newLineNumber: add.lineNumber,
        content: add.content
      })
    }
    pendingDeletions = []
    pendingAdditions = []
  }

  for (const row of hunk.rows) {
    if (row.oldLine?.kind === 'context' && row.newLine?.kind === 'context') {
      flushPending()
      result.push({
        kind: 'context',
        oldLineNumber: row.oldLine.lineNumber,
        newLineNumber: row.newLine.lineNumber,
        content: row.oldLine.content
      })
      continue
    }
    if (row.oldLine) pendingDeletions.push(row.oldLine)
    if (row.newLine) pendingAdditions.push(row.newLine)
  }

  flushPending()
  return result
}

export interface EscapeKeyEventLike {
  key: string
  defaultPrevented: boolean
}

export interface OverlayQueryElementLike {
  getAttribute?: (name: string) => string | null
  style?: { display?: string; visibility?: string }
}

export interface OverlayQueryDocumentLike {
  querySelectorAll: (selector: string) => Iterable<OverlayQueryElementLike>
}

export function shouldCloseInspectionOnEscape(
  event: EscapeKeyEventLike,
  doc?: OverlayQueryDocumentLike | null
): boolean {
  if (event.key !== 'Escape' || event.defaultPrevented) {
    return false
  }
  if (!doc) {
    return true
  }

  const overlays = doc.querySelectorAll(
    '[data-slot="dialog-content"], [role="dialog"], [role="alertdialog"], [aria-modal="true"]'
  )
  for (const overlay of overlays) {
    if (overlay.getAttribute?.('aria-hidden') === 'true') continue
    if (overlay.style?.display === 'none' || overlay.style?.visibility === 'hidden') continue
    if (
      typeof window !== 'undefined' &&
      typeof window.getComputedStyle === 'function' &&
      typeof Element !== 'undefined' &&
      overlay instanceof Element
    ) {
      const computed = window.getComputedStyle(overlay)
      if (computed.display === 'none' || computed.visibility === 'hidden') continue
    }
    return false
  }

  return true
}
