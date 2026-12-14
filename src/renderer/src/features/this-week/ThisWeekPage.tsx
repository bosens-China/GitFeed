import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, AlertTriangle, FileText, GitCommit } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  type AuthorGroup,
  type CommitItem,
  type ProjectViewMemory,
  type ProjectViewTab,
  type RepositoryRecord,
  type TimeRangeState
} from '@shared/models'
import {
  buildAuthorFilterOptions,
  defaultSelectedAuthorFilters,
  matchesSelectedAuthorFilters
} from '@shared/author-groups'
import { resolveTimeRange } from '@shared/time-range'
import { collectAuthors, computeStats } from '@shared/commit-utils'
import { computeHolidayActivityStats, filterRestDayCommits } from '@shared/holiday-calendar'
import { useWeeklyActivity, useWorkbench } from '@renderer/hooks/useWorkbench'
import { useHolidayCalendar } from '@renderer/hooks/useHolidayCalendar'
import { Alert, AlertDescription, AlertTitle } from '@renderer/components/ui/alert'
import { Badge } from '@renderer/components/ui/badge'
import { Empty } from '@renderer/components/ui/empty'
import { Spinner } from '@renderer/components/ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@renderer/components/ui/tabs'
import { getAiPeriodMeta } from '@renderer/features/ai/chatHelpers'
import { useRegisterRightPanelAiContext } from '@renderer/features/workspace/RightPanelContext'
import { AggregatedCommitFeed } from './AggregatedCommitFeed'
import { RepositoryQueryErrors } from './RepositoryQueryErrors'
import { ProjectReportTab } from './ProjectReportTab'
import { StatsHeader } from './StatsHeader'
import { ThisWeekFilterBar } from './ThisWeekFilterBar'

interface ThisWeekPageProps {
  selectedRepoId: string
}

interface ThisWeekContentProps {
  currentRepo: RepositoryRecord
  authorGroups: AuthorGroup[]
  saveProjectView: (id: string, memory: ProjectViewMemory) => Promise<void>
}

function initialAnalysisBranch(repo: RepositoryRecord): string | null {
  const saved = repo.viewMemory?.analysisBranch
  if (!saved) return null
  const knownBranches = new Set([
    ...(repo.selectedBranches ?? []),
    ...(repo.availableBranches ?? [])
  ])
  return knownBranches.has(saved) ? saved : null
}

function ThisWeekContent({
  currentRepo,
  authorGroups,
  saveProjectView
}: ThisWeekContentProps): React.JSX.Element {
  const { t, i18n } = useTranslation()
  const {
    calendar: holidayCalendar,
    isLoading: holidayLoading,
    error: holidayError
  } = useHolidayCalendar()
  const holidaysReady = !holidayLoading && !holidayError

  const initialMemory = currentRepo.viewMemory
  const [timeRange, setTimeRange] = useState<TimeRangeState>(
    () => initialMemory?.timeRange ?? { preset: 'week' }
  )
  const [selectedAuthors, setSelectedAuthors] = useState<string[] | null>(
    () => initialMemory?.selectedAuthorKeys ?? null
  )
  const [searchKeyword, setSearchKeyword] = useState<string>('')
  const [onlyWorkdays, setOnlyWorkdays] = useState<boolean>(
    () => initialMemory?.onlyWorkdays ?? true
  )
  const [activeTabKey, setActiveTabKey] = useState<ProjectViewTab>(
    () => initialMemory?.activeTabKey ?? 'report'
  )
  const [analysisBranch, setAnalysisBranch] = useState<string | null>(() =>
    initialAnalysisBranch(currentRepo)
  )
  const saveProjectViewRef = useRef(saveProjectView)
  const hasMountedRef = useRef(false)

  useEffect(() => {
    saveProjectViewRef.current = saveProjectView
  }, [saveProjectView])

  const {
    data: activityData,
    isFetching,
    isLoading,
    refetch,
    error
  } = useWeeklyActivity(
    timeRange,
    undefined,
    analysisBranch ? { repoId: currentRepo.id, branch: analysisBranch } : undefined,
    currentRepo.id
  )

  const reportTimeRange = activityData?.timeRange ?? resolveTimeRange(timeRange)

  const availableAuthors = useMemo(
    () => collectAuthors(activityData?.allCommits ?? []).filter((author) => author.name),
    [activityData?.allCommits]
  )

  const authorOptions = useMemo(
    () =>
      buildAuthorFilterOptions(availableAuthors, authorGroups, selectedAuthors, {
        groups: t('filterBar.authorGroupsSection', { defaultValue: '角色分组' }),
        ungrouped: t('filterBar.ungroupedAuthorsSection', { defaultValue: '未分组作者' })
      }),
    [authorGroups, availableAuthors, selectedAuthors, t]
  )

  const effectiveSelectedAuthors = useMemo(
    () => selectedAuthors ?? defaultSelectedAuthorFilters(authorGroups),
    [authorGroups, selectedAuthors]
  )

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true
      return
    }
    const timer = window.setTimeout(() => {
      void saveProjectViewRef.current(currentRepo.id, {
        timeRange,
        selectedAuthorKeys: selectedAuthors,
        onlyWorkdays,
        activeTabKey,
        analysisBranch
      })
    }, 250)
    return () => window.clearTimeout(timer)
  }, [activeTabKey, analysisBranch, currentRepo.id, onlyWorkdays, selectedAuthors, timeRange])

  const matchingCommits = useMemo((): CommitItem[] => {
    const allCommits = activityData?.allCommits ?? []
    return allCommits.filter((c) => {
      if (
        !matchesSelectedAuthorFilters(
          { name: c.authorName, email: c.authorEmail },
          effectiveSelectedAuthors,
          authorGroups
        )
      ) {
        return false
      }
      if (!searchKeyword.trim()) return true
      const kw = searchKeyword.toLowerCase()
      return c.message.toLowerCase().includes(kw) || c.shortHash.toLowerCase().includes(kw)
    })
  }, [activityData?.allCommits, authorGroups, effectiveSelectedAuthors, searchKeyword])

  const filteredCommits = useMemo(
    () =>
      onlyWorkdays && holidaysReady
        ? filterRestDayCommits(matchingCommits, holidayCalendar)
        : matchingCommits,
    [holidayCalendar, holidaysReady, matchingCommits, onlyWorkdays]
  )

  const currentStats = useMemo(() => computeStats(filteredCommits), [filteredCommits])
  const holidayStats = useMemo(
    () =>
      holidaysReady ? computeHolidayActivityStats(filteredCommits, holidayCalendar) : undefined,
    [filteredCommits, holidayCalendar, holidaysReady]
  )

  const aiPeriodReportName = getAiPeriodMeta(timeRange.preset, t).reportName
  const aiContext = useMemo(
    () => ({
      scope: {
        kind: 'project' as const,
        title: aiPeriodReportName,
        timeRangeLabel: reportTimeRange.label || currentRepo.name,
        periodKind: timeRange.preset,
        repoId: currentRepo.id,
        repoName: currentRepo.name,
        language: (i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'zh') as 'zh' | 'en'
      },
      commits: filteredCommits,
      repoNames: { [currentRepo.id]: currentRepo.name }
    }),
    [
      aiPeriodReportName,
      currentRepo.id,
      currentRepo.name,
      filteredCommits,
      i18n.resolvedLanguage,
      reportTimeRange.label,
      timeRange.preset
    ]
  )
  useRegisterRightPanelAiContext(aiContext)

  return (
    <div className="flex h-full flex-col overflow-hidden bg-transparent">
      <ThisWeekFilterBar
        timeRange={timeRange}
        reportTimeRange={reportTimeRange}
        onTimeRangeChange={setTimeRange}
        currentRepo={currentRepo}
        searchKeyword={searchKeyword}
        onSearchKeywordChange={setSearchKeyword}
        authorOptions={authorOptions}
        hasAuthorGroups={authorGroups.length > 0}
        selectedAuthors={effectiveSelectedAuthors}
        onSelectedAuthorsChange={setSelectedAuthors}
        analysisBranch={analysisBranch}
        onAnalysisBranchChange={setAnalysisBranch}
        isRefreshing={isFetching}
        onRefresh={() => void refetch()}
        holidayCalendar={holidayCalendar}
        onlyWorkdays={onlyWorkdays}
        hiddenRestCommitCount={matchingCommits.length - filteredCommits.length}
        onOnlyWorkdaysChange={setOnlyWorkdays}
      />

      <div className="min-h-0 flex-1 overflow-auto p-4 md:p-6">
        <RepositoryQueryErrors repos={activityData?.repos} />
        {error ? (
          <Alert variant="destructive" className="mb-4">
            <AlertCircle />
            <div className="min-w-0 flex-1">
              <AlertTitle>
                {t('workbench.loadFailed', { defaultValue: '获取提交数据失败' })}
              </AlertTitle>
              <AlertDescription>{error.message}</AlertDescription>
            </div>
          </Alert>
        ) : null}
        {holidayError ? (
          <Alert variant="warning" className="mb-4">
            <AlertTriangle />
            <AlertTitle>{t('holidays.loadFailed')}</AlertTitle>
          </Alert>
        ) : null}

        {isLoading ? (
          <div className="flex items-center justify-center p-12">
            <Spinner label={t('workbench.readingData', { defaultValue: '正在读取 Git 数据……' })} />
          </div>
        ) : (
          <Tabs
            value={activeTabKey}
            onValueChange={(key) => setActiveTabKey(key as ProjectViewTab)}
            className="mt-1"
          >
            <TabsList>
              <TabsTrigger value="report">
                <FileText size={14} />
                {t('thisWeek.tabReport', { defaultValue: '周报' })}
              </TabsTrigger>
              <TabsTrigger value="changes">
                <GitCommit size={14} />
                {t('thisWeek.tabChanges', { defaultValue: '相关修改' })}
                <Badge
                  variant="secondary"
                  className="ml-0.5 px-1.5 py-0 font-mono text-[11px] tabular-nums"
                >
                  {filteredCommits.length}
                </Badge>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="report" className="mt-2">
              <ProjectReportTab
                repoName={currentRepo.name}
                timeRangeLabel={reportTimeRange.label}
                periodKind={timeRange.preset}
                commits={filteredCommits}
                holidayCalendar={holidaysReady ? holidayCalendar : undefined}
              />
            </TabsContent>

            <TabsContent value="changes" className="mt-3">
              <div className="flex flex-col gap-3">
                <StatsHeader
                  stats={currentStats}
                  showRepoCount={false}
                  holidayStats={holidayStats}
                />
                <AggregatedCommitFeed commits={filteredCommits} holidayCalendar={holidayCalendar} />
              </div>
            </TabsContent>
          </Tabs>
        )}
      </div>
    </div>
  )
}

export function ThisWeekPage({ selectedRepoId }: ThisWeekPageProps): React.JSX.Element {
  const { t } = useTranslation()
  const { state: workbench, isLoading, saveProjectView } = useWorkbench()

  if (isLoading || !workbench) {
    return (
      <div className="flex h-full items-center justify-center bg-transparent">
        <Spinner size="lg" />
      </div>
    )
  }

  const currentRepo = workbench.repositories.find((repo) => repo.id === selectedRepoId)
  if (!currentRepo) {
    return (
      <div className="flex h-full items-center justify-center bg-transparent">
        <Empty
          description={t('thisWeek.repoNotFound', {
            defaultValue: '该项目不存在或已从工作台移除'
          })}
        />
      </div>
    )
  }

  return (
    <ThisWeekContent
      key={currentRepo.id}
      currentRepo={currentRepo}
      authorGroups={workbench.authorGroups}
      saveProjectView={saveProjectView}
    />
  )
}
