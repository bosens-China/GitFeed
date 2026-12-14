import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useRouter } from '@tanstack/react-router'
import { GitCompareArrows, Maximize2, Minimize2, Sparkles, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@renderer/components/ui/button'
import { Empty } from '@renderer/components/ui/empty'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { cn } from '@renderer/components/ui/utils'
import { AiAnalysisChat } from '@renderer/features/ai/AiAnalysisChat'
import { getAiPeriodMeta } from '@renderer/features/ai/chatHelpers'
import { CommitInspectionContent } from '@renderer/features/commits/CommitInspectionPanel'
import { shouldCloseInspectionOnEscape } from '@renderer/features/commits/unified-diff-view'
import {
  MAX_AI_WIDTH,
  MAX_DIFF_WIDTH,
  MIN_AI_WIDTH,
  MIN_DIFF_WIDTH,
  useRightPanel,
  type WorkspaceRightPaneState
} from './RightPanelContext'

const DEFAULT_VIEWPORT_WIDTH = 1440
const RESERVED_LEFT_AND_MAIN_WIDTH = 580
const MIN_DUAL_PANE_WIDTH = 280
const EXPANDED_DIFF_RATIO = 0.5
const EXPANDED_AI_RATIO = 0.48
const PANE_SURFACE_CLASS =
  'relative z-10 flex h-full shrink-0 flex-col border-l border-border bg-background shadow-[-4px_0_16px_-12px_rgba(15,23,42,0.18)] dark:shadow-[-4px_0_16px_-12px_rgba(0,0,0,0.45)]'

type ResizingPane = 'diff' | 'ai'

function getViewportWidth(): number {
  return typeof window === 'undefined' ? DEFAULT_VIEWPORT_WIDTH : window.innerWidth
}

function fallbackNavigateToSettings(): void {
  if (typeof window !== 'undefined') window.location.hash = '#/settings'
}

// eslint-disable-next-line react-refresh/only-export-components
export function computeEffectivePaneWidths(params: {
  viewportWidth: number
  diffOpen: boolean
  aiOpen: boolean
  diffWidth: number
  aiWidth: number
  diffExpanded: boolean
  aiExpanded: boolean
}): { diffWidth: number; aiWidth: number } {
  const { viewportWidth, diffOpen, aiOpen, diffWidth, aiWidth, diffExpanded, aiExpanded } = params
  const budget = Math.max(MIN_AI_WIDTH, viewportWidth - RESERVED_LEFT_AND_MAIN_WIDTH)

  const rawDiff = diffExpanded
    ? Math.min(
        MAX_DIFF_WIDTH,
        Math.max(MIN_DIFF_WIDTH, Math.floor(viewportWidth * EXPANDED_DIFF_RATIO))
      )
    : Math.min(MAX_DIFF_WIDTH, Math.max(MIN_DIFF_WIDTH, Math.round(diffWidth)))
  const rawAi = aiExpanded
    ? Math.min(MAX_AI_WIDTH, Math.max(MIN_AI_WIDTH, Math.floor(viewportWidth * EXPANDED_AI_RATIO)))
    : Math.min(MAX_AI_WIDTH, Math.max(MIN_AI_WIDTH, Math.round(aiWidth)))

  if (diffOpen && aiOpen) {
    const total = rawDiff + rawAi
    if (total <= budget) return { diffWidth: rawDiff, aiWidth: rawAi }
    const minEach = Math.min(MIN_DUAL_PANE_WIDTH, Math.floor(budget / 2))
    const scaledDiff = Math.max(minEach, Math.floor(rawDiff * (budget / total)))
    return { diffWidth: scaledDiff, aiWidth: Math.max(minEach, budget - scaledDiff) }
  }

  return { diffWidth: Math.min(rawDiff, budget), aiWidth: Math.min(rawAi, budget) }
}

function WorkspacePaneChrome({
  title,
  icon,
  resizeLabel,
  expandLabel,
  closeLabel,
  isExpanded,
  isResizing,
  onResizeStart,
  onToggleExpand,
  onClose
}: {
  title: string
  icon: ReactNode
  resizeLabel: string
  expandLabel: string
  closeLabel: string
  isExpanded: boolean
  isResizing: boolean
  onResizeStart: (event: React.PointerEvent<HTMLDivElement>) => void
  onToggleExpand: () => void
  onClose: () => void
}): React.JSX.Element {
  return (
    <>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={resizeLabel}
        title={resizeLabel}
        onPointerDown={onResizeStart}
        className={cn(
          'absolute top-0 bottom-0 left-0 z-20 w-1.5 -translate-x-1/2 cursor-col-resize transition-colors',
          isResizing ? 'bg-primary/40' : 'hover:bg-primary/30'
        )}
      />
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
        <div className="flex min-w-0 items-center gap-2">
          {icon}
          <span className="truncate text-sm font-semibold text-foreground">{title}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={expandLabel}
                onClick={onToggleExpand}
              >
                {isExpanded ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{expandLabel}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={closeLabel} onClick={onClose}>
                <X className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{closeLabel}</TooltipContent>
          </Tooltip>
        </div>
      </div>
    </>
  )
}

export function RightWorkspacePanel(): React.JSX.Element | null {
  const { t } = useTranslation()
  const router = useRouter({ warn: false })
  const {
    workspaceKey,
    panesByKey,
    mountedAiKeys,
    diffOpen,
    diffSelection,
    aiOpen,
    aiContext,
    diffWidth,
    aiWidth,
    diffExpanded,
    aiExpanded,
    openDiff,
    closeDiff,
    closeAi,
    setDiffWidth,
    setAiWidth,
    toggleDiffExpanded,
    toggleAiExpanded
  } = useRightPanel()

  const [viewportWidth, setViewportWidth] = useState<number>(getViewportWidth)
  const [resizingPane, setResizingPane] = useState<ResizingPane | null>(null)
  const dragStartRef = useRef<{ pane: ResizingPane; x: number; width: number } | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const handleResize = (): void => setViewportWidth(window.innerWidth)
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  const effectiveWidths = useMemo(
    () =>
      computeEffectivePaneWidths({
        viewportWidth,
        diffOpen,
        aiOpen,
        diffWidth,
        aiWidth,
        diffExpanded,
        aiExpanded
      }),
    [aiExpanded, aiOpen, aiWidth, diffExpanded, diffOpen, diffWidth, viewportWidth]
  )

  const handleOpenSettings = useCallback(() => {
    closeAi()
    if (router) void router.navigate({ to: '/settings' })
    else fallbackNavigateToSettings()
  }, [closeAi, router])

  // Escape closes the rightmost open panel (AI first, then Diff).
  useEffect(() => {
    if (!aiOpen && !diffOpen) return
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (!shouldCloseInspectionOnEscape(event, document)) return
      if (aiOpen) closeAi()
      else if (diffOpen) closeDiff()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [aiOpen, closeAi, closeDiff, diffOpen])

  useEffect(() => {
    if (!resizingPane) return
    const handlePointerMove = (event: PointerEvent): void => {
      const start = dragStartRef.current
      if (!start) return
      const nextWidth = start.width + (start.x - event.clientX)
      if (start.pane === 'diff') setDiffWidth(nextWidth)
      else setAiWidth(nextWidth)
    }
    const handlePointerUp = (): void => {
      setResizingPane(null)
      dragStartRef.current = null
      document.body.style.userSelect = ''
    }
    window.addEventListener('pointermove', handlePointerMove)
    window.addEventListener('pointerup', handlePointerUp)
    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerup', handlePointerUp)
      document.body.style.userSelect = ''
    }
  }, [resizingPane, setAiWidth, setDiffWidth])

  const startResize = useCallback(
    (pane: ResizingPane, event: React.PointerEvent<HTMLDivElement>) => {
      event.preventDefault()
      const currentWidth = pane === 'diff' ? effectiveWidths.diffWidth : effectiveWidths.aiWidth
      dragStartRef.current = { pane, x: event.clientX, width: currentWidth }
      document.body.style.userSelect = 'none'
      if (pane === 'diff' && diffExpanded) toggleDiffExpanded()
      if (pane === 'ai' && aiExpanded) toggleAiExpanded()
      setResizingPane(pane)
    },
    [
      aiExpanded,
      diffExpanded,
      effectiveWidths.aiWidth,
      effectiveWidths.diffWidth,
      toggleAiExpanded,
      toggleDiffExpanded
    ]
  )

  // Keep visited routes' AiAnalysisChat mounted so switching routes or inspecting Diff never wipes chat or streams.
  const mountedAiEntries = useMemo(() => {
    const orderedKeys = [...mountedAiKeys]
    if (aiOpen && !orderedKeys.includes(workspaceKey)) orderedKeys.push(workspaceKey)
    const entries: Array<{ key: string; pane: WorkspaceRightPaneState }> = []
    for (const key of orderedKeys) {
      const pane = panesByKey[key]
      if (pane?.aiContext) entries.push({ key, pane })
    }
    return entries
  }, [aiOpen, mountedAiKeys, panesByKey, workspaceKey])

  const shouldRenderAiAside = aiOpen || mountedAiEntries.length > 0
  if (!diffOpen && !shouldRenderAiAside) return null

  const diffTitle = t('workspace.rightPanel.diffTab', { defaultValue: '代码 Diff' })
  const periodMeta = getAiPeriodMeta(aiContext?.scope.periodKind, t)
  const restoreLabel = t('commits.inspection.restoreWidth', { defaultValue: '恢复宽度' })
  const expandLabel = t('commits.inspection.expand', { defaultValue: '加宽' })

  return (
    <>
      {diffOpen ? (
        <aside
          key="diff-pane"
          data-workspace-pane="diff"
          aria-label={diffTitle}
          style={{ width: effectiveWidths.diffWidth }}
          className={PANE_SURFACE_CLASS}
        >
          <WorkspacePaneChrome
            title={diffTitle}
            icon={<GitCompareArrows className="size-4 shrink-0 text-primary" />}
            resizeLabel={t('workspace.rightPanel.resizeDiff', {
              defaultValue: '拖拽调整代码 Diff 面板宽度'
            })}
            expandLabel={diffExpanded ? restoreLabel : expandLabel}
            closeLabel={t('workspace.rightPanel.closeDiff', { defaultValue: '关闭代码 Diff' })}
            isExpanded={diffExpanded}
            isResizing={resizingPane === 'diff'}
            onResizeStart={(event) => startResize('diff', event)}
            onToggleExpand={toggleDiffExpanded}
            onClose={closeDiff}
          />
          {diffSelection ? (
            <CommitInspectionContent
              selection={diffSelection}
              onSelectFile={(filePath) => openDiff(diffSelection.commit, filePath)}
            />
          ) : (
            <div className="flex flex-1 items-center justify-center p-6">
              <Empty
                icon={<GitCompareArrows className="size-5" />}
                description={t('commits.inspection.emptyDiffSelection', {
                  defaultValue: '点击任意提交或文件即可在此查看代码 Diff。'
                })}
              />
            </div>
          )}
        </aside>
      ) : null}

      {shouldRenderAiAside ? (
        <aside
          key="ai-pane"
          data-workspace-pane="ai"
          aria-label={periodMeta.panelTitle}
          aria-hidden={!aiOpen || undefined}
          hidden={!aiOpen}
          style={aiOpen ? { width: effectiveWidths.aiWidth } : undefined}
          className={aiOpen ? PANE_SURFACE_CLASS : 'hidden'}
        >
          <WorkspacePaneChrome
            title={periodMeta.panelTitle}
            icon={<Sparkles className="size-4 shrink-0 text-primary" />}
            resizeLabel={t('workspace.rightPanel.resizeAi', {
              defaultValue: '拖拽调整 AI 面板宽度'
            })}
            expandLabel={aiExpanded ? restoreLabel : expandLabel}
            closeLabel={t('workspace.rightPanel.closeAi', { defaultValue: '关闭 AI 面板' })}
            isExpanded={aiExpanded}
            isResizing={resizingPane === 'ai'}
            onResizeStart={(event) => startResize('ai', event)}
            onToggleExpand={toggleAiExpanded}
            onClose={closeAi}
          />
          {mountedAiEntries.map(({ key: routeKey, pane }) => (
            <div
              key={routeKey}
              data-panel-view="ai"
              data-workspace-key={routeKey}
              className={
                aiOpen && routeKey === workspaceKey
                  ? 'flex min-h-0 flex-1 flex-col overflow-hidden'
                  : 'hidden'
              }
            >
              <AiAnalysisChat
                scope={pane.aiContext!.scope}
                commits={pane.aiContext!.commits}
                repoNames={pane.aiContext!.repoNames}
                autoRunNonce={pane.aiAutoRunNonce}
                inRightPanel
                onOpenSettings={handleOpenSettings}
              />
            </div>
          ))}
          {aiOpen && !aiContext ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <Empty
                icon={<Sparkles className="size-5" />}
                description={t('workspace.rightPanel.emptyAi', {
                  defaultValue: '打开某个工程或全仓周报页面后，即可在这里进行 AI 整理分析。'
                })}
              />
            </div>
          ) : null}
        </aside>
      ) : null}
    </>
  )
}
