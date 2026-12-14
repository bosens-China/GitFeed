import { useMemo } from 'react'
import { FileText, RefreshCw, Search, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ResolvedTimeRange, TimeRangeState } from '@shared/models'
import type { AuthorFilterSelectOption } from '@shared/author-groups'
import type { HolidayCalendar } from '@shared/holiday-calendar'
import { ClosingMultiSelect } from '@renderer/components/ClosingMultiSelect'
import { TimeRangeControl } from '@renderer/components/TimeRangeControl'
import { WorkdayFilterControl } from '@renderer/components/WorkdayFilterControl'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { Input } from '@renderer/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'

interface WeeklyFilterBarProps {
  visibleRepoCount: number
  showRepoFilter: boolean
  repoOptions: Array<{ label: string; value: string }>
  selectedRepoIds: string[]
  onSelectedRepoIdsChange: (ids: string[]) => void
  timeRange: TimeRangeState
  reportTimeRange: ResolvedTimeRange
  onTimeRangeChange: (next: TimeRangeState) => void
  holidayCalendar: HolidayCalendar
  onlyWorkdays: boolean
  hiddenRestCommitCount: number
  onOnlyWorkdaysChange: (checked: boolean) => void
  authorOptions: AuthorFilterSelectOption[]
  hasAuthorGroups: boolean
  selectedAuthors: string[]
  onSelectedAuthorsChange: (authors: string[]) => void
  searchKeyword: string
  onSearchKeywordChange: (kw: string) => void
  isRefreshing: boolean
  onRefresh: () => void
}

export function WeeklyFilterBar({
  visibleRepoCount,
  showRepoFilter,
  repoOptions,
  selectedRepoIds,
  onSelectedRepoIdsChange,
  timeRange,
  reportTimeRange,
  onTimeRangeChange,
  holidayCalendar,
  onlyWorkdays,
  hiddenRestCommitCount,
  onOnlyWorkdaysChange,
  authorOptions,
  hasAuthorGroups,
  selectedAuthors,
  onSelectedAuthorsChange,
  searchKeyword,
  onSearchKeywordChange,
  isRefreshing,
  onRefresh
}: WeeklyFilterBarProps): React.JSX.Element {
  const { t } = useTranslation()

  const flatAuthorOptions = useMemo(
    () =>
      authorOptions.flatMap((opt) =>
        'options' in opt
          ? opt.options.map((child) => ({
              label: child.label,
              value: child.value,
              group: opt.label
            }))
          : [{ label: opt.label, value: opt.value }]
      ),
    [authorOptions]
  )

  return (
    <div className="relative z-10 flex shrink-0 flex-col gap-3 border-b border-border bg-card px-6 py-3.5">
      {/* 第一行：视图标题与主动作 */}
      <div className="flex min-h-8 items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <FileText size={18} className="shrink-0 text-primary" />
          <span className="text-base font-semibold text-foreground">
            {t('nav.weeklyReport', { defaultValue: '周报整理' })}
          </span>
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge variant="default" className="cursor-default font-mono tabular-nums">
                {t('stats.repoCountLabel', {
                  count: visibleRepoCount,
                  defaultValue: `${visibleRepoCount} 个项目`
                })}
              </Badge>
            </TooltipTrigger>
            <TooltipContent>
              {t('weeklyReport.activeRepoCountTooltip', {
                count: visibleRepoCount,
                defaultValue: `当前有 ${visibleRepoCount} 个项目参与周报`
              })}
            </TooltipContent>
          </Tooltip>
        </div>

        <div className="flex items-center gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="outline" size="sm" disabled={isRefreshing} onClick={onRefresh}>
                <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} />
                {t('filterBar.refresh', { defaultValue: '刷新' })}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t('filterBar.refresh', { defaultValue: '刷新数据' })}</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* 时间筛选与提交筛选分行排列 */}
      <div className="flex flex-col gap-2.5">
        <TimeRangeControl
          state={timeRange}
          range={reportTimeRange}
          calendar={holidayCalendar}
          onChange={onTimeRangeChange}
        />

        <div className="flex flex-wrap items-center gap-2.5">
          <WorkdayFilterControl
            checked={onlyWorkdays}
            hiddenCount={hiddenRestCommitCount}
            onChange={onOnlyWorkdaysChange}
          />
          {showRepoFilter ? (
            <ClosingMultiSelect
              maxTagCount={2}
              className="w-48 max-w-full"
              placeholder={t('filterBar.filterRepos', { defaultValue: '全部参与项目' })}
              value={selectedRepoIds}
              options={repoOptions}
              onChange={onSelectedRepoIdsChange}
            />
          ) : null}
          <ClosingMultiSelect
            maxTagCount={2}
            className="w-52 max-w-full"
            placeholder={
              hasAuthorGroups
                ? t('filterBar.filterAuthorsOrGroups', { defaultValue: '全部分组或作者' })
                : t('filterBar.filterAuthors', { defaultValue: '全部作者' })
            }
            value={selectedAuthors}
            options={flatAuthorOptions}
            onChange={onSelectedAuthorsChange}
            emptyText={t('filterBar.noAuthors', { defaultValue: '当前范围暂无作者' })}
          />

          <div className="relative w-56 max-w-full">
            <Search
              size={14}
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              inputSize="sm"
              placeholder={t('thisWeek.searchPlaceholder', { defaultValue: '搜索提交信息……' })}
              value={searchKeyword}
              onChange={(e) => onSearchKeywordChange(e.target.value)}
              className="pr-7 pl-8"
            />
            {searchKeyword ? (
              <button
                type="button"
                aria-label={t('common.clear', { defaultValue: '清除' })}
                onClick={() => onSearchKeywordChange('')}
                className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X size={13} />
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}
