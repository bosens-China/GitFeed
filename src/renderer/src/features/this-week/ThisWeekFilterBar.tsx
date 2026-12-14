import { useMemo } from 'react'
import { FolderGit2, GitBranch, RefreshCw, Search, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { RepositoryRecord, ResolvedTimeRange, TimeRangeState } from '@shared/models'
import type { AuthorFilterSelectOption } from '@shared/author-groups'
import type { HolidayCalendar } from '@shared/holiday-calendar'
import { ClosingMultiSelect } from '@renderer/components/ClosingMultiSelect'
import { TimeRangeControl } from '@renderer/components/TimeRangeControl'
import { WorkdayFilterControl } from '@renderer/components/WorkdayFilterControl'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { Input } from '@renderer/components/ui/input'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger
} from '@renderer/components/ui/select'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip'

const CONFIGURED_BRANCHES_VALUE = '\u0000configured-branches'

interface ThisWeekFilterBarProps {
  reportTimeRange: ResolvedTimeRange
  timeRange: TimeRangeState
  onTimeRangeChange: (next: TimeRangeState) => void
  currentRepo?: RepositoryRecord
  searchKeyword: string
  onSearchKeywordChange: (kw: string) => void
  authorOptions: AuthorFilterSelectOption[]
  hasAuthorGroups?: boolean
  selectedAuthors: string[]
  onSelectedAuthorsChange: (authors: string[]) => void
  analysisBranch?: string | null
  onAnalysisBranchChange?: (branch: string | null) => void
  isRefreshing?: boolean
  onRefresh: () => void
  holidayCalendar: HolidayCalendar
  onlyWorkdays: boolean
  hiddenRestCommitCount: number
  onOnlyWorkdaysChange: (checked: boolean) => void
}

export function ThisWeekFilterBar({
  timeRange,
  reportTimeRange,
  onTimeRangeChange,
  currentRepo,
  searchKeyword,
  onSearchKeywordChange,
  authorOptions,
  hasAuthorGroups = false,
  selectedAuthors,
  onSelectedAuthorsChange,
  analysisBranch,
  onAnalysisBranchChange,
  isRefreshing,
  onRefresh,
  holidayCalendar,
  onlyWorkdays,
  hiddenRestCommitCount,
  onOnlyWorkdaysChange
}: ThisWeekFilterBarProps): React.JSX.Element {
  const { t } = useTranslation()

  const configuredBranches = currentRepo?.selectedBranches ?? []
  const availableBranches = currentRepo?.availableBranches ?? []
  const allBranches = Array.from(new Set([...configuredBranches, ...availableBranches]))
  const otherBranches = allBranches.filter((b) => !configuredBranches.includes(b))
  const selectValue = analysisBranch ?? CONFIGURED_BRANCHES_VALUE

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

  const renderSelectedBranchSummary = (): React.JSX.Element => {
    if (selectValue === CONFIGURED_BRANCHES_VALUE) {
      if (configuredBranches.length === 1) {
        return (
          <div className="flex min-w-0 items-center gap-1.5">
            <GitBranch size={13} className="shrink-0 text-primary" />
            <span className="truncate font-mono text-xs font-medium">{configuredBranches[0]}</span>
            <Badge variant="default" className="shrink-0 px-1.5 py-0 text-[10px] leading-4">
              {t('filterBar.trackedTag', { defaultValue: '追踪' })}
            </Badge>
          </div>
        )
      }
      if (configuredBranches.length > 1) {
        return (
          <div className="flex min-w-0 items-center gap-1.5">
            <GitBranch size={13} className="shrink-0 text-primary" />
            <span className="truncate text-xs font-medium">
              {t('filterBar.allTrackedBranches', { defaultValue: '全部追踪分支' })}
            </span>
            <Badge
              variant="default"
              className="shrink-0 px-1.5 py-0 font-mono text-[10px] leading-4 tabular-nums"
            >
              {configuredBranches.length}
            </Badge>
          </div>
        )
      }
      return (
        <div className="flex min-w-0 items-center gap-1.5">
          <GitBranch size={13} className="shrink-0 text-primary" />
          <span className="truncate text-xs">
            {t('filterBar.defaultBranch', { defaultValue: '默认分支' })}
          </span>
        </div>
      )
    }

    const isConfigured = configuredBranches.includes(selectValue)
    return (
      <div className="flex min-w-0 items-center gap-1.5">
        <GitBranch size={13} className="shrink-0 text-primary" />
        <span className="truncate font-mono text-xs font-medium">{selectValue}</span>
        {isConfigured ? (
          <Badge variant="default" className="shrink-0 px-1.5 py-0 text-[10px] leading-4">
            {t('filterBar.trackedTag', { defaultValue: '追踪' })}
          </Badge>
        ) : (
          <Badge variant="warning" className="shrink-0 px-1.5 py-0 text-[10px] leading-4">
            {t('filterBar.temporaryTag', { defaultValue: '临时' })}
          </Badge>
        )}
      </div>
    )
  }

  return (
    <div className="relative z-10 flex shrink-0 flex-col gap-3 border-b border-border bg-card px-6 py-3.5">
      {/* 第一行：工程上下文与核心操作区 */}
      <div className="flex min-h-8 items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          {currentRepo ? (
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex min-w-0 items-center gap-2">
                <FolderGit2 size={18} className="shrink-0 text-primary" />
                <span
                  className="max-w-xs truncate text-base font-semibold text-foreground"
                  title={currentRepo.name}
                >
                  {currentRepo.name}
                </span>
              </div>

              {onAnalysisBranchChange ? (
                <>
                  <span className="h-4 w-px shrink-0 bg-border" />
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <div>
                        <Select
                          value={selectValue}
                          onValueChange={(branch) =>
                            onAnalysisBranchChange(
                              branch === CONFIGURED_BRANCHES_VALUE ? null : branch
                            )
                          }
                        >
                          <SelectTrigger
                            size="sm"
                            aria-label={t('filterBar.analysisBranch', { defaultValue: '查看分支' })}
                            className="w-auto min-w-[150px] max-w-[260px]"
                          >
                            {renderSelectedBranchSummary()}
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              <SelectItem value={CONFIGURED_BRANCHES_VALUE}>
                                {configuredBranches.length <= 1 ? (
                                  <span className="inline-flex items-center gap-1.5 font-mono">
                                    <GitBranch size={13} className="shrink-0 text-primary" />
                                    <span className="font-medium">
                                      {configuredBranches[0] ??
                                        t('filterBar.defaultBranch', { defaultValue: '默认分支' })}
                                    </span>
                                    <Badge
                                      variant="default"
                                      className="px-1.5 py-0 text-[10px] leading-4"
                                    >
                                      {t('filterBar.trackedTag', { defaultValue: '追踪' })}
                                    </Badge>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 font-medium">
                                    <GitBranch size={13} className="shrink-0 text-primary" />
                                    <span>
                                      {t('filterBar.allTrackedBranches', {
                                        defaultValue: '全部追踪分支'
                                      })}
                                    </span>
                                    <Badge
                                      variant="default"
                                      className="px-1.5 py-0 font-mono text-[10px] leading-4 tabular-nums"
                                    >
                                      {configuredBranches.length}
                                    </Badge>
                                  </span>
                                )}
                              </SelectItem>
                            </SelectGroup>

                            {configuredBranches.length > 1 ? (
                              <>
                                <SelectSeparator />
                                <SelectGroup>
                                  <SelectLabel>
                                    {t('filterBar.groupConfigured', {
                                      defaultValue: '已配置分析分支'
                                    })}
                                  </SelectLabel>
                                  {configuredBranches.map((branch) => (
                                    <SelectItem key={branch} value={branch}>
                                      <span className="inline-flex items-center gap-1.5 font-mono">
                                        <GitBranch
                                          size={13}
                                          className="shrink-0 text-muted-foreground"
                                        />
                                        <span>{branch}</span>
                                        <Badge
                                          variant="default"
                                          className="px-1.5 py-0 text-[10px] leading-4"
                                        >
                                          {t('filterBar.trackedTag', { defaultValue: '追踪' })}
                                        </Badge>
                                      </span>
                                    </SelectItem>
                                  ))}
                                </SelectGroup>
                              </>
                            ) : null}

                            {otherBranches.length > 0 ? (
                              <>
                                <SelectSeparator />
                                <SelectGroup>
                                  <SelectLabel>
                                    {t('filterBar.groupOtherBranches', {
                                      defaultValue: '其他本地分支'
                                    })}
                                  </SelectLabel>
                                  {otherBranches.map((branch) => (
                                    <SelectItem key={branch} value={branch}>
                                      <span className="inline-flex items-center gap-1.5 font-mono">
                                        <GitBranch
                                          size={13}
                                          className="shrink-0 text-muted-foreground"
                                        />
                                        <span>{branch}</span>
                                      </span>
                                    </SelectItem>
                                  ))}
                                </SelectGroup>
                              </>
                            ) : null}
                          </SelectContent>
                        </Select>
                      </div>
                    </TooltipTrigger>
                    <TooltipContent>
                      {t('filterBar.analysisBranchHint', {
                        defaultValue:
                          '仅切换当前页面的分析范围，不会执行 git checkout 或修改本地仓库。'
                      })}
                    </TooltipContent>
                  </Tooltip>
                </>
              ) : null}
            </div>
          ) : (
            <div className="flex items-center gap-2.5">
              <FolderGit2 size={18} className="shrink-0 text-primary" />
              <span className="text-base font-semibold text-foreground">
                {t('thisWeek.currentRepo', { defaultValue: '当前项目' })}
              </span>
            </div>
          )}
        </div>

        {/* 右侧核心动作 */}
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
