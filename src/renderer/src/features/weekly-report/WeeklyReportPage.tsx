import { collectAuthors, computeStats } from '@shared/commit-utils'
import { computeHolidayActivityStats, filterRestDayCommits } from '@shared/holiday-calendar'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Button, Empty, Input, Spin, Tabs, Tag, Tooltip } from 'antd'
import { FileText, GitCommit, RefreshCw, Search } from 'lucide-react'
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
import { WeeklyChangesFeed } from './WeeklyChangesFeed'
import { WeeklyReportPreviewCard } from './WeeklyReportPreviewCard'
import { StatsHeader } from '../this-week/StatsHeader'
import { RepositoryQueryErrors } from '../this-week/RepositoryQueryErrors'
import { ClosingMultiSelect } from '@renderer/components/ClosingMultiSelect'
import { TimeRangeControl } from '@renderer/components/TimeRangeControl'
import { WorkdayFilterControl } from '@renderer/components/WorkdayFilterControl'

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
  const { t } = useTranslation()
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

  return (
    <div className="flex h-full flex-col overflow-hidden bg-[var(--ant-color-bg-layout)]">
      {/* 顶部工具栏 */}
      <div className="relative z-10 flex shrink-0 flex-col gap-3 border-b border-[var(--ant-color-border-secondary)] bg-[var(--ant-color-bg-container)] px-6 py-3.5 shadow-[0_2px_8px_rgba(0,0,0,0.05)] dark:shadow-[0_2px_10px_rgba(0,0,0,0.3)]">
        {/* 第一行：视图标题与主动作 */}
        <div className="flex min-h-[32px] items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <FileText size={18} className="text-[var(--ant-color-primary)] shrink-0" />
            <span className="text-base font-semibold text-[var(--ant-color-text)]">
              {t('nav.weeklyReport', { defaultValue: '周报整理' })}
            </span>
            <Tooltip
              title={t('weeklyReport.activeRepoCountTooltip', {
                count: visibleRepoCount,
                defaultValue: `当前有 ${visibleRepoCount} 个项目参与周报`
              })}
            >
              <Tag color="blue" bordered={false} className="m-0 cursor-default font-mono text-xs">
                {t('stats.repoCountLabel', {
                  count: visibleRepoCount,
                  defaultValue: `${visibleRepoCount} 个项目`
                })}
              </Tag>
            </Tooltip>
          </div>

          <div className="flex items-center gap-2">
            <Tooltip title={t('filterBar.refresh', { defaultValue: '刷新数据' })}>
              <Button
                icon={<RefreshCw size={14} className={isFetching ? 'animate-spin' : ''} />}
                loading={isFetching}
                onClick={() => refetch()}
              >
                {t('filterBar.refresh', { defaultValue: '刷新' })}
              </Button>
            </Tooltip>
          </div>
        </div>

        {/* 时间筛选与提交筛选分行排列 */}
        <div className="flex flex-col gap-3">
          <TimeRangeControl
            state={timeRange}
            range={reportTimeRange}
            calendar={holidayCalendar}
            onChange={setTimeRange}
          />

          <div className="flex flex-wrap items-center gap-3">
            <WorkdayFilterControl
              checked={onlyWorkdays}
              hiddenCount={matchingCommits.length - filteredCommits.length}
              onChange={setOnlyWorkdays}
            />
            {enabledRepos.length > 1 && (
              <ClosingMultiSelect
                allowClear
                maxTagCount="responsive"
                className="w-48 max-w-full"
                placeholder={t('filterBar.filterRepos', { defaultValue: '全部参与项目' })}
                value={effectiveSelectedRepoIds}
                options={repoOptions}
                onChange={(ids) => setSelectedRepoIds(ids.length > 0 ? ids : null)}
              />
            )}
            <ClosingMultiSelect
              allowClear
              maxTagCount="responsive"
              className="w-52 max-w-full"
              placeholder={
                authorGroups.length > 0
                  ? t('filterBar.filterAuthorsOrGroups', { defaultValue: '全部分组或作者' })
                  : t('filterBar.filterAuthors', { defaultValue: '全部作者' })
              }
              value={effectiveSelectedAuthors}
              options={authorOptions}
              onChange={setSelectedAuthors}
              loading={isFetching}
              notFoundContent={t('filterBar.noAuthors', { defaultValue: '当前范围暂无作者' })}
            />

            <Input
              placeholder={t('thisWeek.searchPlaceholder', { defaultValue: '搜索提交信息……' })}
              prefix={<Search size={14} className="text-[var(--ant-color-text-quaternary)]" />}
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              allowClear
              className="w-56"
            />
          </div>
        </div>
      </div>

      {/* 主体工作区 */}
      <div className="min-h-0 flex-1 overflow-auto p-4 md:p-6">
        {enabledRepos.length === 0 ? (
          <Empty
            className="mt-16"
            description={t('thisWeek.noEnabledRepos', {
              defaultValue:
                '暂无参与周报的本地项目。请前往“项目概览”添加本地 Git 仓库并开启“参与周报”。'
            })}
          >
            {onNavigateToThisWeek && (
              <Button type="primary" onClick={onNavigateToThisWeek}>
                {t('welcome.backToOverview', { defaultValue: '返回项目概览' })}
              </Button>
            )}
          </Empty>
        ) : (
          <>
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
                      <WeeklyReportPreviewCard
                        commits={filteredCommits}
                        timeRangeLabel={reportTimeRange.label}
                        layout={reportLayout}
                        onLayoutChange={setReportLayout}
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
                        <Tooltip
                          title={t('weeklyReport.commitCountTooltip', {
                            count: filteredCommits.length,
                            defaultValue: `当前筛选范围内共 ${filteredCommits.length} 次提交`
                          })}
                        >
                          <Tag className="ml-1 cursor-default text-xs font-mono" bordered={false}>
                            {filteredCommits.length}
                          </Tag>
                        </Tooltip>
                      </span>
                    ),
                    children: (
                      <div className="flex flex-col gap-3 mt-2">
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
                    )
                  }
                ]}
              />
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
      <div className="flex h-full items-center justify-center bg-[var(--ant-color-bg-layout)]">
        <Spin size="large" />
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
