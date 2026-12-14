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

interface WeeklyChangesFeedProps {
  commits: CommitItem[]
  holidayCalendar: HolidayCalendar
}

interface DayGroup {
  dayKey: string
  dateFormatted: string
  totalCommits: number
  repoCount: number
  commits: CommitItem[]
}

export function WeeklyChangesFeed({
  commits,
  holidayCalendar
}: WeeklyChangesFeedProps): React.JSX.Element {
  const { t } = useTranslation()
  const { openCommit } = useCommitInspection()

  const dayGroups: DayGroup[] = useMemo(() => {
    const commitsByDay = Map.groupBy(
      [...commits].sort((a, b) => Date.parse(b.authoredAt) - Date.parse(a.authoredAt)),
      (commit) => localDateKey(commit.authoredAt)
    )

    return Array.from(commitsByDay.entries())
      .sort(([leftDay], [rightDay]) => rightDay.localeCompare(leftDay))
      .map(([dayKey, dayCommits]) => ({
        dayKey,
        dateFormatted: dayjs(dayKey).format('YYYY-MM-DD dddd'),
        totalCommits: dayCommits.length,
        repoCount: new Set(dayCommits.map((commit) => commit.repoId || commit.repoName)).size,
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
    <div className="mt-3 flex flex-col gap-6">
      {dayGroups.map((dayGroup) => (
        <div key={dayGroup.dayKey} className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center gap-2 px-1 text-xs font-medium">
            <Calendar size={15} className="shrink-0 text-primary" />
            <span className="text-sm font-semibold text-foreground">{dayGroup.dateFormatted}</span>
            <HolidayDateTag date={dayGroup.dayKey} calendar={holidayCalendar} />
            <Badge variant="secondary" className="font-mono tabular-nums">
              {t('stats.commitCountLabel', {
                count: dayGroup.totalCommits,
                defaultValue: `${dayGroup.totalCommits} 次提交`
              })}
            </Badge>
            <Badge variant="default" className="font-mono tabular-nums">
              {t('stats.repoCountLabel', {
                count: dayGroup.repoCount,
                defaultValue: `${dayGroup.repoCount} 个项目`
              })}
            </Badge>
          </div>

          <Card className="overflow-hidden">
            <div className="divide-y divide-border px-4 py-1.5">
              {dayGroup.commits.map((commit) => (
                <CommitRow
                  key={`${commit.repoId ?? commit.repoName ?? ''}\u0000${commit.hash}`}
                  commit={commit}
                  onSelect={openCommit}
                  showRepo
                />
              ))}
            </div>
          </Card>
        </div>
      ))}
    </div>
  )
}
