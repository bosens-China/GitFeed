import { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Empty, Spin, Tabs, Tag } from 'antd'
import { FileText, GitCommit } from 'lucide-react'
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
  const { t } = useTranslation()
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

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[var(--ant-color-bg-layout)]">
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
        onRefresh={() => refetch()}
        holidayCalendar={holidayCalendar}
        onlyWorkdays={onlyWorkdays}
        hiddenRestCommitCount={matchingCommits.length - filteredCommits.length}
        onOnlyWorkdaysChange={setOnlyWorkdays}
      />

      <div className="min-h-0 flex-1 overflow-auto p-4 md:p-6">
        <RepositoryQueryErrors repos={activityData?.repos} />
        {error && (
          <Alert
            type="error"
            showIcon
            className="mb-4"
            title={t('workbench.loadFailed', { defaultValue: '获取提交数据失败' })}
            description={error.message}
          />
        )}
        {holidayError && (
          <Alert type="warning" showIcon className="mb-4" title={t('holidays.loadFailed')} />
        )}

        {isLoading ? (
          <div className="flex items-center justify-center p-12">
            <Spin tip={t('workbench.readingData', { defaultValue: '正在读取 Git 数据……' })} />
          </div>
        ) : (
          <Tabs
            activeKey={activeTabKey}
            onChange={(key) => setActiveTabKey(key as ProjectViewTab)}
            className="mt-1"
            items={[
              {
                key: 'report',
                label: (
                  <span className="flex items-center gap-1.5 font-medium">
                    <FileText size={15} />
                    {t('thisWeek.tabReport', { defaultValue: '周报' })}
                  </span>
                ),
                children: (
                  <ProjectReportTab
                    repoName={currentRepo.name}
                    timeRangeLabel={reportTimeRange.label}
                    commits={filteredCommits}
                    holidayCalendar={holidaysReady ? holidayCalendar : undefined}
                  />
                )
              },
              {
                key: 'changes',
                label: (
                  <span className="flex items-center gap-1.5 font-medium">
                    <GitCommit size={15} />
                    {t('thisWeek.tabChanges', { defaultValue: '相关修改' })}
                    <Tag className="ml-1 text-xs font-mono" bordered={false}>
                      {filteredCommits.length}
                    </Tag>
                  </span>
                ),
                children: (
                  <div className="flex flex-col gap-3 mt-2">
                    <StatsHeader
                      stats={currentStats}
                      showRepoCount={false}
                      holidayStats={holidayStats}
                    />
                    <AggregatedCommitFeed
                      commits={filteredCommits}
                      holidayCalendar={holidayCalendar}
                    />
                  </div>
                )
              }
            ]}
          />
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
      <div className="flex h-full items-center justify-center bg-[var(--ant-color-bg-layout)]">
        <Spin size="large" />
      </div>
    )
  }

  const currentRepo = workbench.repositories.find((repo) => repo.id === selectedRepoId)
  if (!currentRepo) {
    return (
      <div className="flex h-full items-center justify-center bg-[var(--ant-color-bg-layout)]">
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
