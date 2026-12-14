import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  AlertCircle,
  AlertTriangle,
  ChevronRight,
  GitCommitHorizontal,
  Maximize2,
  Minimize2,
  X
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { parseUnifiedDiff, prioritizeDiffFile, type ParsedDiffFile } from '@shared/unified-diff'
import { Alert, AlertDescription, AlertTitle } from '@renderer/components/ui/alert'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from '@renderer/components/ui/collapsible'
import { Empty } from '@renderer/components/ui/empty'
import { Segmented } from '@renderer/components/ui/segmented'
import { Spinner } from '@renderer/components/ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@renderer/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { cn } from '@renderer/components/ui/utils'
import { useCommitInspection, type CommitInspectionSelection } from './CommitInspectionContext'
import { CommitDiffViewer } from './CommitDiffViewer'
import { shouldCloseInspectionOnEscape, type DiffViewMode } from './unified-diff-view'
import { CommitDetailsTab } from './CommitDetailsTab'

const DEFAULT_PANEL_WIDTH = 520
const MIN_PANEL_WIDTH = 360

function clampWidth(width: number): number {
  const maxWidth =
    typeof window === 'undefined'
      ? 960
      : Math.max(MIN_PANEL_WIDTH, Math.floor(window.innerWidth * 0.65))
  return Math.min(maxWidth, Math.max(MIN_PANEL_WIDTH, Math.round(width)))
}

function DiffFileSection({
  file,
  mode,
  defaultOpen
}: {
  file: ParsedDiffFile
  mode: DiffViewMode
  defaultOpen: boolean
}): React.JSX.Element {
  const { t } = useTranslation()
  const [open, setOpen] = useState(defaultOpen)
  const label =
    file.newPath ?? file.oldPath ?? t('commitDetails.unknownFile', { defaultValue: '未知文件' })

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="overflow-hidden rounded-lg border border-border bg-card"
    >
      <CollapsibleTrigger asChild>
        <button
          type="button"
          data-diff-file={label}
          data-default-open={String(defaultOpen)}
          className="flex w-full cursor-pointer items-center gap-2 bg-muted/40 px-3 py-2 text-left text-xs font-medium text-foreground transition-colors hover:bg-muted/80"
        >
          <ChevronRight
            className={cn(
              'size-3.5 shrink-0 text-muted-foreground transition-transform duration-150',
              open && 'rotate-90'
            )}
          />
          <span className="min-w-0 flex-1 break-all font-mono text-xs">{label}</span>
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent className="border-t border-border p-2.5">
        <CommitDiffViewer file={file} mode={mode} />
      </CollapsibleContent>
    </Collapsible>
  )
}

export function CommitInspectionContent({
  selection,
  onSelectFile
}: {
  selection: CommitInspectionSelection
  onSelectFile: (filePath: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const [diffMode, setDiffMode] = useState<DiffViewMode>('unified')
  const { commit, filePath: focusedFilePath } = selection
  const selectionKey = `${commit.repoId ?? ''}\u0000${commit.hash}\u0000${focusedFilePath ?? ''}`
  const [tabState, setTabState] = useState<{ key: string; tab: 'diff' | 'details' }>({
    key: '',
    tab: 'diff'
  })
  const activeTab: 'diff' | 'details' = tabState.key === selectionKey ? tabState.tab : 'diff'

  const setActiveTab = useCallback(
    (tab: 'diff' | 'details') => setTabState({ key: selectionKey, tab }),
    [selectionKey]
  )

  const diffQuery = useQuery({
    queryKey: ['commit-diff', commit.repoId, commit.hash],
    queryFn: () => window.api.getCommitDiff(commit.repoId!, commit.hash),
    enabled: Boolean(commit.repoId && commit.hash),
    staleTime: Infinity,
    retry: false
  })

  const parsedFiles = useMemo(
    () => (diffQuery.data ? parseUnifiedDiff(diffQuery.data.patch) : []),
    [diffQuery.data]
  )
  const focusedDiff = useMemo(
    () => prioritizeDiffFile(parsedFiles, focusedFilePath),
    [focusedFilePath, parsedFiles]
  )
  const subjectLine = commit.message.split(/\r?\n/u)[0] ?? commit.message

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="shrink-0 border-b border-border bg-surface/50 px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <GitCommitHorizontal className="size-4 shrink-0 text-primary" />
            <Badge variant="secondary" className="shrink-0 font-mono text-[11px]">
              {commit.shortHash}
            </Badge>
            {commit.repoName ? (
              <Badge variant="info" className="max-w-32 truncate text-[11px]">
                {commit.repoName}
              </Badge>
            ) : null}
          </div>

          {activeTab === 'diff' ? (
            <Segmented<DiffViewMode>
              size="sm"
              value={diffMode}
              onChange={setDiffMode}
              options={[
                {
                  value: 'unified',
                  label: t('commits.inspection.unified', { defaultValue: '单栏' })
                },
                {
                  value: 'split',
                  label: t('commits.inspection.split', { defaultValue: '双栏' })
                }
              ]}
            />
          ) : null}
        </div>
        <div className="mt-1 truncate text-xs text-muted-foreground" title={subjectLine}>
          {subjectLine}
        </div>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as 'diff' | 'details')}
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <div className="shrink-0 border-b border-border px-3.5 py-2">
          <TabsList>
            <TabsTrigger value="diff">
              {t('commitDetails.diffTab', { defaultValue: '代码差异' })}
            </TabsTrigger>
            <TabsTrigger value="details">
              {t('commitDetails.infoTab', { defaultValue: '提交信息' })}
            </TabsTrigger>
          </TabsList>
        </div>

        <div className="min-h-0 flex-1 overflow-auto px-3.5 py-3">
          <TabsContent value="diff" className="mt-0">
            {!commit.repoId ? (
              <Alert variant="warning">
                <AlertTriangle />
                <AlertTitle>
                  {t('commitDetails.diffUnavailable', {
                    defaultValue: '缺少项目信息，无法读取本地 Diff'
                  })}
                </AlertTitle>
              </Alert>
            ) : diffQuery.isLoading ? (
              <div className="flex min-h-48 items-center justify-center">
                <Spinner
                  label={t('commitDetails.loadingDiff', { defaultValue: '正在读取本地 Diff……' })}
                />
              </div>
            ) : diffQuery.error ? (
              <Alert variant="destructive">
                <AlertCircle />
                <div className="flex min-w-0 flex-1 items-start justify-between gap-2">
                  <div>
                    <AlertTitle>
                      {t('commitDetails.diffLoadFailed', { defaultValue: 'Diff 加载失败' })}
                    </AlertTitle>
                    <AlertDescription>{(diffQuery.error as Error).message}</AlertDescription>
                  </div>
                  <Button variant="outline" size="xs" onClick={() => void diffQuery.refetch()}>
                    {t('common.retry', { defaultValue: '重试' })}
                  </Button>
                </div>
              </Alert>
            ) : parsedFiles.length === 0 ? (
              <Empty
                description={t('commitDetails.emptyDiff', { defaultValue: '该提交没有文本差异' })}
              />
            ) : (
              <div key={selectionKey} className="flex flex-col gap-2.5">
                {focusedDiff.files.map((file, index) => (
                  <DiffFileSection
                    key={`${file.newPath ?? file.oldPath ?? index}\u0000${index}`}
                    file={file}
                    mode={diffMode}
                    defaultOpen={focusedDiff.focused ? index === 0 : true}
                  />
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="details" className="mt-0">
            <CommitDetailsTab
              commit={commit}
              onSelectFile={(filePath) => {
                onSelectFile(filePath)
                setActiveTab('diff')
              }}
            />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  )
}

export function CommitInspectionPanel(): React.JSX.Element | null {
  const { t } = useTranslation()
  const { selection, openCommit, closeCommit } = useCommitInspection()
  const [panelWidth, setPanelWidth] = useState<number>(DEFAULT_PANEL_WIDTH)
  const [isExpanded, setIsExpanded] = useState(false)
  const [isResizing, setIsResizing] = useState(false)
  const dragStartRef = useRef<{ x: number; width: number } | null>(null)
  const commit = selection?.commit ?? null

  useEffect(() => {
    if (!commit) return
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (shouldCloseInspectionOnEscape(event, document)) closeCommit()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [closeCommit, commit])

  useEffect(() => {
    if (!isResizing) return
    const handleMove = (event: PointerEvent): void => {
      const start = dragStartRef.current
      if (!start) return
      setPanelWidth(clampWidth(start.width + (start.x - event.clientX)))
      setIsExpanded(false)
    }
    const handleUp = (): void => {
      setIsResizing(false)
      dragStartRef.current = null
      document.body.style.userSelect = ''
    }
    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    return () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
      document.body.style.userSelect = ''
    }
  }, [isResizing])

  if (!selection) return null

  const effectiveWidth = isExpanded
    ? clampWidth(typeof window === 'undefined' ? 760 : Math.max(760, window.innerWidth * 0.6))
    : clampWidth(panelWidth)
  const expandLabel = isExpanded
    ? t('commits.inspection.restoreWidth', { defaultValue: '恢复宽度' })
    : t('commits.inspection.expand', { defaultValue: '加宽' })
  const closeLabel = t('commits.inspection.close', { defaultValue: '关闭面板' })

  return (
    <aside
      aria-label={t('commits.inspection.title', { defaultValue: '提交详情' })}
      style={{ width: effectiveWidth }}
      className="relative z-10 flex h-full shrink-0 flex-col border-l border-border bg-card shadow-[-2px_0_12px_rgba(0,0,0,0.05)] dark:shadow-[-2px_0_12px_rgba(0,0,0,0.3)]"
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t('commits.inspection.resizeHint', { defaultValue: '拖拽调整右侧面板宽度' })}
        title={t('commits.inspection.resizeHint', { defaultValue: '拖拽调整右侧面板宽度' })}
        onPointerDown={(event) => {
          event.preventDefault()
          dragStartRef.current = { x: event.clientX, width: effectiveWidth }
          document.body.style.userSelect = 'none'
          setIsResizing(true)
        }}
        className={cn(
          'absolute top-0 bottom-0 left-0 z-20 w-1.5 -translate-x-1/2 cursor-col-resize transition-colors',
          isResizing ? 'bg-primary/40' : 'hover:bg-primary/30'
        )}
      />

      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
        <span className="truncate text-sm font-semibold text-foreground">
          {t('commits.inspection.title', { defaultValue: '提交详情' })}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={expandLabel}
                onClick={() => setIsExpanded((prev) => !prev)}
              >
                {isExpanded ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{expandLabel}</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={closeLabel} onClick={closeCommit}>
                <X className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{closeLabel}</TooltipContent>
          </Tooltip>
        </div>
      </div>

      <CommitInspectionContent
        selection={selection}
        onSelectFile={(filePath) => openCommit(selection.commit, filePath)}
      />
    </aside>
  )
}
