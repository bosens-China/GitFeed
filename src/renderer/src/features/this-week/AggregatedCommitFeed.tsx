import { useMemo } from 'react'
import { Calendar } from 'lucide-react'
import dayjs from 'dayjs'
import { useTranslation } from 'react-i18next'
import type { CommitItem } from '@shared/models'
import { localDateKey } from '@shared/time-range'
import type { HolidayCalendar } from '@shared/holiday-calendar'
import { HolidayDateTag } from '@renderer/components/HolidayDateTag'
import { Badge } from '@renderer/components/ui/badge'
import { Card } from '@renderer/components/ui/card'
import { Empty } from '@renderer/components/ui/empty'
import { CommitRow } from '../commits/CommitRow'
import { useCommitInspection } from '../commits/CommitInspectionContext'

interface AggregatedCommitFeedProps {
  commits: CommitItem[]
  holidayCalendar: HolidayCalendar
}

export function AggregatedCommitFeed({
  commits,
  holidayCalendar
}: AggregatedCommitFeedProps): React.JSX.Element {
  const { t } = useTranslation()
  const { openCommit } = useCommitInspection()

  const dayGroups = useMemo(() => {
    const commitsByDay = Map.groupBy(commits, (commit) => localDateKey(commit.authoredAt))

    return Array.from(commitsByDay.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([dayKey, dayCommits]) => ({
        dayKey,
        dateFormatted: dayjs(dayKey).format('YYYY-MM-DD dddd'),
        commits: dayCommits
      }))
  }, [commits])

  if (commits.length === 0) {
    return (
      <Card className="mt-2 p-6 text-center">
        <Empty
          description={t('thisWeek.noCommits', { defaultValue: '当前筛选范围内无提交记录' })}
        />
      </Card>
    )
  }

  return (
    <div className="mt-3 flex flex-col gap-5">
      {dayGroups.map((group) => (
        <div key={group.dayKey} className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2 px-1 text-xs font-medium text-muted-foreground">
            <Calendar size={14} className="shrink-0 text-primary" />
            <span className="text-sm font-semibold text-foreground">{group.dateFormatted}</span>
            <HolidayDateTag date={group.dayKey} calendar={holidayCalendar} />
            <Badge variant="secondary" className="font-mono tabular-nums">
              {t('stats.commitCountLabel', {
                count: group.commits.length,
                defaultValue: `${group.commits.length} 次提交`
              })}
            </Badge>
          </div>

          <Card className="overflow-hidden">
            <div className="divide-y divide-border px-4 py-1.5">
              {group.commits.map((commit) => (
                <CommitRow
                  key={`${commit.repoId ?? commit.repoName ?? ''}\u0000${commit.hash}`}
                  commit={commit}
                  onSelect={openCommit}
                />
              ))}
            </div>
          </Card>
        </div>
      ))}
    </div>
  )
}
