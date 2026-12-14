import { useMemo, type ReactNode } from 'react'
import type { CommitItem } from '@shared/models'
import {
  RightPanelProvider,
  useHasRightPanelProvider,
  useRightPanel,
  type CommitInspectionSelection
} from '@renderer/features/workspace/RightPanelContext'

export type { CommitInspectionSelection }

export interface CommitInspectionContextValue {
  selection: CommitInspectionSelection | null
  openCommit: (commit: CommitItem, filePath?: string) => void
  closeCommit: () => void
}

export function CommitInspectionProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const hasRightPanel = useHasRightPanelProvider()
  if (hasRightPanel) {
    return <>{children}</>
  }
  return <RightPanelProvider>{children}</RightPanelProvider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCommitInspection(): CommitInspectionContextValue {
  const { diffOpen, diffSelection, openDiff, closeDiff } = useRightPanel()

  return useMemo<CommitInspectionContextValue>(
    () => ({
      selection: diffOpen ? diffSelection : null,
      openCommit: openDiff,
      closeCommit: closeDiff
    }),
    [closeDiff, diffOpen, diffSelection, openDiff]
  )
}
