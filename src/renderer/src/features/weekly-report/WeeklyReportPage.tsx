import { collectAuthors, computeStats } from '@shared/commit-utils'
import { computeHolidayActivityStats, filterRestDayCommits } from '@shared/holiday-calendar'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, AlertTriangle, FileText, GitCommit } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  type AuthorGroup,
  type CommitItem,
  type ProjectViewTab,
  type RepositoryRecord,
  type TimeRangeState,
  type WeeklyReportLayout,
  type WeeklyViewMemory
} from '@shared/models'
import {
  buildAuthorFilterOptions,
  defaultSelectedAuthorFilters,
  matchesSelectedAuthorFilters
} from '@shared/author-groups'
import { resolveTimeRange } from '@shared/time-range'
import { useWeeklyActivity, useWorkbench } from '@renderer/hooks/useWorkbench'
import { useHolidayCalendar } from '@renderer/hooks/useHolidayCalendar'
import { Alert, AlertDescription, AlertTitle } from '@renderer/components/ui/alert'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { Empty } from '@renderer/components/ui/empty'
import { Spinner } from '@renderer/components/ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@renderer/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'
import { getAiPeriodMeta } from '@renderer/features/ai/chatHelpers'
import { useRegisterRightPanelAiContext } from '@renderer/features/workspace/RightPanelContext'
import { StatsHeader } from '../this-week/StatsHeader'
import { RepositoryQueryErrors } from '../this-week/RepositoryQueryErrors'
import { WeeklyChangesFeed } from './WeeklyChangesFeed'
import { WeeklyFilterBar } from './WeeklyFilterBar'
import { WeeklyReportPreviewCard } from './WeeklyReportPreviewCard'

interface WeeklyReportPageProps {
  onNavigateToThisWeek?: () => void
}

interface WeeklyReportContentProps {
  enabledRepos: RepositoryRecord[]
  authorGroups: AuthorGroup[]
  initialMemory?: WeeklyViewMemory
  saveWeeklyView: (memory: WeeklyViewMemory) => Promise<void>
  onNavigateToThisWeek?: () => void
}

function WeeklyReportContent({
  enabledRepos,
  authorGroups,
  initialMemory,
  saveWeeklyView,
  onNavigateToThisWeek
}: WeeklyReportContentProps): React.JSX.Element {
  const { t, i18n } = useTranslation()
  const {
    calendar: holidayCalendar,
    isLoading: holidayLoading,
    error: holidayError
  } = useHolidayCalendar()
  const holidaysReady = !holidayLoading && !holidayError

  const [timeRange, setTimeRange] = useState<TimeRangeState>(
    () => initialMemory?.timeRange ?? { preset: 'week' }
  )
  const [selectedAuthors, setSelectedAuthors] = useState<string[] | null>(
    () => initialMemory?.selectedAuthorKeys ?? null
  )
  const [selectedRepoIds, setSelectedRepoIds] = useState<string[] | null>(
    () => initialMemory?.selectedRepoIds ?? null
  )
  const [searchKeyword, setSearchKeyword] = useState<string>('')
  const [onlyWorkdays, setOnlyWorkdays] = useState<boolean>(
    () => initialMemory?.onlyWorkdays ?? true
  )
  const [reportLayout, setReportLayout] = useState<WeeklyReportLayout>(
    () => initialMemory?.reportLayout ?? 'timeline'
  )
  const [activeTabKey, setActiveTabKey] = useState<ProjectViewTab>(
    () => initialMemory?.activeTabKey ?? 'report'
  )
  const saveWeeklyViewRef = useRef(saveWeeklyView)
  const hasMountedRef = useRef(false)

  useEffect(() => {
    saveWeeklyViewRef.current = saveWeeklyView
  }, [saveWeeklyView])

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true
      return
    }
    const timer = window.setTimeout(() => {
      void saveWeeklyViewRef.current({
        timeRange,
        selectedAuthorKeys: selectedAuthors,
        selectedRepoIds,
        onlyWorkdays,
        reportLayout,
        activeTabKey
      })
    }, 250)
    return () => window.clearTimeout(timer)
  }, [activeTabKey, onlyWorkdays, reportLayout, selectedAuthors, selectedRepoIds, timeRange])

  const {
    data: activityData,
    isFetching,
    isLoading,
    refetch,
    error
  } = useWeeklyActivity(timeRange, undefined, undefined, undefined, enabledRepos.length > 0)

  const reportTimeRange = activityData?.timeRange ?? resolveTimeRange(timeRange)

  const repoOptions = useMemo(() => {
    const duplicateNames = new Set(
      enabledRepos
        .map((repo) => repo.name)
        .filter((name, index, list) => list.indexOf(name) !== index)
    )
    return enabledRepos.map((repo) => ({
      label: duplicateNames.has(repo.name) ? `${repo.name} (${repo.path})` : repo.name,
      value: repo.id
    }))
  }, [enabledRepos])

  const effectiveSelectedRepoIds = useMemo(() => {
    if (!selectedRepoIds || selectedRepoIds.length === 0) return []
    const enabledIdSet = new Set(enabledRepos.map((repo) => repo.id))
    return selectedRepoIds.filter((id) => enabledIdSet.has(id))
  }, [enabledRepos, selectedRepoIds])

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

  const matchingCommits = useMemo((): CommitItem[] => {
    const allCommits = activityData?.allCommits ?? []
    return allCommits.filter((c) => {
      if (
        effectiveSelectedRepoIds.length > 0 &&
        (!c.repoId || !effectiveSelectedRepoIds.includes(c.repoId))
      ) {
        return false
      }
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
      return (
        c.message.toLowerCase().includes(kw) ||
        c.shortHash.toLowerCase().includes(kw) ||
        (c.repoName && c.repoName.toLowerCase().includes(kw))
      )
    })
  }, [
    activityData?.allCommits,
    authorGroups,
    effectiveSelectedAuthors,
    effectiveSelectedRepoIds,
    searchKeyword
  ])

  const filteredCommits = useMemo(
    () =>
      onlyWorkdays && holidaysReady
        ? filterRestDayCommits(matchingCommits, holidayCalendar)
        : matchingCommits,
    [holidayCalendar, holidaysReady, matchingCommits, onlyWorkdays]
  )

  const filteredStats = useMemo(() => computeStats(filteredCommits), [filteredCommits])
  const holidayStats = useMemo(
    () =>
      holidaysReady ? computeHolidayActivityStats(filteredCommits, holidayCalendar) : undefined,
    [filteredCommits, holidayCalendar, holidaysReady]
  )

  const visibleRepoCount =
    effectiveSelectedRepoIds.length > 0 ? effectiveSelectedRepoIds.length : enabledRepos.length

  const aiPeriodReportName = getAiPeriodMeta(timeRange.preset, t).reportName
  const repoNames = useMemo(
    () => Object.fromEntries(enabledRepos.map((repo) => [repo.id, repo.name])),
    [enabledRepos]
  )
  const aiContext = useMemo(() => {
    if (enabledRepos.length === 0) return null
    return {
      scope: {
        kind: 'weekly' as const,
        title: aiPeriodReportName,
        timeRangeLabel: reportTimeRange.label || aiPeriodReportName,
        periodKind: timeRange.preset,
        layout: reportLayout,
        language: (i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'zh') as 'zh' | 'en'
      },
      commits: filteredCommits,
      repoNames
    }
  }, [
    aiPeriodReportName,
    enabledRepos.length,
    filteredCommits,
    i18n.resolvedLanguage,
    repoNames,
    reportLayout,
    reportTimeRange.label,
    timeRange.preset
  ])
  useRegisterRightPanelAiContext(aiContext)

  return (
    <div className="flex h-full flex-col overflow-hidden bg-transparent">
      <WeeklyFilterBar
        visibleRepoCount={visibleRepoCount}
        showRepoFilter={enabledRepos.length > 1}
        repoOptions={repoOptions}
        selectedRepoIds={effectiveSelectedRepoIds}
        onSelectedRepoIdsChange={(ids) => setSelectedRepoIds(ids.length > 0 ? ids : null)}
        timeRange={timeRange}
        reportTimeRange={reportTimeRange}
        onTimeRangeChange={setTimeRange}
        holidayCalendar={holidayCalendar}
        onlyWorkdays={onlyWorkdays}
        hiddenRestCommitCount={matchingCommits.length - filteredCommits.length}
        onOnlyWorkdaysChange={setOnlyWorkdays}
        authorOptions={authorOptions}
        hasAuthorGroups={authorGroups.length > 0}
        selectedAuthors={effectiveSelectedAuthors}
        onSelectedAuthorsChange={setSelectedAuthors}
        searchKeyword={searchKeyword}
        onSearchKeywordChange={setSearchKeyword}
        isRefreshing={isFetching}
        onRefresh={() => void refetch()}
      />

      <div className="min-h-0 flex-1 overflow-auto p-4 md:p-6">
        {enabledRepos.length === 0 ? (
          <Empty
            className="mt-16"
            description={t('thisWeek.noEnabledRepos', {
              defaultValue:
                '暂无参与周报的本地项目。请前往“项目概览”添加本地 Git 仓库并开启“参与周报”。'
            })}
            action={
              onNavigateToThisWeek ? (
                <Button size="sm" onClick={onNavigateToThisWeek}>
                  {t('welcome.backToOverview', { defaultValue: '返回项目概览' })}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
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
                <Spinner
                  label={t('workbench.readingData', { defaultValue: '正在读取 Git 数据……' })}
                />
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
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Badge
                          variant="secondary"
                          className="ml-0.5 cursor-default px-1.5 py-0 font-mono text-[11px] tabular-nums"
                        >
                          {filteredCommits.length}
                        </Badge>
                      </TooltipTrigger>
                      <TooltipContent>
                        {t('weeklyReport.commitCountTooltip', {
                          count: filteredCommits.length,
                          defaultValue: `当前筛选范围内共 ${filteredCommits.length} 次提交`
                        })}
                      </TooltipContent>
                    </Tooltip>
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="report" className="mt-2">
                  <WeeklyReportPreviewCard
                    commits={filteredCommits}
                    timeRangeLabel={reportTimeRange.label}
                    periodKind={timeRange.preset}
                    layout={reportLayout}
                    onLayoutChange={setReportLayout}
                    holidayCalendar={holidaysReady ? holidayCalendar : undefined}
                  />
                </TabsContent>

                <TabsContent value="changes" className="mt-3">
                  <div className="flex flex-col gap-3">
                    <StatsHeader
                      stats={filteredStats}
                      showRepoCount={true}
                      holidayStats={holidayStats}
                    />
                    <WeeklyChangesFeed
                      commits={filteredCommits}
                      holidayCalendar={holidayCalendar}
                    />
                  </div>
                </TabsContent>
              </Tabs>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export function WeeklyReportPage({
  onNavigateToThisWeek
}: WeeklyReportPageProps = {}): React.JSX.Element {
  const { state: workbench, isLoading, saveWeeklyView } = useWorkbench()

  const enabledRepos = useMemo(
    () => (workbench?.repositories ?? []).filter((repo) => repo.enabledForReport),
    [workbench?.repositories]
  )

  if (isLoading || !workbench) {
    return (
      <div className="flex h-full items-center justify-center bg-transparent">
        <Spinner size="lg" />
      </div>
    )
  }

  return (
    <WeeklyReportContent
      enabledRepos={enabledRepos}
      authorGroups={workbench.authorGroups}
      initialMemory={workbench.weeklyViewMemory}
      saveWeeklyView={saveWeeklyView}
      onNavigateToThisWeek={onNavigateToThisWeek}
    />
  )
}
